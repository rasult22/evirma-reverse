/**
 * CMP Content Script — Isolated World (cmp.wildberries.ru)
 *
 * This is the main content script for the Wildberries CMP (Campaign Management
 * Platform) ad cabinet. It runs in the extension's isolated world and injects
 * a full React application that augments the native CMP interface with:
 *
 *   - Campaign list page: product detail overlays (image, price, promo status,
 *     stock/size info) on each campaign row
 *   - Campaign edit page: keyword statistics grids (views, clicks, CTR, CPC,
 *     CPM, spend), position tracking (search + recommendation), daily
 *     analytics, search-query stats with competitor analysis, and keyword
 *     management (exclude / fix / return-to-common)
 *   - External traffic page: deeplink creation, UTM link stats grid, and
 *     external traffic XLS export
 *   - API token management modal (WB Open API key entry, validation,
 *     scope checking)
 *   - Tochka bank integration button on the finances page
 *   - Background analytics tasks: installed-extension detection, UI config
 *     analytics, supplier user-list sync
 *
 * Original files:
 *   Entry:  assets/BRcLEfdO.js
 *   Module: js/Bsn7vFrS.js
 *
 * Dependencies (shared modules referenced via @/ aliases):
 *   - @/shared/api          — HTTP clients for CMP v5/v6, WB Open API, Evirma API,
 *                             WB Seller Analytics API
 *   - @/shared/bridge       — Chrome extension messaging, event emitter
 *   - @/shared/ui           — Button, Flex, Icon, Tag, Alert, Modal, Skeleton,
 *                             Grid (ag-Grid wrapper), Checkbox, SegmentedControl
 *   - @/shared/store        — Redux-toolkit slice helpers, saga runner
 *   - @/shared/hooks        — useReactQuery wrappers, useMutationQuery, DOM observer
 *   - @/shared/router       — Simple path-based router for SPA-like navigation
 *   - @/shared/analytics    — Analytics event helpers (pageView, click, custom)
 *   - @/shared/storage      — Chrome extension storage (local/sync/session) with
 *                             expiry, debounce helpers
 *   - @/shared/utils        — URL builder, date formatting (dayjs), number
 *                             formatting, transliteration, text stemming
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";

// ---------------------------------------------------------------------------
// Shared UI components (from @/shared/ui)
// ---------------------------------------------------------------------------
import { Button } from "@/shared/ui/button";
import { Flex } from "@/shared/ui/flex";
import { Icon } from "@/shared/ui/icon";
import { Alert } from "@/shared/ui/alert";
import { Tag } from "@/shared/ui/tag";
import { Modal } from "@/shared/ui/modal";
import { Skeleton } from "@/shared/ui/skeleton";
import { Checkbox } from "@/shared/ui/checkbox";
import { SegmentedControl } from "@/shared/ui/segmented-control";
import { ColumnChart } from "@/shared/ui/column-chart";
import { Input } from "@/shared/ui/input";
import { Link as TextLink } from "@/shared/ui/link";
import { PortalInjector } from "@/shared/ui/portal-injector";
import { ErrorBoundary } from "@/shared/ui/error-boundary";
import { LogoHeader } from "@/shared/ui/logo-header";
import { Spinner as LoadingSpinner } from "@/shared/ui/spinner";
import { ApiKeyInstructions } from "@/shared/ui/api-key-instructions";
import { ProductImage } from "@/shared/ui/product-image";
import { PositionBadge } from "@/shared/ui/position-badge";
import { Tooltip } from "@/shared/ui/tooltip";
import { InlinePortal } from "@/shared/ui/inline-portal";
import { AgGridWrapper } from "@/shared/ui/ag-grid-wrapper";

// ---------------------------------------------------------------------------
// Shared utilities
// ---------------------------------------------------------------------------
import { buildOutRoute, URLS } from "@/shared/utils/constants";
import { formatNumber } from "@/shared/utils/formatting";
import { dayjs } from "@/shared/utils/dayjs";
import { stemWord } from "@/shared/utils/stemmer";
import { pluralize } from "@/shared/utils/pluralize";
import { classNames } from "@/shared/utils/class-names";

// ---------------------------------------------------------------------------
// Shared hooks & React Query helpers
// ---------------------------------------------------------------------------
import { useSuspenseQuery, useMutation, useQueries } from "@/shared/hooks/query";
import { useExtensionStorage } from "@/shared/hooks/extension-storage";
import { useDomElement } from "@/shared/hooks/use-dom-element";
import { useViewOptions } from "@/shared/hooks/use-view-options";

// ---------------------------------------------------------------------------
// Shared store (Redux Toolkit + Saga)
// ---------------------------------------------------------------------------
import {
  createSlice,
  createAction,
  createSelector,
  injectSlice,
  registerSaga,
} from "@/shared/store";
import type { PayloadAction } from "@/shared/store";

// ---------------------------------------------------------------------------
// Shared API clients
// ---------------------------------------------------------------------------
import { cmpApiClient } from "@/shared/api/cmp-api";
import { wbOpenApiClient } from "@/shared/api/wb-open-api";
import { evirmaApiClient } from "@/shared/api/evirma-api";
import { wbSellerAnalyticsApiClient } from "@/shared/api/wb-seller-analytics";
import { wbMarketplaceSearchClient } from "@/shared/api/wb-marketplace-search";

// ---------------------------------------------------------------------------
// Shared bridge & messaging
// ---------------------------------------------------------------------------
import { analytics } from "@/shared/analytics";
import { MessageSource, ExtensionAction } from "@/shared/enums";

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
import { Router, Route } from "@/shared/router";

// ---------------------------------------------------------------------------
// App renderer
// ---------------------------------------------------------------------------
import { renderApp } from "@/shared/app/render";
import { AppProviders } from "@/shared/app/providers";

// ═══════════════════════════════════════════════════════════════════════════
//  TYPES
// ═══════════════════════════════════════════════════════════════════════════

/** Ad campaign types used in the WB CMP API. */
enum CampaignType {
  Search = 1,
  Recommendation = 2,
  Unknown = 3,
  Deprecated = 4,
  // New unified types (v6 API)
  SearchCatalog = 8,
  Auto = 9,
}

/** Ad campaign payment types. */
enum AdvertStatus {
  Ready = 4,
  Archive = 7,
  Active = 9,
  Pause = 11,
}

/** Placement types for campaign stats. */
enum PlacementType {
  All = 0,
  Search = 1,
  Catalog = 2,
  Recommendation = 3,
}

/** Keyword action types in campaign management. */
type KeywordActionType = "excluded" | "fixed" | "common" | "unknown";

interface CampaignProduct {
  nm: number;
  name?: string;
  amount: number;
  subjectId: number;
  type: CampaignType;
}

interface Campaign {
  id: number;
  name: string;
  type: CampaignType;
  createTime: Date;
  statusId: AdvertStatus;
  paymentType: string;
  bidType: number;
  products?: CampaignProduct[];
  productIds: number[];
  productDetails?: ProductDetail[];
}

interface ProductDetail {
  id: number;
  price: number;
  promotionId?: number;
  totalQuantity: number;
  quantity: {
    sizes: Record<string, { origName: string; quantity: number }>;
  };
}

interface KeywordStat {
  keyword: string;
  views: number;
  clicks: number;
  ctr: number;
  cpc: number;
  cpm: number;
  sum: number;
  days: DailyKeywordStat[];
}

interface DailyKeywordStat {
  date: Date;
  views: number;
  clicks: number;
  sum: number;
  ctr?: number;
  cpc?: number;
  cpm?: number;
}

interface ConversionMetrics {
  cpo?: number;    // Cost per order
  cps?: number;    // Cost per sale
  cpl?: number;    // Cost per lead (basket)
  cro?: number;    // Conversion rate to orders
  crf?: number;    // Conversion rate full
  crfL?: number;   // Conversion rate full (leads)
  cart1000?: number;  // Baskets per 1000 views
  cartCR?: number;    // Cart conversion rate
  orders1000?: number; // Orders per 1000 views
  drr?: number;    // Share of ad spend in revenue
  rpm?: number;    // Revenue per mille
  ordersSum?: number; // Total order revenue
}

interface PositionLogEntry {
  date: Date;
  advertPosition?: number;
  organicPosition?: number;
  ctr?: number;
  isAdvert: boolean;
  promoName?: string;
  price?: number;
  isNew: boolean;
  type: string;
  cpm?: number;
}

interface DeeplinkItem {
  id: number;
  deeplinkId: number;
  deeplink: string;
  targetUrl: string;
  views: number;
  comment: string;
  lastViewDate: string;
  createDate: string;
  utm: {
    utmCampaign: string;
    utmContent: string;
    utmMedium: string;
    utmSource: string;
    utmTerm: string;
  };
}

interface WbApiToken {
  raw: string;
  isExpired: boolean;
  scopes: string[];
  expiredAt: string;
}

interface SupplierInfo {
  id: string;
  name: string;
  inn: string;
  oldId: number;
}

interface SearchFormState {
  productId: number;
  destination: number;
  itemLimit: number;
  withAuth: boolean;
  withAbTesting: boolean;
  withPersonalization: boolean;
}

// ═══════════════════════════════════════════════════════════════════════════
//  CHARACTER MAP for transliteration (used for Excel export file names)
// ═══════════════════════════════════════════════════════════════════════════

const TRANSLITERATION_MAP: Record<string, string> = {
  "-": " ", _: " ",
  "&lt;": "", "&gt;": "", "&#039;": "", "&amp;": "", "&quot;": "",
  // Latin diacritics -> ASCII
  "À": "A", "Á": "A", "Â": "A", "Ã": "A", "Ä": "Ae", "Å": "A",
  "Ā": "A", "Ą": "A", "Ă": "A", "Æ": "Ae", "Ç": "C", "Ć": "C",
  "Č": "C", "Ĉ": "C", "Ċ": "C", "Ď": "D", "Đ": "D", "Ð": "D",
  "È": "E", "É": "E", "Ê": "E", "Ë": "E", "Ē": "E", "Ę": "E",
  "Ě": "E", "Ĕ": "E", "Ė": "E", "Ĝ": "G", "Ğ": "G", "Ġ": "G",
  "Ģ": "G", "Ĥ": "H", "Ħ": "H", "Ì": "I", "Í": "I", "Î": "I",
  "Ï": "I", "Ī": "I", "Ĩ": "I", "Ĭ": "I", "Į": "I", "İ": "I",
  "Ĳ": "IJ", "Ĵ": "J", "Ķ": "K", "Ñ": "N", "Ń": "N", "Ň": "N",
  "Ņ": "N", "Ŋ": "N", "Ò": "O", "Ó": "O", "Ô": "O", "Õ": "O",
  "Ö": "Oe", "Ø": "O", "Ō": "O", "Ő": "O", "Ŏ": "O", "Œ": "OE",
  "Ŕ": "R", "Ř": "R", "Ŗ": "R", "Ś": "S", "Š": "S", "Ş": "S",
  "Ŝ": "S", "Ș": "S", "Ť": "T", "Ţ": "T", "Ŧ": "T", "Ț": "T",
  "Ù": "U", "Ú": "U", "Û": "U", "Ü": "Ue", "Ū": "U", "Ů": "U",
  "Ű": "U", "Ŭ": "U", "Ũ": "U", "Ų": "U", "Ŵ": "W", "Ý": "Y",
  "Ŷ": "Y", "Ÿ": "Y", "Ź": "Z", "Ž": "Z", "Ż": "Z", "Þ": "T",
  // Cyrillic -> Latin
  "А": "A", "Б": "B", "В": "V", "Г": "G", "Д": "D", "Е": "E",
  "Ё": "YO", "Ж": "ZH", "З": "Z", "И": "I", "Й": "Y", "К": "K",
  "Л": "L", "М": "M", "Н": "N", "О": "O", "П": "P", "Р": "R",
  "С": "S", "Т": "T", "У": "U", "Ф": "F", "Х": "H", "Ц": "C",
  "Ч": "CH", "Ш": "SH", "Щ": "SCH", "Ъ": "", "Ы": "Y", "Ь": "",
  "Э": "E", "Ю": "YU", "Я": "YA",
  "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e",
  "ё": "yo", "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k",
  "л": "l", "м": "m", "н": "n", "о": "o", "п": "p", "р": "r",
  "с": "s", "т": "t", "у": "u", "ф": "f", "х": "h", "ц": "c",
  "ч": "ch", "ш": "sh", "щ": "sch", "ъ": "", "ы": "y", "ь": "",
  "э": "e", "ю": "yu", "я": "ya",
  // Lowercase Latin diacritics (subset)
  "à": "a", "á": "a", "â": "a", "ã": "a", "ä": "ae", "å": "a",
  "è": "e", "é": "e", "ê": "e", "ë": "e", "ì": "i", "í": "i",
  "î": "i", "ï": "i", "ò": "o", "ó": "o", "ô": "o", "õ": "o",
  "ö": "oe", "ù": "u", "ú": "u", "û": "u", "ü": "ue", "ý": "y",
  "ÿ": "y", "ß": "ss",
};

/** Transliterate a string to an ASCII-safe underscore-separated identifier. */
function transliterate(input: string): string {
  if (!input) return "";
  let result = input
    .split("")
    .map((ch) => TRANSLITERATION_MAP[ch] ?? ch)
    .join("");
  result = result.replace(/[^a-zA-Z0-9\s]/g, "");
  return result.replace(/\s+/g, "_").trim();
}

// ═══════════════════════════════════════════════════════════════════════════
//  API LAYER
// ═══════════════════════════════════════════════════════════════════════════

// ---------------------------------------------------------------------------
// Evirma keyword API
// ---------------------------------------------------------------------------

const KEYWORD_API_BASE = "/v1/keyword";

function fetchKeywordList(params: unknown): Promise<unknown> {
  return evirmaApiClient({
    method: "POST",
    url: `${KEYWORD_API_BASE}/list`,
    data: params,
    params: { _t: Date.now() },
    authenticate: { withAccessToken: true, withUserData: true },
  });
}

const keywordApi = { getList: fetchKeywordList };

// ---------------------------------------------------------------------------
// Evirma deeplink API
// ---------------------------------------------------------------------------

const DEEPLINK_API_BASE = "/v1/deeplink/supplier";

function createDeeplink(data: unknown): Promise<unknown> {
  return evirmaApiClient({
    method: "POST",
    url: `${DEEPLINK_API_BASE}/create`,
    data,
    authenticate: { withAccessToken: true, withUserData: true },
  });
}

function listDeeplinks(data: unknown): Promise<unknown> {
  return evirmaApiClient({
    method: "POST",
    url: `${DEEPLINK_API_BASE}/list`,
    data,
    authenticate: { withAccessToken: true, withUserData: true },
  });
}

function deleteDeeplink(data: unknown): Promise<unknown> {
  return evirmaApiClient({
    method: "POST",
    url: `${DEEPLINK_API_BASE}/delete`,
    data,
    authenticate: { withAccessToken: true, withUserData: true },
  });
}

const deeplinkApi = { create: createDeeplink, list: listDeeplinks, remove: deleteDeeplink };

// ---------------------------------------------------------------------------
// CMP fullstat API (v5 — campaign stats by keyword)
// ---------------------------------------------------------------------------

const FULLSTAT_API_BASE = "/v5/fullstat";

interface FullStatParams {
  interval: { begin: string; end: string };
  appType: number;
  placementType: number;
  id: number;
}

async function fetchFullStats(params: FullStatParams): Promise<unknown> {
  return cmpApiClient({
    method: "GET",
    url: FULLSTAT_API_BASE,
    params: {
      advertID: params.id,
      appType: params.appType,
      placementType: params.placementType,
      from: params.interval.begin,
      to: params.interval.end,
    },
    queue: { limit: 1, period: 1500 },
    cache: { expiredAt: "+10m" },
    transform: {
      response: (res: any) =>
        res.status === 202
          ? ((res.ok = false), (res.status = 418), parseApiError(res))
          : res,
    },
    authenticate: { withSupplierId: true, withAccessToken: true },
  });
}

const campaignStatsApi = { getStats: fetchFullStats };

// ---------------------------------------------------------------------------
// External traffic XLS export
// ---------------------------------------------------------------------------

const EXTERNAL_TRAFFIC_API_BASE = "/v5/events-external-traffic";

function fetchExternalTrafficXls(params: {
  beginDate: string;
  endDate: string;
}): Promise<unknown> {
  return cmpApiClient({
    method: "GET",
    url: `${EXTERNAL_TRAFFIC_API_BASE}/xls`,
    responseType: "arrayBuffer",
    params,
    queue: { limit: 1, period: 1000 },
    cache: { expiredAt: "+10m" },
    authenticate: { withSupplierId: true, withAccessToken: true },
  });
}

const externalTrafficApi = { getExternalTrafficXLS: fetchExternalTrafficXls };

// ---------------------------------------------------------------------------
// Fullstats v3 (via WB Open API — aggregated stats by campaign IDs)
// ---------------------------------------------------------------------------

const FULLSTATS_V3_BASE = "/v3/fullstats";

async function fetchFullStatsV3(params: {
  ids: number[];
  beginDate: string;
  endDate: string;
}): Promise<unknown> {
  return wbOpenApiClient({
    method: "GET",
    url: FULLSTATS_V3_BASE,
    params: {
      ids: params.ids.join(","),
      beginDate: params.beginDate,
      endDate: params.endDate,
    },
    queue: { limit: 3, period: 60_000 },
    cache: { expiredAt: "+10m" },
    transform: {
      response: (res: any) =>
        res.status === 200 && res.data === null
          ? ((res.ok = false),
            (res.status = 418),
            (res.data = "Статистика в процессе получения"),
            parseApiError(res))
          : res,
    },
    authenticate: { withApiToken: true },
  });
}

const fullStatsV3Api = { getStats: fetchFullStatsV3 };

// ---------------------------------------------------------------------------
// Search report API (Evirma proxy for WB Seller Analytics)
// ---------------------------------------------------------------------------

async function fetchSearchText(data: unknown, signal?: AbortSignal): Promise<unknown> {
  // Uses the Evirma-proxied endpoint first, falls back to direct WB API
  return evirmaApiClient({
    method: "POST",
    url: "/v2/search-report/product/search-texts",
    data,
    queue: { limit: 3, period: 60_000, burst: 3 },
    cache: { expiredAt: "+10m" },
    signal,
    authenticate: { withAccessToken: true },
  });
}

async function fetchSearchReport(data: unknown, signal?: AbortSignal): Promise<unknown> {
  return evirmaApiClient({
    method: "POST",
    url: "/v3/search-report/report",
    data,
    queue: { limit: 3, period: 60_000 },
    cache: { expiredAt: "+10m" },
    signal,
    authenticate: { withAccessToken: true },
  });
}

// Direct WB Seller Analytics API (fallback)
async function fetchSearchTextDirect(data: unknown, signal?: AbortSignal): Promise<unknown> {
  return wbSellerAnalyticsApiClient({
    method: "POST",
    url: "/v2/search-report/product/search-texts",
    data,
    queue: { limit: 3, period: 60_000, burst: 3 },
    cache: { expiredAt: "+10m" },
    authenticate: { withApiToken: true },
    signal,
  });
}

async function fetchSearchReportDirect(data: unknown, signal?: AbortSignal): Promise<unknown> {
  return wbSellerAnalyticsApiClient({
    method: "POST",
    url: "/v2/search-report/report",
    data,
    queue: { limit: 3, period: 60_000 },
    cache: { expiredAt: "+10m" },
    authenticate: { withApiToken: true },
    signal,
  });
}

const searchReportDirectApi = {
  searchText: fetchSearchTextDirect,
  searchReport: fetchSearchReportDirect,
};

// ---------------------------------------------------------------------------
// Sales funnel / product analytics (WB Seller Analytics)
// ---------------------------------------------------------------------------

const SALES_FUNNEL_BASE = "/analytics/v3/sales-funnel/products";

function fetchProductHistory(params: {
  selectedPeriod: { start: string; end: string };
  nmIds: number[];
  skipDeletedNm?: boolean;
  aggregationLevel?: string;
}): Promise<unknown> {
  return wbSellerAnalyticsApiClient({
    method: "POST",
    url: `${SALES_FUNNEL_BASE}/history`,
    data: params,
    queue: { limit: 3, period: 60_000 },
    cache: { expiredAt: "+10m" },
    authenticate: { withApiToken: true },
  });
}

function fetchProducts(data: unknown): Promise<unknown> {
  return wbSellerAnalyticsApiClient({
    method: "POST",
    url: SALES_FUNNEL_BASE,
    data,
    queue: { limit: 3, period: 60_000 },
    cache: { expiredAt: "+10m" },
    authenticate: { withApiToken: true },
  });
}

const salesFunnelApi = { history: fetchProductHistory, products: fetchProducts };

// ---------------------------------------------------------------------------
// CMP campaign API (v5/v6)
// ---------------------------------------------------------------------------

const SUPPLIER_API_BASE = "/v5/supplier";

function fetchSupplierInfo(supplierId: string): Promise<unknown> {
  return cmpApiClient({
    method: "GET",
    url: SUPPLIER_API_BASE,
    authenticate: { withSupplierId: true, withAccessToken: true },
    cache: { key: ({ defaultKey }: any) => `${defaultKey}_${supplierId}`, expiredAt: "+10m" },
  });
}

function fetchSupplierList(): Promise<unknown> {
  return cmpApiClient({
    method: "GET",
    url: "/v5/suppliers",
    authenticate: { withAccessToken: true, withSupplierId: true },
  });
}

const supplierApi = { getInfo: fetchSupplierInfo, getSuppliers: fetchSupplierList };

// Campaigns v6
function fetchCampaignListV6(params: {
  pageSize: number;
  pageNumber: number;
  type: number[];
  status: number[];
  order: string;
  direction: string;
  autofill: string;
  bidType: number[];
  search?: string;
}): Promise<unknown> {
  const queryParams: Record<string, string | number> = {
    page_number: params.pageNumber,
    page_size: params.pageSize,
    type: `[${params.type.join(",")}]`,
    bid_type: `[${params.bidType.join(",")}]`,
    status: `[${params.status.join(",")}]`,
    order: params.order,
    direction: params.direction,
    autofill: params.autofill,
  };
  if (params.search) queryParams.search = params.search;

  return cmpApiClient({
    method: "GET",
    url: "/v6/atrevds",
    params: queryParams,
    authenticate: { withAccessToken: true },
  });
}

function fetchCampaignById(id: number): Promise<unknown> {
  return cmpApiClient({
    method: "GET",
    url: `/v1/advert/${id}`,
    authenticate: { withSupplierId: true, withAccessToken: true },
  });
}

const campaignApiV6 = { list: fetchCampaignListV6, get: fetchCampaignById };

// Campaigns via WB Open API
function fetchCampaignListOpen(params: { ids: number[] }): Promise<unknown> {
  return wbOpenApiClient({
    method: "POST",
    url: "/v1/promotion/adverts",
    data: params.ids,
    authenticate: { withApiToken: true },
  });
}

const campaignApiOpen = { list: fetchCampaignListOpen };

// Campaign product placement
function fetchCampaignPlacement(id: number): Promise<unknown> {
  return cmpApiClient({
    method: "GET",
    url: `/v1/advert/${id}/placement`,
    authenticate: { withSupplierId: true, withAccessToken: true },
  });
}

const campaignPlacementApi = { get: fetchCampaignPlacement };

// ---------------------------------------------------------------------------
// Position log API (Evirma)
// ---------------------------------------------------------------------------

function positionLogBasePath(type: string): string {
  return type === "recommendation" ? "/v1/alog" : "/v1/plog";
}

function fetchPositionLog(params: {
  type: string;
  article: number;
  region: number;
  keywords: string[];
}): Promise<unknown> {
  return evirmaApiClient({
    method: "POST",
    url: `${positionLogBasePath(params.type)}/get`,
    data: params,
    authenticate: { withAccessToken: true, withUserData: true },
  });
}

function fetchPositionLogDay(params: {
  type: string;
  article: number;
  region: number;
  keywords: string[];
  date: string;
}): Promise<unknown> {
  return evirmaApiClient({
    method: "POST",
    url: `${positionLogBasePath(params.type)}/get/date`,
    data: params,
    authenticate: { withAccessToken: true, withUserData: true },
  });
}

function savePositionLog(params: {
  type: string;
  items: unknown[];
}): Promise<unknown> {
  return evirmaApiClient({
    method: "POST",
    url: `${positionLogBasePath(params.type)}/save`,
    data: { data: params.items },
    authenticate: { withAccessToken: true, withUserData: true },
  });
}

const positionLogApi = {
  get: fetchPositionLog,
  getDay: fetchPositionLogDay,
  save: savePositionLog,
};

// ---------------------------------------------------------------------------
// UI config API (CMP)
// ---------------------------------------------------------------------------

function fetchUiConfigValues(): Promise<unknown> {
  return cmpApiClient({
    method: "GET",
    url: "/v5/configvalues",
    queue: { limit: 1, period: 250 },
    authenticate: { withAccessToken: true, withSupplierId: true },
  });
}

const uiConfigApi = { get: fetchUiConfigValues };

// ═══════════════════════════════════════════════════════════════════════════
//  HELPERS
// ═══════════════════════════════════════════════════════════════════════════

/** Placeholder for the shared API error parser (imported from shared). */
function parseApiError(response: unknown): unknown {
  return response; // Actual implementation in @/shared/api/response-parser
}

/**
 * Compute per-word stem sets from plus/minus keyword lists for
 * the ag-Grid stem-based filter.
 */
function buildStemFilters(filters: {
  wordPlus?: string[];
  wordMinus?: string[];
}): { plus: string[]; minus: string[] } {
  const plusStems = [
    ...(filters.wordPlus?.flatMap((w) =>
      stemWord(w)
        .map((s) => s.stem)
        .filter(Boolean),
    ) ?? []),
  ];
  const minusStems = [
    ...(filters.wordMinus?.flatMap((w) =>
      stemWord(w)
        .map((s) => s.stem)
        .filter(Boolean),
    ) ?? []),
  ];
  return {
    plus: [...new Set(plusStems.filter((s): s is string => typeof s === "string"))],
    minus: [...new Set(minusStems.filter((s): s is string => typeof s === "string"))],
  };
}

// ---------------------------------------------------------------------------
// Campaign data transforms
// ---------------------------------------------------------------------------

/** Normalize a campaign record from the CMP API (v6) into our internal shape. */
function normalizeCampaignFromCmpApi(raw: any): Campaign {
  if ("campaign_name" in raw) {
    return {
      name: raw.campaign_name,
      type: raw.type,
      id: raw.id,
      createTime: new Date(raw.create_date),
      statusId: raw.status_id,
      paymentType: raw.payment_model,
      bidType: raw.bid_type,
      productIds: [],
    };
  }
  return {
    name: raw.name,
    type: raw.advert_type,
    id: raw.id,
    createTime: new Date(raw.created_at),
    statusId: raw.status_id,
    paymentType: raw.payment_type,
    bidType: raw.bid_type,
    productIds: [],
  };
}

/** Normalize a campaign record from the WB Open API (old format). */
function normalizeCampaignFromOpenApiOld(raw: any): Campaign {
  const auctionBids = Object.fromEntries(
    (raw.auction_multibids ?? []).map((b: any) => Object.values(b)),
  );

  let products: CampaignProduct[] = [];

  switch (raw.type) {
    case CampaignType.Auto:
      products =
        raw.autoParams?.nmCPM?.map(({ nm, cpm }: any) => ({
          nm,
          amount: cpm * 100,
          subjectId: raw.autoParams.subject.id,
          type: CampaignType.Deprecated,
        })) ?? [];
      break;

    case CampaignType.SearchCatalog:
      products =
        raw.unitedParams?.reduce((acc: CampaignProduct[], p: any) => {
          p.nms.forEach((nm: number) => {
            acc.push({
              nm,
              amount: (p.searchCPM || auctionBids[nm]) * 100,
              subjectId: p.subject.id,
              type: CampaignType.Deprecated,
            });
          });
          return acc;
        }, []) ?? [];
      break;

    default:
      products = raw.params.reduce((acc: CampaignProduct[], p: any) => {
        p.nms.forEach(({ active, nm }: any) => {
          if (active) {
            acc.push({
              nm,
              amount: p.price * 100,
              subjectId: p.subjectId,
              type: CampaignType.Deprecated,
            });
          }
        });
        return acc;
      }, []);
  }

  return {
    name: raw.name,
    type: raw.type,
    id: raw.advertId,
    createTime: new Date(raw.createTime),
    statusId: raw.status,
    products,
    productIds: [...new Set(products.map((p) => p.nm))],
    bidType: raw.bid_type,
    paymentType: raw.paymentType,
  };
}

// ---------------------------------------------------------------------------
// Stats aggregation helpers
// ---------------------------------------------------------------------------

/** Sum of basic stats fields across grid row nodes. */
const SUMMABLE_STAT_FIELDS = ["sum", "clicks", "views"] as const;

const rowStatsCache = new WeakMap<object, Record<string, number>>();

function aggregateRowStats(
  rowNodes: any[],
  excludeUncontrolled = false,
): Record<string, number> | undefined {
  const cacheKey = { rowNodes, excludeUncontrolled };
  let cached = rowStatsCache.get(cacheKey);
  if (cached) return cached;

  const totals = rowNodes.reduce(
    (acc, { data, aggData }) => {
      const isUnknown = (aggData?.type || data?.type) === "unknown";
      if (isUnknown && excludeUncontrolled) return acc;

      for (const field of SUMMABLE_STAT_FIELDS) {
        const value = aggData ? aggData[`stats.${field}`] : data?.stats?.[field];
        acc[field] = (acc[field] || 0) + (value || 0);
      }
      return acc;
    },
    {} as Record<string, number>,
  );

  if (Object.keys(totals).length > 0) {
    const derived = computeDerivedStats(totals);
    cached = { ...totals, ...derived };
    rowStatsCache.set(cacheKey, cached);
  }

  return cached;
}

/** Compute CTR, CPC, CPM from views/clicks/sum. */
function computeDerivedStats(stats: {
  views?: number;
  clicks?: number;
  sum?: number;
}): { ctr?: number; cpc?: number; cpm?: number } {
  const { views = 0, clicks = 0, sum = 0 } = stats;
  return {
    ctr: views > 0 ? (clicks / views) * 100 : undefined,
    cpc: clicks > 0 ? sum / clicks : undefined,
    cpm: views > 0 ? (sum / views) * 1000 : undefined,
  };
}

/** Merge two daily stat objects (sum-based). */
function mergeDailyStats(
  a: { clicks: number; sum: number; views: number },
  b: { clicks: number; sum: number; views: number },
): Record<string, number> {
  const merged = {
    clicks: a.clicks + b.clicks,
    sum: a.sum + b.sum,
    views: a.views + b.views,
  };
  return { ...merged, ...computeDerivedStats(merged) };
}

/**
 * Aggregate keyword stats across rows sharing the same keyword text,
 * merging daily breakdowns by date.
 */
function aggregateKeywordStats(
  statsList: KeywordStat[],
  keyword = "",
): KeywordStat {
  const dailyMap = new Map<string, DailyKeywordStat>();

  const aggregated = statsList.reduce(
    (acc, stat) => {
      stat.days.forEach((day) => {
        const dateKey = dayjs(day.date).format("YYYY-MM-DD");
        const existing = dailyMap.get(dateKey);
        if (existing) {
          dailyMap.set(dateKey, {
            date: new Date(day.date),
            ...(mergeDailyStats(existing, day) as DailyKeywordStat),
          });
        } else {
          dailyMap.set(dateKey, { ...day });
        }
      });

      return {
        keyword: acc.keyword,
        ...(mergeDailyStats(acc, stat) as any),
        days: [],
      };
    },
    { clicks: 0, sum: 0, views: 0, days: [], keyword } as any,
  );

  aggregated.days = Array.from(dailyMap.values());
  return aggregated;
}

/**
 * Calculate conversion metrics from campaign stats + order data.
 */
function calculateConversionMetrics(
  stats: { ctr?: number; orders?: number; baskets?: number; clicks?: number; sum?: number } | undefined,
  averagePrice?: number,
  byoutPercent?: number,
): ConversionMetrics {
  if (!stats) return {};

  const { ctr, orders, baskets, clicks, sum } = stats;
  const cpl = sum && baskets ? sum / baskets : undefined;
  const crfL = ctr && baskets && clicks ? (ctr * baskets) / clicks : undefined;
  const cart1000 = crfL ? 10 * crfL : undefined;
  const cartCR = baskets && clicks ? (baskets / clicks) * 100 : undefined;
  const cpo = sum && orders ? sum / orders : undefined;
  const cps = cpo && byoutPercent ? cpo / (byoutPercent / 100) : undefined;
  const cro = orders && clicks ? (orders / clicks) * 100 : undefined;
  const crf = ctr && cro ? (ctr * cro) / 100 : undefined;
  const orders1000 = crf ? 10 * crf : undefined;
  const ordersSum = averagePrice && orders ? orders * averagePrice : undefined;
  const drr = sum && ordersSum ? (sum / ordersSum) * 100 : undefined;
  const rpm = clicks && ctr && ordersSum ? (ordersSum * 10) / (clicks / ctr) : undefined;

  return { cpo, cps, cpl, cro, crf, crfL, cart1000, cartCR, orders1000, drr, rpm, ordersSum };
}

/** Get effective child nodes for aggregation (selected or all filtered). */
function getEffectiveChildNodes(node: any, gridApi: any): any[] {
  if (node.level === -1) {
    const selected = gridApi.getSelectedNodes();
    return selected.length > 0 ? selected : node.childrenAfterFilter ?? [];
  }
  return node.childrenAfterFilter ?? [];
}

/** Read a stats field from either row data or aggregated data. */
function getStatValue(params: any, field: string): number | undefined {
  return params.data?.stats?.[field] ?? params.node.aggData?.[`stats.${field}`];
}

// ---------------------------------------------------------------------------
// Position log helpers
// ---------------------------------------------------------------------------

function normalizePositionLogEntry(raw: any, type: string): PositionLogEntry {
  const date = new Date(`${raw.date} 00:00:00.000Z`);
  const advertPosition = raw.promo_pos_median || raw.promo_pos || undefined;
  const organicPosition = raw.organic_pos_median || raw.organic_pos || undefined;
  const isAdvert = raw.adv_type?.[0] === "adv";

  return {
    date,
    advertPosition,
    organicPosition,
    ctr: raw.ctr || undefined,
    isAdvert,
    promoName: raw.promo || undefined,
    price: raw.price || undefined,
    isNew: raw.is_new ?? false,
    type,
    cpm: raw.cpm || undefined,
  };
}

// ---------------------------------------------------------------------------
// Deeplink transforms
// ---------------------------------------------------------------------------

function normalizeDeeplinkList(raw: any): DeeplinkItem[] {
  if (!raw?.list) return [];
  return raw.list.map((item: any) => ({
    id: item.wb_article,
    deeplinkId: item.id,
    deeplink: item.link,
    targetUrl: item.url,
    views: item.visit_count,
    comment: item.name,
    lastViewDate: item.last_visit_date,
    createDate: item.create_date,
    utm: {
      utmCampaign: item.utm.utm_campaign,
      utmContent: item.utm.utm_content,
      utmMedium: item.utm.utm_medium,
      utmSource: item.utm.utm_source,
      utmTerm: item.utm.utm_term,
    },
  }));
}

// ═══════════════════════════════════════════════════════════════════════════
//  COLUMN DEFINITIONS (ag-Grid)
// ═══════════════════════════════════════════════════════════════════════════

/** Human-readable labels for stats columns. */
const STAT_LABELS = {
  clicks: "Клики",
  cpc: "CPC",
  cpm: "CPM",
  ctr: "CTR",
  sum: "Затраты",
  views: "Показы",
  date: "Дата",
  id: "ID",
  keyword: "Ключевая фраза",
  days: "Даты",
} as const;

/** Labels for conversion metrics columns. */
const CONVERSION_LABELS = {
  baskets: "Корзины  РК",
  orders: "Заказы  РК",
  cpo: "CPO  РК",
  cps: "CPS  РК",
  cpl: "CPL  РК",
  cro: "CRO  РК",
  crf: "CRF  РК",
  crfL: "CRF(L)  РК",
  cart1000: "C-1000 РК",
  cartCR: "CR в корз. РК",
  orders1000: "O-1000 РК",
  drr: "ДРРз РК",
  rpm: "RPM  РК",
  ordersSum: "Выручка РК",
} as const;

/**
 * Build the standard keyword-stats column definitions used on the
 * campaign edit page's keyword grid.
 */
function buildKeywordStatsColumns(options: {
  onDailyShowClick?: (data: any, isGroup: boolean) => void;
  excludeChartColumns?: boolean;
}): any[] {
  const { onDailyShowClick, excludeChartColumns = false } = options;

  return [
    // Views chart column
    excludeChartColumns
      ? undefined
      : {
          headerName: "Показ граф.",
          colId: "stats.days.views",
          width: 50,
          filter: false,
          floatingFilter: false,
          aggFunc: ({ rowNode }: any) =>
            rowNode.level === -1 ? null : getGroupKeywordStats(rowNode)?.days,
          onCellClicked: ({ node }: any) => {
            const data = getTopKeywordData(node);
            if (data?.stats?.keyword && onDailyShowClick) {
              onDailyShowClick(data, node.group);
            }
          },
          cellRendererSelector: () => ({
            component: ColumnChart,
            params: { labelField: "views", label: STAT_LABELS.views },
          }),
          customParams: { suppressExport: true, exportValueFormatter: "" },
        },

    // Views
    {
      field: "stats.views",
      type: ["numeric", "zeroValue"],
      filter: "agNumberColumnFilter",
      headerName: STAT_LABELS.views,
      sort: "desc",
      width: 100,
      aggFunc: ({ rowNode, api }: any) => {
        const children = getEffectiveChildNodes(rowNode, api);
        return children.length > 0 ? aggregateRowStats(children)?.views : undefined;
      },
    },

    // Clicks
    {
      field: "stats.clicks",
      type: ["numeric", "zeroValue"],
      filter: "agNumberColumnFilter",
      headerName: STAT_LABELS.clicks,
      width: 72,
      aggFunc: ({ rowNode, api }: any) => {
        const children = getEffectiveChildNodes(rowNode, api);
        return children.length > 0 ? aggregateRowStats(children)?.clicks : undefined;
      },
    },

    // CTR (with conditional highlighting)
    {
      field: "stats.ctr",
      type: ["percent.2", "zeroValue"],
      filter: "agNumberColumnFilter",
      headerName: STAT_LABELS.ctr,
      headerTooltip:
        "Показатель кликабельности, отношение числа кликов к количеству показов",
      width: 80,
      aggFunc: ({ rowNode, api }: any) => {
        const children = getEffectiveChildNodes(rowNode, api);
        return children.length > 0 ? aggregateRowStats(children)?.ctr : undefined;
      },
    },

    // CTR chart column
    excludeChartColumns
      ? undefined
      : {
          colId: "stats.days.ctr",
          headerName: "CTR граф.",
          width: 50,
          filter: false,
          floatingFilter: false,
          aggFunc: ({ rowNode }: any) =>
            rowNode.level === -1 ? null : getGroupKeywordStats(rowNode)?.days,
          onCellClicked: ({ node }: any) => {
            const data = getTopKeywordData(node);
            if (data?.stats?.keyword && onDailyShowClick) {
              onDailyShowClick(data, node.group);
            }
          },
          cellRendererSelector: () => ({
            component: ColumnChart,
            params: { labelField: "ctr", label: STAT_LABELS.ctr },
          }),
          customParams: { suppressExport: true, exportValueFormatter: "" },
        },

    // CPC
    {
      field: "stats.cpc",
      type: ["currency.2", "zeroValue"],
      filter: "agNumberColumnFilter",
      headerName: STAT_LABELS.cpc,
      headerTooltip: "Средняя стоимость клика",
      width: 80,
      aggFunc: ({ rowNode, api }: any) => {
        const children = getEffectiveChildNodes(rowNode, api);
        return children.length > 0 ? aggregateRowStats(children)?.cpc : undefined;
      },
    },

    // CPM
    {
      field: "stats.cpm",
      type: ["currency.0", "zeroValue"],
      filter: "agNumberColumnFilter",
      headerName: STAT_LABELS.cpm,
      headerTooltip: "Стоимость одной тысячи показов рекламы",
      width: 75,
      aggFunc: ({ rowNode, api }: any) => {
        const children = getEffectiveChildNodes(rowNode, api);
        return children.length > 0 ? aggregateRowStats(children)?.cpm : undefined;
      },
    },

    // Spend (sum)
    {
      field: "stats.sum",
      type: ["currency.0", "zeroValue"],
      filter: "agNumberColumnFilter",
      headerName: STAT_LABELS.sum,
      width: 95,
      valueFormatter: ({ value }: any) =>
        formatNumber.currency(value, { fraction: value < 1 ? 2 : 0 }),
      aggFunc: ({ rowNode, api }: any) => {
        const children = getEffectiveChildNodes(rowNode, api);
        return children.length > 0 ? aggregateRowStats(children)?.sum : undefined;
      },
    },
  ].filter(Boolean);
}

// ---------------------------------------------------------------------------
// Grid helpers
// ---------------------------------------------------------------------------

const topKeywordDataCache = new WeakMap<any[], any>();

/** Get the keyword data for the top-viewed child in a grouped row. */
function getTopKeywordData(node: any): any | undefined {
  if (!node.childrenAfterGroup) return node.data;
  let cached = topKeywordDataCache.get(node.childrenAfterGroup);
  if (cached) return cached;
  cached = node.childrenAfterGroup
    ?.sort((a: any, b: any) => (b.data?.stats?.views || 0) - (a.data?.stats?.views || 0))
    ?.[0]?.data;
  if (cached) topKeywordDataCache.set(node.childrenAfterGroup, cached);
  return cached;
}

const groupStatsCache = new WeakMap<any[], KeywordStat>();

/** Get merged keyword stats for a group of rows (merging daily breakdowns). */
function getGroupKeywordStats(node: any): KeywordStat | undefined {
  if (!node.childrenAfterGroup) return node.data?.stats;
  let cached = groupStatsCache.get(node.childrenAfterGroup);
  if (cached) return cached;
  const childStats = node.childrenAfterGroup
    ?.filter((child: any) => !!child.data?.stats)
    .map((child: any) => child.data.stats);
  if (childStats) {
    cached = aggregateKeywordStats(childStats);
    groupStatsCache.set(node.childrenAfterGroup, cached);
  }
  return cached;
}

/** Extract flattened row data from the grid (filtered, top-level only). */
function extractGridRows(gridApi: any, limit?: number): any[] {
  const rows: any[] = [];
  gridApi.forEachNodeAfterFilterAndSort((node: any) => {
    if (limit && rows.length >= limit) return;
    if (node.level === 0) {
      const data = extractNodeData(node);
      if (data) rows.push(data);
    }
  });
  return rows;
}

function extractNodeData(node: any): any {
  // Actual implementation wraps ag-Grid node data extraction
  return node.data;
}

// ═══════════════════════════════════════════════════════════════════════════
//  STATE MANAGEMENT (Redux Toolkit slices + Saga actions)
// ═══════════════════════════════════════════════════════════════════════════

// ---------------------------------------------------------------------------
// Keyword actions feature slice
// ---------------------------------------------------------------------------

const KEYWORD_ACTIONS_MODEL = "feature/cmp-advert-keywords-actions";

interface KeywordActionsState {
  list?: string[];
  showModal?: { type: KeywordActionType; suppressAlertModal?: boolean };
  showAlertModal?: boolean;
}

const keywordActionsInitial: KeywordActionsState = {};

const keywordActionsSlice = createSlice({
  name: KEYWORD_ACTIONS_MODEL,
  initialState: keywordActionsInitial,
  reducers: {
    setList(state, action: PayloadAction<string[]>) {
      state.list = action.payload;
    },
    setShowModal(state, action: PayloadAction<KeywordActionsState["showModal"]>) {
      state.showModal = action.payload;
    },
    setShowAlertModal(state, action: PayloadAction<boolean>) {
      state.showAlertModal = action.payload;
    },
    reset() {
      return keywordActionsInitial;
    },
  },
});

const keywordActions = {
  ...keywordActionsSlice.actions,
  addExcluded: createAction(`${KEYWORD_ACTIONS_MODEL}/add-excluded`),
  addCommon: createAction(`${KEYWORD_ACTIONS_MODEL}/add-common`),
  addFixed: createAction(`${KEYWORD_ACTIONS_MODEL}/add-fixed`),
  addCustom: createAction(`${KEYWORD_ACTIONS_MODEL}/add-custom`),
  fixKeywordsEnable: createAction(`${KEYWORD_ACTIONS_MODEL}/fix-keywords-enable`),
  watcherStart: createAction(`${KEYWORD_ACTIONS_MODEL}/watcher-keywords-start`),
  watcherStop: createAction(`${KEYWORD_ACTIONS_MODEL}/watcher-keywords-stop`),
};

// ---------------------------------------------------------------------------
// Keyword list feature slice
// ---------------------------------------------------------------------------

const KEYWORD_LIST_MODEL = "feature/cmp-advert-keywords-list";

const keywordListSlice = createSlice({
  name: KEYWORD_LIST_MODEL,
  initialState: {} as { showModal?: boolean },
  reducers: {
    setShowModal(state, action: PayloadAction<boolean>) {
      state.showModal = action.payload;
    },
    reset() {
      return {};
    },
  },
});

const keywordListActions = {
  ...keywordListSlice.actions,
  load: createAction(`${KEYWORD_LIST_MODEL}/load`),
};

// ---------------------------------------------------------------------------
// Advert entity slice
// ---------------------------------------------------------------------------

const ADVERT_MODEL = "entity/advert";

// ---------------------------------------------------------------------------
// Deeplink create feature slice
// ---------------------------------------------------------------------------

const DEEPLINK_CREATE_MODEL = "feature/cmp-deeplink-create";

const deeplinkCreateSlice = createSlice({
  name: DEEPLINK_CREATE_MODEL,
  initialState: {} as { result?: { url: string; link: string }; showModal?: boolean },
  reducers: {
    setResult(state, action: PayloadAction<any>) {
      state.result = action.payload;
    },
    setShowModal(state, action: PayloadAction<boolean>) {
      state.showModal = action.payload;
    },
    reset() {
      return {};
    },
  },
});

// ---------------------------------------------------------------------------
// Deeplink entity slice
// ---------------------------------------------------------------------------

const DEEPLINK_ENTITY_MODEL = "entity/evirma/deeplink";

const deeplinkEntitySlice = createSlice({
  name: DEEPLINK_ENTITY_MODEL,
  initialState: {} as { list?: DeeplinkItem[] },
  reducers: {
    setList(state, action: PayloadAction<DeeplinkItem[]>) {
      state.list = action.payload;
    },
    appendToList(state, action: PayloadAction<DeeplinkItem[]>) {
      state.list = [...(state.list ?? []), ...action.payload];
    },
    reset() {
      return {};
    },
  },
});

// ---------------------------------------------------------------------------
// Search query stats slice (keyword analytics from WB "Jem" / seller analytics)
// ---------------------------------------------------------------------------

const SEARCH_QUERY_STATS_MODEL = "feature/cmp-search-query-stats";

// ---------------------------------------------------------------------------
// Keyword metadata entity (Evirma internal analytics)
// ---------------------------------------------------------------------------

const KEYWORD_METADATA_MODEL = "entity/evirma/keyword-metadata";

const KEYWORD_METADATA_CONFIG = {
  removeDataAfterDays: 2,
  sendingIntervalMinutes: 5,
};

// ═══════════════════════════════════════════════════════════════════════════
//  REACT HOOKS
// ═══════════════════════════════════════════════════════════════════════════

/** Fetch the current supplier UUID. */
function useSupplierUuid() {
  return useSuspenseQuery({
    queryKey: [ADVERT_MODEL, "uuid"],
    queryFn: async () => {
      // Calls the CMP-internal UUID extraction endpoint
      return ""; // Actual implementation uses CMP internal APIs
    },
    staleTime: Infinity,
    retry: false,
  });
}

/** Fetch full supplier info (name, INN, ID). */
function useSupplierInfo() {
  return useSuspenseQuery({
    queryKey: [ADVERT_MODEL],
    queryFn: async () => {
      const uuid = await useSupplierUuid().data;
      const info = await supplierApi.getInfo(uuid);
      return normalizeSupplierInfo(info as any, uuid);
    },
    staleTime: Infinity,
    retry: false,
  });
}

function normalizeSupplierInfo(raw: any, uuid: string): SupplierInfo {
  return {
    name: raw.name,
    inn: raw.inn,
    id: uuid,
    oldId: raw.contract[0].supplier_id,
  };
}

/** Hook: fetch the current WB API token and its metadata. */
function useWbApiToken() {
  const supplierUuid = useSupplierUuid();
  // Uses extension storage to retrieve the saved token for this supplier
  return useSuspenseQuery({
    queryKey: ["wb-api-token", supplierUuid.data],
    queryFn: async () => null as WbApiToken | null,
    staleTime: Infinity,
  });
}

/** Hook: manage the API token expired modal auto-show logic. */
function useApiTokenExpiredModal() {
  const apiToken = useWbApiToken();

  const show = useCallback(() => {
    if (apiToken.data?.isExpired) {
      // Trigger show of the API token modal
    }
  }, [apiToken.data?.isExpired]);

  const suppressShow = useCallback(() => {
    if (apiToken.data?.isExpired) {
      // Save "suppress" preference
    }
  }, [apiToken.data?.isExpired]);

  const resetSuppressShow = useCallback(() => {
    // Reset suppression
  }, []);

  return useMemo(() => ({ show, suppressShow, resetSuppressShow }), [
    show,
    suppressShow,
    resetSuppressShow,
  ]);
}

/** Hook: manage the search form state for position checking. */
function useSearchFormState(advert: Campaign, type: string): {
  saved: SearchFormState;
  save: () => void;
  state: SearchFormState;
  setState: (patch: Partial<SearchFormState>) => void;
} {
  const defaultState: SearchFormState = useMemo(
    () => ({
      productId: advert.productIds[0],
      destination: 0, // Filled from destination hook
      itemLimit: 100,
      withAuth: true,
      withAbTesting: false,
      withPersonalization: false,
    }),
    [advert],
  );

  const formKey = useMemo(() => `${advert.id}/${type}`, [advert, type]);
  const storedForm = useExtensionStorage(`search-form/${formKey}`, {
    debounceMs: 0,
    expiredAt: "+30d",
  });

  const [localOverrides, setLocalOverrides] = useState<Partial<SearchFormState>>({});
  const [appliedState, setAppliedState] = useState<Partial<SearchFormState>>({});

  const currentState = useMemo(
    () => ({ ...defaultState, ...storedForm.data, ...localOverrides }),
    [defaultState, storedForm.data, localOverrides],
  );

  const save = useCallback(() => {
    setAppliedState(currentState);
    const diff: Record<string, any> = {};
    for (const key of ["withPersonalization", "withAbTesting", "itemLimit", "destination"] as const) {
      if (currentState[key] !== undefined && currentState[key] !== defaultState[key]) {
        diff[key] = currentState[key];
      }
    }
    storedForm.save(diff, "+30d");
  }, [currentState, defaultState, formKey]);

  const savedState = useMemo(
    () => ({ ...defaultState, ...storedForm.data, ...appliedState }),
    [defaultState, storedForm.data, appliedState],
  );

  return useMemo(
    () => ({ saved: savedState, save, state: currentState, setState: setLocalOverrides }),
    [savedState, save, currentState, setLocalOverrides],
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  REACT COMPONENTS
// ═══════════════════════════════════════════════════════════════════════════

// ---------------------------------------------------------------------------
// Common UI components
// ---------------------------------------------------------------------------

/** Grid export button (exports ag-Grid data as Excel). */
function ExcelExportButton({
  gridRef,
  api,
  size,
  disabled,
}: {
  gridRef?: RefObject<any>;
  api?: any;
  size?: string;
  disabled?: boolean;
}) {
  const handleExport = useCallback(() => {
    const gridApi = gridRef?.current?.api || api;
    gridApi?.exportDataAsExcel();
  }, [api, gridRef]);

  return <Button onClick={handleExport} size={size} disabled={disabled} icon={<Icon.Excel />} />;
}

/** Keyword tag with icon prefix for excluded / fixed state. */
function KeywordTag({
  keyword,
  type,
  style,
  className,
}: {
  keyword: string;
  type?: KeywordActionType;
  style?: React.CSSProperties;
  className?: string;
}) {
  const combinedClass = classNames(className, {
    excluded: type === "excluded",
    fixed: type === "fixed",
  });

  const prefix =
    type === "excluded" ? (
      <Icon.CircleClose />
    ) : type === "fixed" ? (
      <Icon.CircleCheck />
    ) : undefined;

  return (
    <Tag className={combinedClass} style={style} prefix={prefix}>
      {keyword}
    </Tag>
  );
}

/** Keyword link tag with search link and cluster info. */
function KeywordLink({
  onClick,
  prefix,
  countChildren,
  keyword,
  type,
  hasCluster,
  isGroup,
}: {
  onClick?: () => void;
  prefix?: React.ReactNode;
  countChildren?: number;
  keyword: string;
  type?: KeywordActionType;
  hasCluster: boolean;
  isGroup: boolean;
}) {
  const searchPath = buildOutRoute(URLS.outRoute.marketPlaceSearch, { search: keyword });
  const searchUrl = `${URLS.wb.marketPlaceBaseUrl}${searchPath}`;

  return (
    <Tag
      onClick={onClick}
      prefix={prefix}
      suffix={
        <>
          {countChildren && <span>({countChildren})</span>}
          {!hasCluster && (
            <Tooltip
              placement="top"
              overlay="Кластер ключа не определен — рекомендуем временно не исключать данный ключ, пока кластер не будет определен."
            >
              <Icon.QuestionCircle />
            </Tooltip>
          )}
          <a href={searchUrl} target="_blank" rel="noreferrer">
            <Icon.Link />
          </a>
        </>
      }
    >
      <KeywordTag keyword={keyword} type={type} />
    </Tag>
  );
}

/** Product promo status badge. */
function PromoStatusBadge({
  isPromo,
  className,
}: {
  isPromo: boolean;
  className?: string;
}) {
  return (
    <Tag size="small" type={isPromo ? "success" : "inactive"} className={className}>
      <Flex gap="xs" align="center" wrap={false}>
        <Icon.Sale />
        <span>{isPromo ? "В акции" : "Не в акции"}</span>
      </Flex>
    </Tag>
  );
}

/** Product price badge. */
function PriceBadge({
  price,
  className,
}: {
  price: number;
  className?: string;
}) {
  return (
    <Tag type="transparent" className={className}>
      <Flex gap="4px" align="center" wrap={false}>
        <Icon.Ruble />
        <span>{formatNumber.currency(price, { fraction: 0, zero: true })}</span>
      </Flex>
    </Tag>
  );
}

/** Product detail card: shows nm ID, price, promo status, and stock info. */
function ProductDetailCard({ data }: { data: ProductDetail }) {
  const hasPromo = !!data.promotionId;
  const sizes = Object.values(data.quantity.sizes || {});
  const totalSizes = sizes.length;
  const outOfStockSizes = sizes.filter((s) => s.quantity === 0);
  const lowStockSizes = sizes.filter((s) => s.quantity > 0 && s.quantity < 5);
  const allOutOfStock = outOfStockSizes.length === totalSizes;
  const hasMultipleSizes = totalSizes > 1 && data.totalQuantity > 1 && !allOutOfStock;

  const productPath = buildOutRoute(URLS.outRoute.marketPlaceProduct, { id: data.id });
  const productUrl = `${URLS.wb.marketPlaceBaseUrl}${productPath}`;

  return (
    <Flex type="vertical">
      <div>
        <a href={productUrl} target="_blank" rel="noreferrer">
          {data.id}
        </a>
      </div>
      <Flex type="vertical" gap="xs">
        <Flex gap="m" align="center">
          <PriceBadge price={data.price / 100} />
          <PromoStatusBadge isPromo={hasPromo} />
        </Flex>
        <Flex type="horizontal" align="center" gap="m">
          {allOutOfStock ? (
            <Tag size="small" type="error">
              <Flex gap="xs" align="center">
                <Icon.CircleInfoFill />
                <Icon.WarehouseCart />
                {formatNumber.quantity(data.totalQuantity)}
              </Flex>
            </Tag>
          ) : (
            <Flex gap="xs" align="center">
              <Icon.WarehouseCart />
              {formatNumber.quantity(data.totalQuantity)}
            </Flex>
          )}
          {hasMultipleSizes && (
            <Flex gap="s" wrap>
              {outOfStockSizes.length > 0 && (
                <Tooltip
                  overlay={outOfStockSizes.map((s) => s.origName).join(", ")}
                  placement="bottom"
                >
                  <Tag type="error" size="small">
                    <Flex gap="xs" align="center">
                      <Icon.CircleInfoFill />
                      <span>
                        Выпали р-ры: <strong>{outOfStockSizes.length}</strong> шт.
                      </span>
                    </Flex>
                  </Tag>
                </Tooltip>
              )}
              {lowStockSizes.length > 0 && (
                <Tooltip
                  overlay={lowStockSizes
                    .map((s) => `${s.origName}: ${s.quantity} шт.`)
                    .join(", ")}
                  placement="bottom"
                >
                  <Flex align="center">
                    <span>Скоро закончатся р-ры:</span>
                    <strong>{lowStockSizes.length} шт.</strong>
                  </Flex>
                </Tooltip>
              )}
            </Flex>
          )}
        </Flex>
      </Flex>
    </Flex>
  );
}

/** Product card with image thumbnail. */
function ProductCard({ data }: { data: ProductDetail }) {
  return (
    <Flex gap="2xl" align="center" wrap={false}>
      <ProductImage nm={data.id} />
      <ProductDetailCard data={data} />
    </Flex>
  );
}

/** Skeleton placeholder for product card during loading. */
function ProductCardSkeleton() {
  return (
    <Flex gap="2xl" align="center" wrap={false}>
      <Skeleton width={38} />
      <Flex type="vertical">
        <Skeleton width="fill" />
        <Flex type="vertical" gap="xs">
          <Flex gap="m" align="center">
            <Skeleton width={75} />
            <Skeleton width={75} />
          </Flex>
          <Flex gap="m" align="center">
            <Skeleton width={75} />
            <Skeleton width={150} />
            <Skeleton width={200} />
          </Flex>
        </Flex>
      </Flex>
    </Flex>
  );
}

/** "New" badge for recently added features. */
function NewBadge({ value }: { value: boolean }) {
  if (!value) return null;
  return <Tag type="red">New</Tag>;
}

// ---------------------------------------------------------------------------
// Error / auth alert dialogs
// ---------------------------------------------------------------------------

/** WB marketplace auth required message (for position checking). */
function MarketplaceAuthRequiredMessage() {
  const wbLink = (
    <a href={URLS.wb.marketPlaceBaseUrl} target="_blank" rel="noreferrer">
      {URLS.wb.hostname}
    </a>
  );

  return (
    <Flex type="vertical" gap="l">
      <Flex type="horizontal" display="block" justify="center">
        <Icon.Warning />
      </Flex>
      <p>
        Для возможности проверки позиций по ключам вы должны быть авторизованы как
        покупатель на сайте {wbLink} для клиентов.
      </p>
      <p>
        Что нужно сделать:
        <ol>
          <li>В этом же браузере открыть клиентский сайт {wbLink}</li>
          <li>Авторизоваться под аккаунтом покупателя и обновить страницу</li>
          <li>Вернуться в рекламный кабинет и повторить попытку</li>
        </ol>
      </p>
      <Alert
        type="warning"
        title="Не получается авторизоваться?"
        message={
          <>
            <p>
              Некоторые сторонние плагины для браузера могут блокировать авторизацию
              на {wbLink}.
            </p>
            <p>
              Если войти не получается — временно отключите все плагины и попробуйте
              снова.
            </p>
          </>
        }
      />
    </Flex>
  );
}

/** Keyword exclusion limit error display. */
function KeywordExclusionLimitError({
  value,
  showLogo,
}: {
  value: { error: { message: string } };
  showLogo?: boolean;
}) {
  return (
    <Alert
      showLogo={showLogo}
      type="error"
      title="Превышен лимит исключений"
      message={value.error.message}
      buttons={
        <TextLink
          onClick={() =>
            window.open(URLS.evirma.channels.maxProWB.postUrl(979))
          }
        >
          Как с этим работать - читайте здесь
        </TextLink>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// API Token Management
// ---------------------------------------------------------------------------

/** WB API token info display (expiry, scopes, read/write status). */
function ApiTokenInfo({ token }: { token: WbApiToken }) {
  const { exp, scopes, isReadOnly } = useMemo(() => {
    if (!token)
      return { scopes: [] as string[], isReadOnly: true, exp: undefined };
    const readOnly = token.scopes.includes("token:read-only");
    return {
      exp: dayjs(token.expiredAt).format("L LT"),
      scopes: token.scopes.filter((s) => !["token:read-only", "token:read-write"].includes(s)),
      isReadOnly: readOnly,
    };
  }, [token]);

  return (
    <Flex type="vertical" gap="l">
      {exp && (
        <Flex type="vertical" key="expired">
          <span>Действителен до:</span>
          <Flex type="horizontal" gap="l" align="center">
            <Tag type={token.isExpired ? "error" : "success"}>{exp}</Tag>
            {token.isExpired && (
              <strong>Истек срок действия ключа - добавьте новый ключ</strong>
            )}
          </Flex>
        </Flex>
      )}
      <Flex type="vertical" key="scopes">
        <span>Права на методы:</span>
        <Flex gap="s">
          {scopes.map((scope) => (
            <Tag key={scope} type={scopes.includes(scope) ? "success" : "error"}>
              {scope}
            </Tag>
          ))}
        </Flex>
      </Flex>
      <Flex type="vertical" key="readOnly">
        <span>Права на запись:</span>
        <Tag type={isReadOnly ? "info" : "success"}>
          {isReadOnly ? "Только чтение" : "Чтение и запись"}
        </Tag>
      </Flex>
      <ApiKeyInstructionsLink />
    </Flex>
  );
}

/** "How to get API key?" link + modal. */
function ApiKeyInstructionsLink() {
  const [showInstructions, setShowInstructions] = useState(false);

  return (
    <div style={{ textAlign: "right" }}>
      <TextLink onClick={() => setShowInstructions(true)}>
        Как получить API ключ?
      </TextLink>
      <Modal
        open={showInstructions}
        onCloseClick={() => setShowInstructions(false)}
        title="Как получить API ключ"
      >
        <ApiKeyInstructions />
      </Modal>
    </div>
  );
}

/** API token edit form (input + validation + save). */
function ApiTokenForm({
  supplier,
  isSaving,
  token,
  onCancel,
  onSubmit,
  error,
}: {
  supplier: SupplierInfo;
  isSaving: boolean;
  token?: string;
  onCancel: () => void;
  onSubmit: (tokenValue: string) => Promise<void>;
  error?: Error | null;
}) {
  const [inputValue, setInputValue] = useState(token ?? "");

  const handleSave = async () => {
    await onSubmit(inputValue);
    onCancel();
  };

  // Validation warnings computed from the parsed token
  const warnings: Array<[string, React.ReactNode]> = [];
  // (Token parsing, scope checking, supplier ID matching omitted for brevity)

  return (
    <Flex gap="l" type="vertical">
      {token && <ApiKeyInstructionsLink />}
      <Flex type="horizontal" gap="3xl">
        <Flex type="vertical" gap="l">
          {!token && (
            <p>
              Для работы некоторых функций плагина, связанных с личным кабинетом,
              таких как получение бюджета кампании, статистики кампании и других,{" "}
              <b>требуются API ключ</b> (токен) кабинета продавца
            </p>
          )}
          <Input.Textarea
            value={inputValue}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
              setInputValue(e.target.value.trim())
            }
            placeholder="Вставьте в это поле ваш API ключ (токен) "
          />
          {warnings.map(([key, msg]) => (
            <div key={key}>{msg}</div>
          ))}
          {error && (
            <Alert
              type="error"
              title="Не удалось сохранить API-ключ"
              message={error.message}
            />
          )}
          <Button
            onClick={handleSave}
            disabled={token === inputValue || warnings.length > 0}
            type="purple"
            isLoading={isSaving}
          >
            Сохранить API-ключ
          </Button>
        </Flex>
        {!token && (
          <Flex type="vertical" gap="l">
            <h3>Инструкция: Как получить API ключ (токен) на WB?</h3>
            <ApiKeyInstructions />
          </Flex>
        )}
      </Flex>
    </Flex>
  );
}

// ---------------------------------------------------------------------------
// Campaign List Page components
// ---------------------------------------------------------------------------

/**
 * DOM observer that finds campaign link elements in the CMP campaigns list
 * and extracts campaign IDs from their href attributes.
 */
function useCampaignListItems(): Array<{ el: Element; data: { id: number } }> {
  const [items, setItems] = useState<Array<{ el: Element; data: { id: number } }>>([]);

  const containerEl = useDomElement(() => {
    // Try new CMP class first, then fall back to generic section selector
    return (
      document.querySelector(".Lpldtnoh") ??
      document.querySelector('main section div:has(a[href^="/campaigns/edit/"])')
    );
  });

  const parseItems = useCallback(
    (container: Element | null) => {
      if (!container) return;
      const linkEls =
        container.querySelectorAll(".on3syjz7").length > 0
          ? container.querySelectorAll(".on3syjz7")
          : container.querySelectorAll('a[href^="/campaigns/edit/"]');

      const parsed: Array<{ el: Element; data: { id: number } }> = [];
      linkEls.forEach((link) => {
        const match = link.getAttribute("href")?.match(/\d+$/i);
        const id = parseInt(match?.[0] ?? "");
        if (id) parsed.push({ el: link, data: { id } });
      });
      setItems(parsed);
    },
    [],
  );

  useEffect(() => {
    parseItems(containerEl);
    const observer = new MutationObserver(() => parseItems(containerEl));
    if (containerEl) observer.observe(containerEl, { childList: true });
    return () => observer.disconnect();
  }, [containerEl, parseItems]);

  return items;
}

/** Campaign list page: product detail overlays on each campaign row. */
function CampaignListPage({ listParams }: { listParams?: any }) {
  const campaignItems = useCampaignListItems();

  const requestData = useMemo(() => {
    if (campaignItems.length === 0) return undefined;
    return {
      listParams,
      ids: campaignItems.map(({ data }) => data.id),
    };
  }, [listParams, campaignItems]);

  if (!requestData) return null;

  return (
    <ErrorBoundary
      fallback={(error) => (
        <PortalInjector selector="section > div" append="after">
          {/* Error display */}
        </PortalInjector>
      )}
    >
      <React.Suspense fallback={<CampaignListSkeleton items={campaignItems} />}>
        <CampaignListProducts items={campaignItems} requestData={requestData} />
      </React.Suspense>
    </ErrorBoundary>
  );
}

function CampaignListSkeleton({
  items,
}: {
  items: Array<{ el: Element; data: { id: number } }>;
}) {
  return (
    <>
      {items.map(({ el, data }) => (
        <InlinePortal key={data.id} targetElement={el}>
          <ProductCardSkeleton />
        </InlinePortal>
      ))}
    </>
  );
}

function CampaignListProducts({
  items,
  requestData,
}: {
  items: Array<{ el: Element; data: { id: number } }>;
  requestData: any;
}) {
  // Fetch campaign + product data for all visible campaign IDs
  // and render ProductCard overlays on each campaign row
  return (
    <>
      {items.map(({ el, data }) => (
        <InlinePortal key={data.id} targetElement={el}>
          <Flex gap="s" type="vertical">
            {/* ProductCard for each product in this campaign */}
          </Flex>
        </InlinePortal>
      ))}
    </>
  );
}

/** API token suggestion injector (shown when token is missing/expired). */
function ApiTokenSuggestionInjector() {
  // Shows a banner suggesting to add an API token for extended analytics
  return null; // Rendered via PortalInjector when token is missing
}

// ---------------------------------------------------------------------------
// Campaign Edit Page components
// ---------------------------------------------------------------------------

/**
 * Keyword list items DOM observer for the campaign edit page.
 * Finds keyword elements in the CMP's native keyword list UI.
 */
function useKeywordListItems(): Array<{ el: Element; data: { keyword: string } }> {
  const [items, setItems] = useState<Array<{ el: Element; data: { keyword: string } }>>([]);

  const containerEl = useDomElement(() => {
    return (
      document.querySelector(".j5QfhgdB .rc-virtual-list-holder-inner") ??
      document.querySelector(".j5QfhgdB .GDNtuYNu") ??
      document.querySelector("#requests .rc-virtual-list-holder-inner")
    );
  });

  useEffect(() => {
    const parse = (container: Element | null) => {
      if (!container) return;
      const listItems = container.querySelectorAll(".DLd9voM2").length > 0
        ? container.querySelectorAll(".DLd9voM2")
        : container.querySelectorAll("li");

      const parsed: Array<{ el: Element; data: { keyword: string } }> = [];
      listItems.forEach((li) => {
        const keywordEl = li.querySelector(".JsOxZJhs") ?? li.querySelector("label");
        const keyword = keywordEl?.textContent;
        if (keyword && keywordEl) {
          parsed.push({ el: keywordEl, data: { keyword } });
        }
      });
      setItems(parsed);
    };

    parse(containerEl);
    const observer = new MutationObserver(() => parse(containerEl));
    if (containerEl) observer.observe(containerEl, { childList: true });
    return () => observer.disconnect();
  }, [containerEl]);

  return items;
}

/** Keyword action toolbar (exclude / fix / return to common / add custom). */
function KeywordActionToolbar({
  advert,
  nmId,
  gridRef,
  gridExportButton,
}: {
  advert: Campaign;
  nmId: number;
  gridRef?: RefObject<any>;
  gridExportButton?: React.ReactNode;
}) {
  const isKeywordListEmpty = false; // From keywordActions selectors
  const isSearchCatalog = advert.type === CampaignType.SearchCatalog;
  const isLoading = false; // From loading selectors

  const handleExclude = () => {
    analytics.click(`${KEYWORD_ACTIONS_MODEL}/add-excluded`);
    // Dispatch exclude action
  };

  const handleFix = () => {
    analytics.click(`${KEYWORD_ACTIONS_MODEL}/add-fixed`);
    // Dispatch fix action
  };

  const handleReturnToCommon = () => {
    analytics.click(`${KEYWORD_ACTIONS_MODEL}/add-common`);
    // Dispatch return-to-common action
  };

  return (
    <Flex gap="l" type="vertical">
      <Flex type="horizontal" justify="space-between">
        <Flex type="horizontal">
          {gridExportButton}
          <Button
            onClick={handleExclude}
            disabled={isKeywordListEmpty || isLoading}
            isLoading={isLoading}
            type="grey"
            prefix={<Icon.CircleClose />}
          >
            Исключить
          </Button>
          {isSearchCatalog && (
            <Button
              onClick={handleFix}
              disabled={isKeywordListEmpty || isLoading}
              isLoading={isLoading}
              type="grey"
              prefix={<Icon.CircleCheck />}
            >
              Зафиксировать
            </Button>
          )}
          <Button
            onClick={handleReturnToCommon}
            disabled={isKeywordListEmpty || isLoading}
            isLoading={isLoading}
            type="purple"
          >
            Вернуть в общие
          </Button>
          <Button
            onClick={() => {
              /* Show add-custom-excluded modal */
            }}
            disabled={isLoading}
            type="grey"
          >
            Добавить свои исключения
          </Button>
          {isSearchCatalog && (
            <Button
              onClick={() => {
                /* Show add-custom-fixed modal */
              }}
              disabled={isLoading}
              type="grey"
            >
              Добавить свои фиксированные
            </Button>
          )}
        </Flex>
      </Flex>
    </Flex>
  );
}

/** Custom keyword input (textarea for multi-line keyword entry). */
function CustomKeywordInput({
  advertId,
  type,
  suppressAlertModal,
}: {
  advertId: number;
  type: KeywordActionType;
  suppressAlertModal?: boolean;
}) {
  const [keywords, setKeywords] = useState<string[]>([]);
  const [fixedEnabled, setFixedEnabled] = useState(true);

  const handleSubmit = () => {
    const trimmed = keywords.map((k) => k.trim()).filter(Boolean);
    // Dispatch addCustom action with { items: trimmed, type, fixedEnable }
  };

  const hasKeywords = keywords.filter((k) => k.trim()).length > 0;

  return (
    <Flex type="vertical" gap="l">
      <Input.Textarea
        value={keywords.join("\n")}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
          setKeywords(e.target.value.split(/\n+/))
        }
        style={{ "--input-field-height": "25vh" } as React.CSSProperties}
      />
      {type === "fixed" && (
        <Flex as="label" type="horizontal">
          <Checkbox checked={fixedEnabled} onChange={() => setFixedEnabled(!fixedEnabled)} />
          <span>Включить показ РК только по фиксированным фразам</span>
        </Flex>
      )}
      <div>
        <Button type="purple" onClick={handleSubmit} disabled={!hasKeywords}>
          Добавить
        </Button>
      </div>
    </Flex>
  );
}

/** Campaign edit page root component. */
function CampaignEditPage() {
  // Extract campaignId from URL: /campaigns/edit/:id
  const campaignId = useMemo(() => {
    const match = window.location.pathname.match(/\/campaigns\/edit\/(\d+)/);
    return match ? parseInt(match[1]) : 0;
  }, []);

  return (
    <>
      {/* Navigation injector (after header) */}
      {/* Keyword management modal */}
      {/* Stats sections: daily analytics, search query stats, position tracking */}
    </>
  );
}

// ---------------------------------------------------------------------------
// External Traffic Page components
// ---------------------------------------------------------------------------

/** External traffic page: deeplink management + stats grid. */
function ExternalTrafficPage() {
  const findInjectionPoint = useCallback(() => {
    // Try the new CMP layout class, fall back to finding the first div after header
    const el = document.querySelector(".Ktst-QIY");
    if (el) return el;
    const header = document.querySelector("header");
    if (!header) return null;
    return [...(header.parentElement?.children ?? [])].find(
      (child) => child.tagName.toLowerCase() === "div",
    ) ?? null;
  }, []);

  return (
    <>
      <PortalInjector selector={findInjectionPoint} append="before" tagName="section">
        {/* Deeplink stats view section */}
        <ErrorBoundary>
          <React.Suspense fallback={<LoadingSpinner />}>
            <DeeplinkStatsSection />
          </React.Suspense>
        </ErrorBoundary>
      </PortalInjector>
    </>
  );
}

/** Deeplink stats section: creation form + grid. */
function DeeplinkStatsSection() {
  return (
    <Flex type="vertical" gap="l">
      {/* Deeplink creation form */}
      {/* Deeplink stats grid */}
    </Flex>
  );
}

/** Deeplink URL display with copy button. */
function DeeplinkUrlDisplay({ value }: { value: string }) {
  return (
    <Tag
      suffix={
        <Button onClick={() => navigator.clipboard.writeText(value)}>
          <Icon.Copy />
        </Button>
      }
    >
      <a href={value} target="_blank" rel="noreferrer">
        {value}
      </a>
    </Tag>
  );
}

// ---------------------------------------------------------------------------
// Tochka bank integration (finances page)
// ---------------------------------------------------------------------------

/** Finds the "Финансы" text element in the CMP sidebar. */
function findFinancesNavElement(): Element | null {
  return (
    Array.from(document.querySelectorAll('[class*="ant-typography"]')).find(
      (el) => el.textContent?.trim()?.toLowerCase() === "финансы",
    )?.parentElement ?? null
  );
}

/** Tochka bank budget top-up button injector. */
function TochkaBankInjector() {
  return (
    <Router>
      <Route path="/campaigns/finances">
        <PortalInjector selector={findFinancesNavElement} append="before">
          <Button>Увеличить рекламный бюджет</Button>
        </PortalInjector>
      </Route>
    </Router>
  );
}

// ---------------------------------------------------------------------------
// Background analytics tasks
// ---------------------------------------------------------------------------

/** Installed extensions detection + analytics. */
function InstalledExtensionsAnalyticsTask() {
  // Detects other installed WB extensions and sends analytics
  return null;
}

/** UI config analytics task. */
function UiConfigAnalyticsTask() {
  // Sends UI config values to analytics
  return null;
}

// ---------------------------------------------------------------------------
// Global overlay components (body-level portals)
// ---------------------------------------------------------------------------

function BodyOverlays() {
  return (
    <PortalInjector selector="body">
      {/* Telegram bot subscription check overlay */}
      {/* Global notifications */}
    </PortalInjector>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  PAGE ROUTER
// ═══════════════════════════════════════════════════════════════════════════

/** Parse URL search params into an object. */
function useUrlSearchParams(): Record<string, string> {
  return useMemo(() => {
    const url = new URL(window.location.href);
    return Object.fromEntries(url.searchParams.entries());
  }, [window.location.href]);
}

/** Main CMP page router. */
function CmpPageRouter() {
  const { showApiTokenModal } = useUrlSearchParams();
  const { show: showExpiredTokenModal } = useApiTokenExpiredModal();
  const openApiTokenModal = () => {
    /* Open API token modal programmatically */
  };

  useEffect(() => {
    showExpiredTokenModal();
  }, [showExpiredTokenModal]);

  useEffect(() => {
    if (showApiTokenModal) openApiTokenModal();
  }, [showApiTokenModal]);

  return (
    <Router>
      <Route path="/campaigns/list">
        <ErrorBoundary fallback={GlobalErrorFallback}>
          <CampaignListPage />
        </ErrorBoundary>
        <BodyOverlays />
      </Route>
      <Route path="/campaigns/edit/:id">
        <ErrorBoundary fallback={GlobalErrorFallback}>
          <CampaignEditPage />
        </ErrorBoundary>
        <BodyOverlays />
      </Route>
      <Route path="/external-traffic">
        <ErrorBoundary fallback={GlobalErrorFallback}>
          <ExternalTrafficPage />
        </ErrorBoundary>
      </Route>
    </Router>
  );
}

/** Global error fallback for ErrorBoundary. */
function GlobalErrorFallback({ eventId }: { eventId?: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const existing = document.querySelector(".evirma-error-wrapper");
    setVisible(!existing);
  }, []);

  if (!visible) return null;

  return (
    <div className="evirma-error-wrapper">
      <ErrorBoundary>
        {/* Error alert with logo, event ID, and close button */}
      </ErrorBoundary>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  HEADER INJECTOR (main UI entry)
// ═══════════════════════════════════════════════════════════════════════════

/** Header section: injects the EVIRMA toolbar after the CMP header. */
function HeaderInjector() {
  return (
    <PortalInjector selector="header" append="after" tagName="section">
      <ErrorBoundary>
        <React.Suspense
          fallback={
            <Flex type="horizontal" display="block" align="center" gap="2xl">
              <LogoHeader withVersion />
              <LoadingSpinner />
            </Flex>
          }
        >
          <CmpPageRouter />
        </React.Suspense>
      </ErrorBoundary>
    </PortalInjector>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  API TOKEN MODAL (global)
// ═══════════════════════════════════════════════════════════════════════════

const API_TOKEN_MODAL_MODEL = "widget/wb-api-token-modal";

/** Global API token management modal. */
function ApiTokenModal() {
  const [showModal, setShowModal] = useState(false);
  const { suppressShow } = useApiTokenExpiredModal();

  const handleClose = useCallback(() => {
    suppressShow();
    setShowModal(false);
    // Remove ?showApiTokenModal from URL
    const url = new URL(window.location.href);
    url.searchParams.delete("showApiTokenModal");
    window.history.pushState({}, "", url);
  }, [suppressShow]);

  // Listen for messages from the popup to open the modal
  useEffect(() => {
    const listener = (message: any) => {
      if (
        message.source === MessageSource.PopUp &&
        message.action === ExtensionAction.WbApiTokenModalShow
      ) {
        setShowModal(true);
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  useEffect(() => {
    if (showModal) {
      analytics.pageView(API_TOKEN_MODAL_MODEL);
    }
  }, [showModal]);

  return (
    <Modal
      open={showModal}
      onCloseClick={handleClose}
      title={
        <>
          API ключ{" "}
          <React.Suspense fallback={<Skeleton width={200} />}>
            {/* Supplier name */}
          </React.Suspense>
        </>
      }
      maskClosable={false}
    >
      <ErrorBoundary>
        <React.Suspense fallback={<LoadingSpinner />}>
          {/* ApiTokenForm content */}
        </React.Suspense>
      </ErrorBoundary>
    </Modal>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  AUTH REQUIRED DIALOG
// ═══════════════════════════════════════════════════════════════════════════

/** Dialog shown when marketplace authentication is required for position checking. */
function AuthRequiredDialog() {
  const [showAlert, setShowAlert] = useState(false);

  const handleClose = useCallback(() => setShowAlert(false), []);
  const handleLogin = useCallback(() => {
    window.open(`${URLS.wb.marketPlaceBaseUrl}/security/login`);
  }, []);

  return (
    <Modal open={showAlert} title="Проверка позиций недоступна" onCloseClick={handleClose}>
      <Flex type="vertical" gap="4xl">
        <MarketplaceAuthRequiredMessage />
        <Button type="blue" onClick={handleLogin}>
          Авторизоваться на клиентском сайте
        </Button>
      </Flex>
    </Modal>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  ROOT APP COMPONENT
// ═══════════════════════════════════════════════════════════════════════════

/** Application initialization model (readiness gate). */
const APP_INIT_MODEL = "app/init";

/**
 * Root component of the CMP content script.
 *
 * Initializes the app, waits for readiness, then renders:
 *   1. HeaderInjector — main toolbar + page router (campaigns list, edit, external traffic)
 *   2. TochkaBankInjector — budget top-up button on the finances page
 *   3. ContextLost/VersionUpdate notifications
 *   4. ApiTokenModal — global API token management modal
 *   5. AuthRequiredDialog — marketplace auth warning
 *   6. Background analytics tasks (installed extensions, UI config, supplier sync)
 */
function CmpApp() {
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    // Dispatch app initialization action
    setIsReady(true);
  }, []);

  if (!isReady) return null;

  return (
    <>
      {/* Main UI */}
      <HeaderInjector />
      <TochkaBankInjector />

      {/* Context-lost & version-update notifications (portal into body) */}

      {/* API token modal (global) */}
      <ErrorBoundary>
        <React.Suspense>
          <ApiTokenModal />
        </React.Suspense>
      </ErrorBoundary>

      {/* Auth required dialog */}
      <AuthRequiredDialog />

      {/* Background analytics tasks */}
      <ErrorBoundary>
        <React.Suspense>
          {/* InstalledExtensionsAnalyticsTask, UiConfigAnalyticsTask, SupplierSyncTask */}
        </React.Suspense>
      </ErrorBoundary>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  ENTRY POINT
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Bootstrap the CMP content script.
 *
 * Called by the entry-point loader (assets/BRcLEfdO.js) which records
 * injection timing and passes perf data.
 */
export function onExecute(_perf?: { perf: { injectTime: number; loadTime: number } }): void {
  renderApp(
    <AppProviders>
      <CmpApp />
    </AppProviders>,
  );
}
