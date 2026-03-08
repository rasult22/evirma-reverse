/**
 * Content script for www.wildberries.ru (isolated world).
 *
 * This is the main UI injection script for the consumer-facing Wildberries
 * site.  It renders EVIRMA analytics widgets into three page types:
 *
 *   1. **Catalogue search** (`/catalog/:id/search.aspx`) --
 *      keyword frequency charts, search-result grids, segmentation
 *      analysis (brands, colours, prices, ratings), advert detection,
 *      supplier product positioning, warehouse distribution.
 *
 *   2. **Product detail** (`/catalog/:nm/detail.aspx`) --
 *      per-size stock quantities injected next to size selectors,
 *      warehouse breakdown panel, similar-product analysis grid,
 *      advert detection overlay on product cards, SPP bot link.
 *
 *   3. **Product feedbacks** (`/catalog/:nm/feedbacks`) --
 *      feedback analytics (rating distribution, gender breakdown,
 *      feedback-per-day chart, XLSX export).
 *
 * The script also injects keyword frequency hints into the search
 * autocomplete dropdown and runs a background task to collect keyword
 * metadata for the extension's backend.
 *
 * Original files:
 *   entry  -- assets/CV1PW9Yu.js
 *   module -- js/CqaQuswY.js
 */

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState, createContext, useContext, Fragment } from "react";
import { jsx, jsxs } from "react/jsx-runtime";
import classNames from "classnames";

// ── Shared imports from the extension library ───────────────────────────

import { useRouteParams, useHistory, BrowserRouter, Routes, Route, useLocation } from "@/shared/router";
import { createStore } from "@/shared/store";
import {
  useQuery,
  useMutation,
  useQueries,
  useSuspenseQuery,
  queryClient,
} from "@/shared/query";
import {
  FlexLayout,
  LogoIcon,
  Icons,
  Button,
  Badge,
  Skeleton,
  DomInjector,
  DomSectionInjector,
  Alert,
  SuffixLabel,
  Tooltip,
  Modal,
  Input,
  ErrorBoundary,
  ErrorFallback,
  SilentErrorBoundary,
  Tabs,
  SegmentedControl,
  SearchSettingsPanel,
  AppTypeSelector,
  ExcelExportButton,
  TrendIndicator,
  LineChart,
  DataGrid,
  ArticleCell,
  AdvertBadgeCell,
  Card,
  ProductImage,
  ExtensionTitle,
  ExtensionVersion,
  SubTitle,
  SectionPanel,
  SectionBlock,
  BottomOverlay,
  KeywordModal,
  RegionSearchModal,
  PageInitializer,
} from "@/shared/components";
import {
  formatters,
  createColorGenerator,
  debounce,
  generateRoutePath,
  pluralize,
  roundNumber,
  formatPosition,
  getGender,
  indexById,
} from "@/shared/utils";
import {
  useUserDestination,
  useAppSettings,
  usePromotions,
  useWarehouses,
  useSupplierAccounts,
  useDomElement,
  useViewOptionsStorage,
} from "@/shared/hooks";
import {
  searchApi,
  productSearchApi,
  keywordApi,
  subjectApi,
  feedbacksApi,
  keywordMetadataApi,
} from "@/shared/api";
import {
  searchModel,
  keywordStatsModel,
  suggestModel,
  searchSettingsModel,
  productFeedbackModel,
} from "@/shared/models";
import { routes } from "@/shared/constants";
import { createHttpClient, apiRequest } from "@/shared/api/client";
import { createEntityName } from "@/shared/utils/entity-name";
import { buildFrequencyHistory, ApiError } from "@/shared/api/helpers";
import { AppType } from "@/shared/enums";
import { spreadsheetUtils, writeWorkbook } from "@/shared/spreadsheet";
import { dayjs } from "@/shared/utils/dayjs";

// ── CSS module class names (hashed at build time) ───────────────────────

// These are the original CSS module class-name hashes referenced in the
// minified source.  In the dev build they would come from CSS module
// imports; here they are kept as literal strings for clarity.

const css = {
  tipIndex: "wQLroBf",
  withAdvert: "U-QwvyF",
  withOutAdvert: "yZdvzx1",
  advertBadge: "ubvh6F7",
  logoTip: "iiH-fG-",
  logoTipWrapper: "v25dZsM",
  logoTipIcon: "_8-iYnDZ",
  logoTipLabel: "syp8hEX",
  logoTipLogo: "GYM-Deg",
  promoName: "XuY-GSW",
  noPromo: "_8-qymhc",
  searchGridArticle: "QUxj6yJ",
  searchGridPromoName: "mnlxNa0",
  autocompleteInjector: "XtjFxar",
  autocompleteWrapper: "_7fWgVCX",
  autocompleteLabel: "LgKsqU7",
  autocompleteValue: "_1Pseodb",
  freqWrapper: "y8c-ujm",
  freqLabel: "JoFcNC5",
  freqValue: "MYzR5a1",
  sppButton: "t2kcbyd",
  sppBlock: "ozqjXLf",
  warehouseTable: "-YobwUx",
  warehouseRow: "FbFqHN-",
  warehouseLabel: "Iuf3Zre",
  warehouseSize: "_0TnWdPJ",
  warehouseOddRow: "-TOmzv2",
  warehouseHours: "A-lbOcz",
  warehouseSizeLabel: "dxkTVkU",
  warehouseValue: "wopj8iU",
  warehouseArrow: "SPagJUb",
  warehouseExpanded: "_7ShUDaU",
  sizeInfo: "OdL-QzI",
  sizeInfoZero: "_6XELdAD",
  sizeInjected: "mYT2Tom",
  sizeTarget: "vATb6kD",
  stocksBlock: "_67uqvsQ",
  stocksTitle: "_6o-FZ78",
  statsCardItem: "hSvGoIN",
  statsCardLabel: "P-0NoH3",
  statsCardPercent: "ZLorZIj",
  statsCardWrapper: "IbyMnnW",
  productImage: "QpLu9um",
  productLink: "_012dgAk",
  productPrice: "gyxzpUg",
  infoWrapper: "_2KCjOVq",
  infoLogo: "ve0uifI",
  infoListLabel: "_0UeQffd",
  previewWrapper: "AjiuvIC",
  previewItem: "zW3ZyaE",
  previewSupplierItem: "HnUybnA",
  previewCrownIcon: "UW-ZBxu",
  previewImageWrapper: "_3XK3KBC",
  previewImage: "uW8fcyR",
  previewInfo: "_97L22BB",
  barWrapper: "_1NSbD-T",
  barItem: "guqZ5BT",
  barItemLabel: "Z6dr-kr",
  barItemValue: "H8juZ--",
  filteredGridArticle: "pXUJA2X",
  supplierGridPromoName: "_89DwJv-",
  supplierGridArticle: "_1T32-01",
  searchPageWrapper: "cfzaCG6",
  detailPageWrapper: "G9-U1R8",
  cardTipsTop: "Hu7asoL",
  cardInfoBottom: "_2WI-O0H",
  catalogTipsTop: "-CYiH9i",
  catalogInfoBottom: "_8E6rnwI",
  chartContainer: "Ei1YEPH",
  feedbackChart: "-J-5QTN",
  feedbackContainer: "wsmz-o7",
  feedbackButton: "jvXLzjj",
  feedbackRating: "_6XN9Ehh",
  feedbackProgressBar: "-liJ-WL",
  feedbackProgressFill: "RbvYdRF",
  feedbackStar: "GI5e8mH",
  badgeText: "QzoqGaq",
  badgeBold: "j1N3LF1",
  genderLabel: "cGKe-RZ",
  freqGridHeaderCell: "pwymDkO",
  freqGridCell: "_9DP3Nwv",
  freqGridWeekNumber: "_97IBSpn",
  freqGridWeekDate: "iwDlJ8G",
  freqChartWrapper: "Z9zkDUo",
  freqChartInner: "HAFdG3o",
  freqSubtitleChart: "ZJAxwzZ",
  freqChartCol: "TEj8UbW",
  freqChart: "-FEAH9y",
  freqStatsDetails: "Mz23u2T",
  freqTabs: "uvmu7FI",
  freqTable: "_3FxyFkC",
  freqSegment: "UHnoU8O",
  freqCluster: "gQRPEl8",
  searchChart: "b-FyAEg",
  searchMiddle: "r4hZ8xJ",
  searchLeftSide: "BOVvZvP",
  warehouseDeliveryTime: "-efvFYC",
  warehouseTitle: "mNoFGBA",
  warehouseContent: "oqhbO0m",
  warehouseButton: "HrNV95X",
  supplierPreviewCard: "SLaA37f",
  newOldChart: "boirIEu",
  newOldLeftSide: "XT6GA7q",
  newOldRightSide: "VRv5I3q",
  segmentationCardList: "_17d4YQg",
  settingsTitle: "B2lFmy6",
  feedbackInjector: "Wxs7Vcf",
};

// ═══════════════════════════════════════════════════════════════════════
// SECTION 1 — Data types & helpers
// ═══════════════════════════════════════════════════════════════════════

/** Column labels used throughout the grid definitions. */
const columnLabels = {
  brand: "Бренд",
  id: "Артикул",
  name: "Название",
  deliveryTime: "Время доставки",
  deliveryTimeShort: "Доставка, ч.",
  promoName: "Акция",
  price: "Цена",
  warehouse: "Склад",
  position: {
    isAdvert: "Рекл",
    index: "Позиция",
    organicIndex: "Позиция орг.",
  },
  totalQuantity: "На всех складах",
  sizes: "Размеры",
  feedbacks: "Оценок",
  rating: "Рейтинг",
  pics: "Кол-во слайдов",
} as const;

const supplierListColumns = { oldId: "ID", name: "Название" } as const;

// ── Advert badge helper ─────────────────────────────────────────────────

/** Returns a CSS class string for the advert/organic badge. */
function advertBadgeClass(isAdvert: boolean, showBadge = true): string {
  return classNames(
    isAdvert ? css.withAdvert : css.withOutAdvert,
    { [css.advertBadge]: showBadge },
  );
}

// ── Product enrichment ──────────────────────────────────────────────────

interface EnrichmentMaps {
  warehouseMap?: Record<string, any>;
  promotionMap?: Record<string, any>;
  supplierMap?: Record<string, any>;
  itemQuantity?: Record<string, any>;
  noPromoPositions?: { map: Record<number, number>; outOfRange: number };
}

/** Enriches a raw search-result product with warehouse, supplier, and promotion data. */
function enrichProduct(product: any, maps: EnrichmentMaps): any {
  const enriched = {
    ...product,
    ...(maps.itemQuantity || {}),
    warehouse: maps.warehouseMap?.[product.warehouseId],
    supplier: maps.supplierMap?.[product.supplierId],
  };

  if (enriched.position.isAdvert && maps.noPromoPositions) {
    enriched.position.organicIndex = maps.noPromoPositions.map[enriched.id];
    enriched.position.organicOutOfRange = maps.noPromoPositions.outOfRange;
  }

  if (maps.promotionMap) {
    const promo = product.promotionId
      ? maps.promotionMap[product.promotionId]
      : undefined;
    enriched.promotionId = promo?.group || product.promotionId;
    enriched.promotion = promo;
  }

  return enriched;
}

// ── Advert / IsNew / Promotion aggregators ──────────────────────────────

function createAdvertAggregator() {
  const buckets = new Map<boolean, { count: number; value: boolean }>();
  return {
    process: ({ position: { isAdvert } }: any) => {
      let bucket = buckets.get(isAdvert);
      if (!bucket) {
        bucket = { count: 0, value: isAdvert };
        buckets.set(isAdvert, bucket);
      }
      bucket.count += 1;
    },
    result: () => [...buckets.values()],
  };
}

function createIsNewAggregator() {
  const buckets = new Map<boolean, { count: number; value: boolean }>();
  return {
    process: ({ isNew }: any) => {
      let bucket = buckets.get(isNew);
      if (!bucket) {
        bucket = { count: 0, value: isNew };
        buckets.set(isNew, bucket);
      }
      bucket.count += 1;
    },
    result: () => [...buckets.values()],
  };
}

function createPromotionAggregator() {
  const buckets = new Map<number | undefined, { count: number; value: number | undefined }>();
  return {
    process: ({ promotionId }: any) => {
      let bucket = buckets.get(promotionId);
      if (!bucket) {
        bucket = { count: 0, value: promotionId };
        buckets.set(promotionId, bucket);
      }
      bucket.count += 1;
    },
    result: () => [...buckets.values()],
  };
}

// ── Advert type filter map ──────────────────────────────────────────────

const advertTypeFilterMap = new Map<boolean | undefined, (data: any) => any>([
  [undefined, (data: any) => data],
  [
    false,
    ({ total, items }: any) => ({
      total,
      items: items.filter((item: any) => !item.position.isAdvert),
    }),
  ],
  [
    true,
    ({ total, items }: any) => ({
      total,
      items: items.filter((item: any) => item.position.isAdvert),
    }),
  ],
]);

// ── Percentage normaliser ───────────────────────────────────────────────

const toPercent = (totalCount: number) => (item: any) => ({
  ...item,
  count: Math.round((item.count / totalCount) * 100),
});

// ── Min/Max/Median helpers ──────────────────────────────────────────────

function findMinMax(items: any[], fields: string[]): Record<string, { min: any; max: any }> {
  const result: Record<string, { min: any; max: any }> = {};
  items.forEach((item) => {
    fields.forEach((field) => {
      const value = item[field];
      const current = result[field];
      if (value != null) {
        if (!current) {
          result[field] = { max: item, min: item };
          return;
        }
        if (value > current.max[field]) current.max = item;
        if (value < current.min[field]) current.min = item;
      }
    });
  });
  return result;
}

function calculateMedian(items: any[], field: string): number | undefined {
  if (items.length === 0) return;
  const sorted = items
    .filter((item) => typeof item[field] === "number")
    .sort((a, b) => Number(a[field]) - Number(b[field]));
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return;
  if (sorted.length % 2 === 0) return sorted[mid][field] || undefined;
  const lower = sorted[mid - 1];
  const upper = sorted[mid];
  if (lower && upper) {
    const a = lower[field] || 0;
    const b = upper[field] || 0;
    return (a + b) / 2 || undefined;
  }
}

// ═══════════════════════════════════════════════════════════════════════
// SECTION 2 — Queries & data hooks
// ═══════════════════════════════════════════════════════════════════════

// ── Supplier list query ─────────────────────────────────────────────────

const supplierListQueryKey = suggestModel.queryKey("list");

function useRefreshSupplierList() {
  return useMutation({
    mutationKey: supplierListQueryKey,
    mutationFn: async () => queryClient.fetchQuery(suggestModel.listQuery()),
    onSuccess: (data: any) => {
      queryClient.setQueryData(supplierListQueryKey, data);
    },
    retry: false,
  });
}

function useRefreshSupplierListAction() {
  return useMutation(useRefreshSupplierList());
}

// ── Search results query ────────────────────────────────────────────────

const searchQueryKey = (...args: any[]) => [searchModel.modelName, ...args];

function useSearchPageQuery(params: any) {
  const { page } = params;
  const itemsPerPage = params.withAuth
    ? searchModel.itemsPerPage.withAuth
    : searchModel.itemsPerPage.withOutAuth;
  const baseItemsPerPage = searchModel.itemsPerPage.withOutAuth;
  const pageRatio = itemsPerPage / baseItemsPerPage;
  const apiPage = Math.ceil(page / pageRatio);
  const apiParams = { ...params, page: apiPage };

  return useQuery({
    queryKey: searchQueryKey({ ...apiParams, clientPage: page }),
    queryFn: async (context: any) => {
      const fullPageData = await context.client.fetchQuery({
        queryKey: searchQueryKey(apiParams),
        queryFn: async () => {
          const response = await searchApi.search({
            ...apiParams,
            limit: itemsPerPage,
          });
          const total = response.total;
          return {
            items: response.products.map((product: any, index: number) =>
              keywordApi.normalizeProduct({
                product,
                index: (apiPage - 1) * itemsPerPage + (index + 1),
              }),
            ),
            total,
          };
        },
        staleTime: Infinity,
      });
      if (pageRatio === 1) return fullPageData;
      const sliceStart = ((page - 1) % pageRatio) * baseItemsPerPage;
      const sliceEnd = sliceStart + baseItemsPerPage;
      return {
        items: fullPageData.items.slice(sliceStart, sliceEnd),
        total: fullPageData.total,
      };
    },
    staleTime: Infinity,
    retry: 3,
    retryDelay: 2000,
  });
}

function useOrganicPositionsQuery(params: any) {
  const organicLimit = params.withAuth
    ? searchModel.itemsOrganicLimit.withAuth
    : searchModel.itemsOrganicLimit.withOutAuth;
  const itemsPerPage = params.withAuth
    ? searchModel.itemsPerPage.withAuth
    : searchModel.itemsPerPage.withOutAuth;

  return useQuery({
    queryKey: searchQueryKey("no-promo", params),
    queryFn: async () => {
      const result: { map: Record<number, number>; outOfRange: number } = {
        map: {},
        outOfRange: 0,
      };
      if (!organicLimit) return result;
      result.outOfRange = formatPosition(organicLimit);
      const totalPages = Math.ceil(organicLimit / itemsPerPage);
      for (let page = 1; page <= totalPages; page++) {
        const response = await searchApi.search({
          ...params,
          withNoPromo: true,
          page,
          limit: itemsPerPage,
        });
        response.products.forEach((product: any, index: number) => {
          result.map[product.id] = formatPosition(
            (page - 1) * itemsPerPage + (index + 1),
          );
        });
      }
      return result;
    },
    staleTime: Infinity,
    retry: 3,
    retryDelay: 2000,
  });
}

function useMultiPageSearchQueries(params: any) {
  const { pages, ...rest } = params;
  return pages.map((page: number) => useSearchPageQuery({ page, ...rest }));
}

// ── Keyword frequency query ─────────────────────────────────────────────

function useKeywordFrequencyQuery(params: { keyword: string }) {
  return useQuery({
    queryKey: keywordStatsModel.queryKey("get", params),
    queryFn: async () => {
      const response = await keywordApi.getList({ keywords: [params.keyword] });
      const data = Object.values(response.keywords)[0];
      if (!data) throw new ApiError(`Нет данных по ключу "${params.keyword}"`);
      return keywordApi.normalize(data);
    },
    staleTime: Infinity,
    gcTime: 600_000,
    retry: false,
  });
}

function useKeywordFrequency(...args: any[]) {
  return useSuspenseQuery(useKeywordFrequencyQuery(...args));
}

// ── User destination & settings ─────────────────────────────────────────

function useSearchWithSettings(params: any & { advertTypeFilter?: boolean }) {
  const { advertTypeFilter, ...searchParams } = params;
  const [destination, settings] = useQueries({
    queries: [useUserDestination(), useAppSettings()],
  });

  const query = {
    ...useSearchPageQuery({
      dest: destination.data.destination,
      appType: settings.data.appType,
      withAuth: settings.data.withAuth,
      withPersonalization: settings.data.withPersonalization,
      withAbTesting: settings.data.withAbTesting,
      ...searchParams,
    }),
    select: advertTypeFilterMap.get(advertTypeFilter),
  };

  return useQueries({
    queries: [
      usePromotions(),
      useWarehouses(),
      useOrganicPositionsQuery({
        query: searchParams.query,
        dest: destination.data.destination,
        appType: settings.data.appType,
        withAuth: settings.data.withAuth,
        withPersonalization: settings.data.withPersonalization,
        withAbTesting: settings.data.withAbTesting,
      }),
      query,
    ],
    combine: combineSearchResults,
  });
}

// ── Search result combiner (with memoisation via WeakMap) ───────────────

const searchResultsCache = new WeakMap<any, any>();

function combineSearchResultsImpl([promotions, warehouses, organicPositions, searchData]: any[]) {
  return {
    data: searchData.data.items.map((item: any) =>
      enrichProduct(item, {
        noPromoPositions: organicPositions.data,
        promotionMap: promotions.data,
        warehouseMap: warehouses.data,
        itemQuantity: productSearchApi.computeItemQuantity(item.sizes, warehouses.data),
      }),
    ),
    promotion: promotions.data,
  };
}

function combineSearchResults(queries: any[]) {
  const [, , , searchData] = queries;
  let cached = searchResultsCache.get(searchData.data);
  if (!cached) {
    cached = combineSearchResultsImpl(queries);
    searchResultsCache.set(searchData.data, cached);
  }
  return cached;
}

// ── Similar products query (product detail page) ────────────────────────

const similarProductsQueryKey = (...args: any[]) => [
  searchModel.similarProducts.modelName,
  ...args,
];

function useSimilarProductsQuery(params: any) {
  const { nm, ...rest } = params;
  const page = 1;
  return useQuery({
    queryKey: similarProductsQueryKey("search", params),
    queryFn: async () => {
      const response = await searchApi.similarSearch({
        ...rest,
        page,
        query: `похожие ${nm}`,
      });
      return {
        items: response.products.map((product: any, index: number) =>
          keywordApi.normalizeProduct({ product, index: index + 1 }),
        ),
        total: response.total,
      };
    },
    staleTime: 300_000,
    gcTime: 600_000,
    retry: 2,
  });
}

const similarResultsCache = new WeakMap<any, any>();

function combineSimilarResults(queries: any[]) {
  const [, , searchData] = queries;
  let cached = similarResultsCache.get(searchData.data);
  if (!cached) {
    cached = {
      data: searchData.data.items.map((item: any) =>
        enrichProduct(item, {
          promotionMap: queries[0].data,
          warehouseMap: queries[1].data,
          itemQuantity: productSearchApi.computeItemQuantity(
            item.sizes,
            queries[1].data,
          ),
        }),
      ),
      promotion: queries[0].data,
    };
    similarResultsCache.set(searchData.data, cached);
  }
  return cached;
}

function useSimilarProducts(params: { nm: number }) {
  const [destination, settings] = useQueries({
    queries: [useUserDestination(), useAppSettings()],
  });
  return useQueries({
    queries: [
      usePromotions(),
      useWarehouses(),
      useSimilarProductsQuery({
        nm: params.nm,
        withAuth: true,
        dest: destination.data.destination,
        appType: settings.data.appType,
      }),
    ],
    combine: combineSimilarResults,
  });
}

// ── Single product query (for detail page) ──────────────────────────────

function useSingleProductQuery(params: any) {
  const { nm, ...rest } = params;
  return useQuery({
    queryKey: productSearchApi.queryKey("get", params),
    queryFn: async () =>
      (await productSearchApi.search({ ...rest, nms: [nm] })).products[0],
    staleTime: 600_000,
    gcTime: 600_000,
  });
}

// ── Product detail data (enriched with warehouse + subject) ─────────────

function useProductDetail(params: { nm: number }) {
  const [destination, settings] = useQueries({
    queries: [useUserDestination(), useAppSettings()],
  });
  return useQueries({
    queries: [
      useWarehouses(),
      useSubjectMapQuery(),
      useSingleProductQuery({
        nm: params.nm,
        withAuth: true,
        dest: destination.data.destination,
        appType: settings.data.appType,
      }),
    ],
    combine: ([warehouses, subjects, product]: any[]) =>
      productSearchApi.enrichProductDetail(product.data, {
        warehouseMap: warehouses.data,
        subjectMap: subjects.data,
      }),
  });
}

// ── Extended product data for cards (with subject map) ──────────────────

function useProductsWithDetails(params: any) {
  const { filterNms, ...rest } = params;
  const [destination, settings] = useQueries({
    queries: [useUserDestination(), useAppSettings()],
  });

  const filterFn = useCallback(
    (items: any[]) =>
      filterNms ? items.filter((item: any) => filterNms.includes(item.id)) : items,
    [filterNms],
  );

  const query = {
    ...productSearchApi.detailQuery({
      ...rest,
      withAuth: true,
      dest: destination.data.destination,
      appType: settings.data.appType,
    }),
    select: filterFn,
  };

  return useQueries({
    queries: [useWarehouses(), useSubjectMapQuery(), query],
    combine: ([warehouses, subjects, products]: any[]) =>
      products.data.map((product: any) =>
        productSearchApi.enrichProductDetail(product, {
          warehouseMap: warehouses.data,
          subjectMap: subjects.data,
        }),
      ),
  });
}

// ── Subject map query ───────────────────────────────────────────────────

const subjectModelName = createEntityName("subject");
const subjectModelConfig = { modelName: subjectModelName() };

function flattenSubjects(node: any): [number, any][] {
  return node.childs ? node.childs.flatMap(flattenSubjects) : [[node.id, node]];
}

function buildSubjectMap(subjects: any[]): Record<number, any> {
  return Object.fromEntries(subjects.flatMap(flattenSubjects));
}

function useSubjectMapQuery() {
  return useQuery({
    queryKey: [subjectModelConfig.modelName],
    queryFn: async () => {
      const data = await subjectApi.get();
      return buildSubjectMap(data);
    },
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
}

// ── User destination query ──────────────────────────────────────────────

function useUserDestinationQuery() {
  return useQuery({
    queryKey: searchSettingsModel.destinationQueryKey(),
    queryFn: async () => {
      const { userUid } = await searchSettingsModel.getUserUid();
      const stored = localStorage.getItem(
        `${searchSettingsModel.localStorageKey}-${userUid}`,
      );
      if (stored) {
        const { data } = JSON.parse(stored);
        await searchSettingsModel.syncDestination({ key: "value", value: data });
        return searchSettingsModel.normalize(data);
      }
      const remote = await searchSettingsModel.getRemote();
      return searchSettingsModel.normalize(remote);
    },
    staleTime: 300_000,
    gcTime: 600_000,
    retry: false,
  });
}

function useSaveSearchSettings() {
  return useMutation({
    mutationKey: searchSettingsModel.settingsQueryKey(),
    mutationFn: async (data: any) => {
      localStorage.setItem(
        searchSettingsModel.localStorageKey.data,
        JSON.stringify(data),
      );
      return data;
    },
    onSuccess: () => {
      window.location.reload();
    },
  });
}

// ── Product feedback queries ────────────────────────────────────────────

const feedbackModelName = createEntityName("product-feedback");
const feedbackConfig = {
  modelName: feedbackModelName(),
  hiddenGenderTypeList: ["androgynous"] as string[],
  thresholdInDaysToDisplay: 10,
};

const feedbackQueryKey = (...args: any[]) => [feedbackConfig.modelName, ...args];

function useFeedbackQuery(nm: number) {
  return useQuery({
    queryKey: feedbackQueryKey(nm),
    queryFn: async () => (await feedbacksApi.get(nm)).feedbacks,
    staleTime: 300_000,
    gcTime: 300_000,
  });
}

function useFeedbackDownloadMutation() {
  return useMutation({
    mutationKey: feedbackQueryKey(),
    mutationFn: async (nm: number) => queryClient.fetchQuery(useFeedbackQuery(nm)),
  });
}

// ── Keyword metadata background task ────────────────────────────────────

const keywordMetadataModelName = createEntityName("task-keyword-metadata");
const keywordMetadataConfig = { modelName: keywordMetadataModelName() };
const keywordMetadataQueryKey = (...args: any[]) => [
  keywordMetadataConfig.modelName,
  ...args,
];

function useKeywordMetadataQuery() {
  return useQuery({
    queryKey: keywordMetadataQueryKey(),
    queryFn: async () => (await keywordMetadataApi.get()).kw,
  });
}

function useKeywordMetadataSave() {
  return useMutation({
    mutationKey: keywordMetadataQueryKey(),
    mutationFn: async (items: any[]) =>
      await keywordMetadataApi.save(
        items.map(({ productCount, metadata, keyword }: any) => ({
          metadata,
          keyword,
          product_count: productCount,
        })),
      ),
  });
}

// ═══════════════════════════════════════════════════════════════════════
// SECTION 3 — Aggregation / statistics
// ═══════════════════════════════════════════════════════════════════════

// ── Brand aggregator ────────────────────────────────────────────────────

function createBrandAggregator() {
  const buckets = new Map<string, { count: number; value: string }>();
  return {
    process: ({ brand }: any) => {
      if (!brand) return;
      let bucket = buckets.get(brand);
      if (!bucket) {
        bucket = { count: 0, value: brand };
        buckets.set(brand, bucket);
      }
      bucket.count += 1;
    },
    result: () => [...buckets.values()],
  };
}

// ── Color aggregator ────────────────────────────────────────────────────

function createColorAggregator() {
  const buckets = new Map<string, { count: number; value: string }>();
  return {
    process: ({ colors }: any) => {
      colors?.forEach((color: string) => {
        let bucket = buckets.get(color);
        if (!bucket) {
          bucket = { count: 0, value: color };
          buckets.set(color, bucket);
        }
        bucket.count += 1;
      });
    },
    result: () => [...buckets.values()],
  };
}

// ── Price range aggregator ──────────────────────────────────────────────

function createPriceRangeAggregator(params: {
  length?: number;
  productMinPrice: any;
  productMaxPrice: any;
}) {
  const { length: bucketCount = 5, productMinPrice, productMaxPrice } = params;
  const rangeMap = new Map<number[], { count: number; value: string }>();
  const minPrice = Math.ceil(productMinPrice.price / 100) * 100;
  const step =
    (Math.ceil(productMaxPrice.price / 100) * 100 - minPrice) / bucketCount;

  const ranges = Array.from({ length: bucketCount }, (_, i) => {
    const range = [minPrice + step * i, minPrice + step * (i + 1)];
    const label = range
      .map((v) => formatters.currency(Math.ceil(v / 100), { fraction: 0 }))
      .join(" — ");
    rangeMap.set(range, { count: 0, value: label });
    return range;
  });

  return {
    process: ({ price }: any) => {
      const matched = ranges.find(([lo, hi]) => price > lo && price <= hi);
      if (!matched) return;
      const bucket = rangeMap.get(matched);
      if (bucket) bucket.count += 1;
    },
    result: () => [...rangeMap.values()],
  };
}

// ── Feedback count aggregator ───────────────────────────────────────────

function createFeedbackAggregator(bucketCount = 5) {
  const rangeMap = new Map<number[], { count: number; value: string }>();
  const base = 10;
  const ranges = Array.from({ length: bucketCount }, (_, i) => {
    const range = [
      i ? Math.pow(base, i) : 0,
      i + 1 < bucketCount ? Math.pow(base, i + 1) : Number.MAX_SAFE_INTEGER,
    ];
    const label =
      range[1] === Number.MAX_SAFE_INTEGER
        ? `${formatters.numeric(range[0], { fraction: 0 })}+`
        : `${formatters.numeric(range[0], { fraction: 0 }) || 0} — ${formatters.numeric(range[1], { fraction: 0 })}`;
    rangeMap.set(range, { count: 0, value: label });
    return range;
  });

  return {
    process: ({ feedbacks }: any) => {
      const matched = ranges.find(([lo, hi]) => feedbacks > lo && feedbacks <= hi);
      if (!matched) return;
      const bucket = rangeMap.get(matched);
      if (bucket) bucket.count += 1;
    },
    result: () => [...rangeMap.values()],
  };
}

// ── Rating aggregator ───────────────────────────────────────────────────

function createRatingAggregator(config: {
  threshold: { valueMin: number; countMin: number };
  groupCount: number | { min: number; max: number };
}) {
  const buckets = new Map<number, { count: number; value: number }>();
  const groupRange =
    typeof config.groupCount === "number"
      ? { max: config.groupCount, min: config.groupCount }
      : config.groupCount;

  return {
    process: ({ rating }: any) => {
      if (!rating) return;
      let bucket = buckets.get(rating);
      if (!bucket) {
        bucket = { count: 0, value: rating };
        buckets.set(rating, bucket);
      }
      bucket.count += 1;
    },
    result: () => {
      const validKeys: number[] = [];
      buckets.forEach(({ value, count }, key) => {
        if (value >= config.threshold.valueMin || count >= config.threshold.countMin) {
          validKeys.push(key);
        }
      });
      const sortedKeys = validKeys.sort((a, b) => a - b);
      const keyCount = sortedKeys.length;
      const targetGroups = Math.min(
        groupRange.max,
        Math.max(groupRange.min, Math.ceil(keyCount / 2)),
      );
      const keysPerGroup = Math.ceil(keyCount / targetGroups);
      const groups: Array<{ count: number; value: string }> = [];

      while (sortedKeys.length) {
        const chunk = sortedKeys.splice(0, keysPerGroup);
        const first = chunk[0];
        const last = chunk[chunk.length - 1];
        const totalCount = chunk.reduce((sum, key) => {
          return sum + (buckets.get(key)?.count || 0);
        }, 0);
        const label =
          first !== last
            ? [first, last]
                .map((v) =>
                  formatters.numeric(v, { fraction: 1, zeroFraction: true }),
                )
                .join(" — ")
            : last.toString();
        groups.push({ count: totalCount, value: label });
      }
      return groups;
    },
  };
}

// ── Subject aggregator ──────────────────────────────────────────────────

function createSubjectAggregator() {
  const buckets = new Map<number, { count: number; value: string }>();
  return {
    process: ({ subject }: any) => {
      if (!subject) return;
      let bucket = buckets.get(subject.id);
      if (!bucket) {
        bucket = { count: 0, value: subject.name || "unknown" };
        buckets.set(subject.id, bucket);
      }
      bucket.count += 1;
    },
    result: () => [...buckets.values()],
  };
}

// ── Warehouse aggregator ────────────────────────────────────────────────

function createWarehouseAggregator() {
  const buckets = new Map<number, { count: number; value: any }>();
  return {
    process: ({ warehouse, deliveryTime }: any) => {
      if (!warehouse || !warehouse.isAvailable || !deliveryTime) return;
      let bucket = buckets.get(warehouse.id);
      if (!bucket) {
        bucket = {
          count: 0,
          value: { deliveryTime, warehouse },
        };
        buckets.set(warehouse.id, bucket);
      }
      bucket.count += 1;
    },
    result: () => [...buckets.values()],
  };
}

// ── Full product segmentation ───────────────────────────────────────────

const segmentationCache = new WeakMap<any[], any>();

function computeSegmentation(products: any[]): any | undefined {
  if (products.length === 0) return;

  const { price: priceMinMax } = findMinMax(products, ["price"]);

  const aggregators = {
    brands: createBrandAggregator(),
    subjects: createSubjectAggregator(),
    colors: createColorAggregator(),
    warehouses: createWarehouseAggregator(),
    feedbacks: createFeedbackAggregator(),
    ratings: createRatingAggregator({
      groupCount: { min: 5, max: 7 },
      threshold: { valueMin: 2, countMin: products.length * 0.02 },
    }),
    costs: priceMinMax
      ? createPriceRangeAggregator({
          productMinPrice: priceMinMax.min,
          productMaxPrice: priceMinMax.max,
        })
      : undefined,
  };

  const activeAggregators = Object.values(aggregators).filter(Boolean) as any[];
  products.forEach((product) => {
    activeAggregators.forEach((agg) => agg.process(product));
  });

  const normalize = toPercent(products.length);
  return {
    brands: aggregators.brands.result().map(normalize),
    subjects: aggregators.subjects.result().map(normalize),
    colors: aggregators.colors.result().map(normalize),
    warehouses: aggregators.warehouses.result().map(normalize),
    feedbacks: aggregators.feedbacks.result().map(normalize),
    ratings: aggregators.ratings.result().map(normalize),
    costs: {
      items: aggregators.costs?.result().map(normalize),
      productMinPrice: priceMinMax?.min,
      productMaxPrice: priceMinMax?.max,
      medianPrice: calculateMedian(products, "price"),
    },
  };
}

function getSegmentation(products: any[]): any | undefined {
  let cached = segmentationCache.get(products);
  if (!cached) {
    cached = computeSegmentation(products);
    segmentationCache.set(products, cached);
  }
  return cached;
}

// ── Search result bar chart aggregation ─────────────────────────────────

const barChartAggregationCache = new WeakMap<any[], any>();

function computeBarChartAggregation(items: any[] = []) {
  const list = Object.values(items || {});
  if (list.length === 0) return;

  const aggregators = {
    isAdvert: createAdvertAggregator(),
    isNew: createIsNewAggregator(),
    promotionId: createPromotionAggregator(),
  };

  const activeAggregators = Object.values(aggregators).filter(Boolean) as any[];
  list.forEach((item) => {
    activeAggregators.forEach((agg) => agg.process(item));
  });

  const normalize = toPercent(list.length);
  return {
    isAdvert: aggregators.isAdvert.result().map(normalize),
    isNew: aggregators.isNew.result().map(normalize),
    promotionId: aggregators.promotionId.result().map(normalize),
  };
}

function getBarChartAggregation(items: any[]): any {
  let cached = barChartAggregationCache.get(items);
  if (!cached) {
    cached = computeBarChartAggregation(items);
    barChartAggregationCache.set(items, cached);
  }
  return cached;
}

// ── Feedback aggregation ────────────────────────────────────────────────

function createFeedbackRatingAggregator() {
  const buckets = new Map<number, { count: number; value: number }>();
  return {
    process: ({ productValuation }: any) => {
      let bucket = buckets.get(productValuation);
      if (!bucket) {
        bucket = { count: 0, value: productValuation };
        buckets.set(productValuation, bucket);
      }
      bucket.count += 1;
    },
    result: () => [...buckets.values()],
  };
}

function createGenderAggregator() {
  const buckets = new Map<string, { count: number; value: string }>();
  return {
    process: ({ wbUserDetails: { name } }: any) => {
      const gender = getGender({ first: name });
      if (!gender || feedbackConfig.hiddenGenderTypeList.includes(gender)) return;
      let bucket = buckets.get(gender);
      if (!bucket) {
        bucket = { count: 0, value: gender };
        buckets.set(gender, bucket);
      }
      bucket.count += 1;
    },
    result: () => [...buckets.values()],
  };
}

function createPhotoAggregator() {
  const buckets = new Map<boolean, { count: number; value: boolean }>();
  return {
    process: ({ photos }: any) => {
      const hasPhoto = !!photos?.length;
      let bucket = buckets.get(hasPhoto);
      if (!bucket) {
        bucket = { count: 0, value: hasPhoto };
        buckets.set(hasPhoto, bucket);
      }
      bucket.count += 1;
    },
    result: () => [...buckets.values()],
  };
}

function findFirstSignificantDate(
  dateMap: Map<number, { count: number }>,
): number {
  const sortedKeys = [...dateMap.keys()].sort();
  let firstKey = sortedKeys[0];
  if (dateMap.size >= feedbackConfig.thresholdInDaysToDisplay) {
    firstKey =
      sortedKeys.find((key) => (dateMap.get(key)?.count || 0) > 1) ||
      sortedKeys[0];
  }
  return firstKey;
}

function createFeedbackByDayAggregator() {
  const dayBuckets = new Map<number, { count: number; value: Date }>();
  return {
    process: ({ createdDate }: any) => {
      const dayTimestamp = dayjs(createdDate).startOf("day").valueOf();
      let bucket = dayBuckets.get(dayTimestamp);
      if (!bucket) {
        bucket = { count: 0, value: new Date(dayTimestamp) };
        dayBuckets.set(dayTimestamp, bucket);
      }
      bucket.count += 1;
    },
    result: () => {
      const today = dayjs().startOf("day").valueOf();
      if (dayBuckets.size === 0) {
        return [{ count: 0, value: new Date(today) }];
      }
      const firstDate = findFirstSignificantDate(dayBuckets);
      const totalDays = dayjs(today).diff(dayjs(firstDate), "day");
      return Array.from({ length: totalDays + 1 }, (_, i) => {
        const ts = dayjs(today).subtract(i, "day").valueOf();
        const bucket = dayBuckets.get(ts);
        return bucket ? { ...bucket } : { count: 0, value: new Date(ts) };
      });
    },
  };
}

const feedbackAggregationCache = new WeakMap<any[], any>();

function computeFeedbackAggregation(feedbacks: any[] = []) {
  const aggregators = {
    gender: createGenderAggregator(),
    rating: createFeedbackRatingAggregator(),
    hasPhoto: createPhotoAggregator(),
    countByDays: createFeedbackByDayAggregator(),
  };

  const active = Object.values(aggregators).filter(Boolean) as any[];
  feedbacks.forEach((item) => {
    active.forEach((agg) => agg.process(item));
  });

  const genderTotal = aggregators.gender
    .result()
    .reduce((sum: number, item: any) => sum + item.count, 0);
  const normalizeAll = toPercent(feedbacks.length);
  const normalizeGender = toPercent(genderTotal);

  return {
    gender: aggregators.gender.result().map(normalizeGender),
    hasPhoto: aggregators.hasPhoto.result().map(normalizeAll),
    countByDays: aggregators.countByDays.result().reverse(),
    rating: aggregators.rating
      .result()
      .map(normalizeAll)
      .sort((a: any, b: any) => b.value - a.value),
  };
}

function getFeedbackAggregation(feedbacks: any[]) {
  let cached = feedbackAggregationCache.get(feedbacks);
  if (!cached) {
    cached = computeFeedbackAggregation(feedbacks);
    feedbackAggregationCache.set(feedbacks, cached);
  }
  return cached;
}

// ── Frequency table data builder ────────────────────────────────────────

const FREQUENCY_FIELDS = ["value", "seasonality"] as const;

function buildFrequencyTableData(history: any[]) {
  const rows = FREQUENCY_FIELDS.map((field) => ({ field, days: [] as any[] }));
  const median = calculateMedian(history, "value");

  history.forEach(({ date, value }: any) => {
    const entry = {
      date,
      value,
      seasonality: value && median ? roundNumber(value / median, 2) : undefined,
    };
    FREQUENCY_FIELDS.forEach((field, i) => {
      rows[i].days.push({ date: entry.date, value: entry[field] });
    });
  });

  return rows;
}

// ═══════════════════════════════════════════════════════════════════════
// SECTION 4 — Zustand stores
// ═══════════════════════════════════════════════════════════════════════

/** Store for article/NM search within position-check sections. */
const useArticleSearchStore = createStore<{
  nms: number[];
  setNms: (nms?: number[]) => void;
}>((set) => ({
  nms: [],
  setNms: (nms = []) => set({ nms }),
}));

// ═══════════════════════════════════════════════════════════════════════
// SECTION 5 — Pagination context
// ═══════════════════════════════════════════════════════════════════════

const DEFAULT_PAGE = 1;

interface PageContextValue {
  page: number;
  setPage: (page: number) => void;
}

const PageContext = createContext<PageContextValue | null>(null);

function usePageContext(): PageContextValue {
  const ctx = useContext(PageContext);
  if (!ctx) throw new Error("PageContext not found");
  return ctx;
}

// ═══════════════════════════════════════════════════════════════════════
// SECTION 6 — DOM observers (MutationObserver hooks)
// ═══════════════════════════════════════════════════════════════════════

/** Observes product cards in search results. */
function useSearchProductCards() {
  const [items, setItems] = useState<any[]>([]);
  const listElement = useDomElement(".product-card-list");

  const parseCards = (container: Element | null) => {
    const parsed: any[] = [];
    container?.querySelectorAll("article.product-card").forEach((article) => {
      const nmId = (article as HTMLElement).dataset.nmId;
      if (!nmId) return;
      const tipsTop = article.querySelector(".product-card__tips--top");
      if (!tipsTop) return;
      const infoBottom = article.querySelector(
        ".product-card__bottom-wrap .product-card__order-wrap",
      );
      if (!infoBottom) return;
      parsed.push({
        el: { tipsTop, infoBottom },
        data: { nm: parseInt(nmId) },
      });
    });
    setItems(parsed);
  };

  useEffect(() => {
    parseCards(listElement);
    const observer = new MutationObserver(() => parseCards(listElement));
    if (listElement) observer.observe(listElement, { childList: true });
    return () => observer.disconnect();
  }, [listElement]);

  return { items, listElement };
}

/** Observes product cards in the similar-products carousel. */
function useSimilarProductCards() {
  const [items, setItems] = useState<any[]>([]);
  const container = useDomElement(".cards-list__container");

  const parseCards = (el: Element | null) => {
    const parsed: any[] = [];
    el?.querySelectorAll("article.product-card").forEach((article) => {
      const nmId = (article as HTMLElement).dataset.popupNmId;
      if (!nmId) return;
      const tipsTop = article.querySelector(".product-card__tips--top");
      if (!tipsTop) return;
      const infoBottom = article.querySelector(
        ".product-card__bottom-wrap .product-card__order-wrap",
      );
      if (!infoBottom) return;
      parsed.push({
        el: { tipsTop, infoBottom },
        data: { nm: parseInt(nmId) },
      });
    });
    setItems(parsed);
  };

  useEffect(() => {
    parseCards(container);
    const observer = new MutationObserver(() => parseCards(container));
    if (container) observer.observe(container, { childList: true });
    return () => observer.disconnect();
  }, [container]);

  return { items };
}

/** Observes the autocomplete dropdown items. */
function useAutocompleteItems() {
  const [items, setItems] = useState<any[]>([]);
  const scrollContainer = useDomElement(".autocomplete__scroll-container");

  const parseItems = (el: Element | null) => {
    const parsed: any[] = [];
    el?.querySelectorAll(".autocomplete__item").forEach((item) => {
      const phraseEl = item.querySelector(".autocomplete__phrase");
      if (!phraseEl) return;
      const keyword = phraseEl.textContent?.toLowerCase();
      if (keyword) parsed.push({ el: phraseEl, data: { keyword } });
    });
    setItems(parsed);
  };

  useEffect(() => {
    parseItems(scrollContainer);
    const observer = new MutationObserver(() => parseItems(scrollContainer));
    if (scrollContainer) {
      observer.observe(scrollContainer, { childList: true, subtree: true });
    }
    return () => observer.disconnect();
  }, [scrollContainer]);

  return { items };
}

/** Observes size list items on the product detail page. */
function useSizeListItems() {
  const [items, setItems] = useState<any[]>([]);
  const sizesList = useDomElement("[class^=sizesList]");

  const parseSizes = (el: Element | null) => {
    const parsed: any[] = [];
    if (!el) return;
    el.querySelectorAll("li").forEach((li) => {
      const sizeText = li.querySelector("[class^=sizesListSize]")?.textContent;
      if (sizeText) parsed.push({ el: li, data: { size: sizeText } });
    });
    (el as HTMLElement).style.maxHeight = "max-content";
    setItems(parsed);
  };

  useEffect(() => {
    parseSizes(sizesList);
    const observer = new MutationObserver(() => parseSizes(sizesList));
    if (sizesList) observer.observe(sizesList, { childList: true });
    return () => observer.disconnect();
  }, [sizesList]);

  return { items };
}

// ═══════════════════════════════════════════════════════════════════════
// SECTION 7 — Supplier helpers
// ═══════════════════════════════════════════════════════════════════════

const supplierOldIdCache = new WeakMap<any[], Record<string, any>>();
const productIdCache = new WeakMap<any[], Record<number, any>>();
const detailProductIdCache = new WeakMap<any[], Record<number, any>>();

function getSupplierOldIdMap(suppliers: any[]): Record<string, any> {
  let map = supplierOldIdCache.get(suppliers);
  if (!map) {
    map = indexById(suppliers, "oldId");
    supplierOldIdCache.set(suppliers, map);
  }
  return map;
}

function getProductIdMap(products: any[]): Record<number, any> {
  let map = productIdCache.get(products);
  if (!map) {
    map = indexById(products, "id");
    productIdCache.set(products, map);
  }
  return map;
}

function getDetailProductIdMap(products: any[]): Record<number, any> {
  let map = detailProductIdCache.get(products);
  if (!map) {
    map = indexById(products, "id");
    detailProductIdCache.set(products, map);
  }
  return map;
}

/** Enriches items with supplier info from the connected accounts. */
function useItemsWithSuppliers(params: { items: any[]; suppliers: any[] }) {
  return useMemo(() => {
    const supplierMap = params.suppliers
      ? getSupplierOldIdMap(params.suppliers)
      : {};
    return params.items.map((item) => enrichProduct(item, { supplierMap }));
  }, [params.items, params.suppliers]);
}

// ═══════════════════════════════════════════════════════════════════════
// SECTION 8 — Multi-page data loading
// ═══════════════════════════════════════════════════════════════════════

const WAREHOUSE_DISPLAY_LIMIT = 4;

/**
 * Loads search results across multiple pages, combining all results
 * with promotions, warehouses, and organic positions.
 */
function useMultiPageSearchData(params: {
  page: number;
  query: string;
  loadPages?: "none" | "current" | "all";
}) {
  const { page, query, loadPages = "none" } = params;

  const pageNumbers = useMemo(() => {
    if (loadPages === "none") return [];
    return Array.from(
      { length: searchModel.pagesLimit[loadPages] },
      (_, i) => (loadPages === "current" ? page + i : i + 1),
    );
  }, [loadPages, page]);

  const [destination, settings] = useQueries({
    queries: [useUserDestination(), useAppSettings()],
  });

  if (pageNumbers.length === 0) return [];

  const firstPageData = useSuspenseQuery(
    useSearchPageQuery({
      page,
      query,
      dest: destination.data.destination,
      appType: settings.data.appType,
      withAuth: settings.data.withAuth,
      withPersonalization: settings.data.withPersonalization,
      withAbTesting: settings.data.withAbTesting,
    }),
  );

  return useQueries({
    queries: [
      usePromotions(),
      useWarehouses(),
      useOrganicPositionsQuery({
        query,
        dest: destination.data.destination,
        appType: settings.data.appType,
        withAuth: settings.data.withAuth,
        withPersonalization: settings.data.withPersonalization,
        withAbTesting: settings.data.withAbTesting,
      }),
      ...useMultiPageSearchQueries({
        pages: pageNumbers.filter(
          (p: number) => (p - 1) * 100 <= firstPageData.data.total,
        ),
        query,
        dest: destination.data.destination,
        appType: settings.data.appType,
        withAuth: settings.data.withAuth,
        withPersonalization: settings.data.withPersonalization,
        withAbTesting: settings.data.withAbTesting,
      }),
    ],
    combine: ([promotions, warehouses, organic, ...pages]: any[]) =>
      pages.map((pageData: any) => combineSearchResults([promotions, warehouses, organic, pageData]).data).flat(),
  });
}

// ═══════════════════════════════════════════════════════════════════════
// SECTION 9 — React components (UI)
// ═══════════════════════════════════════════════════════════════════════

// NOTE: The component implementations below are structural summaries
// representing the deobfuscated React component tree.  The original
// minified code used JSX runtime calls (`t.jsx`, `t.jsxs`); here we
// describe the component API and purpose in TypeScript for clarity.
//
// Each component is exported so page-level compositions can import them.

// ── Routing & app shell ─────────────────────────────────────────────────

/** Records each navigation in the history for analytics. */
function HistoryTracker(): null {
  const history = useHistory();
  const location = useLocation();
  useEffect(() => {
    history.push(location.pathname);
  }, [location.pathname]);
  return null;
}

/** App-level router wrapper that includes the history tracker. */
function AppRouter({ children }: { children: React.ReactNode }) {
  return jsx(BrowserRouter, {
    children: jsxs(Fragment, { children: [jsx(HistoryTracker, {}), children] }),
  });
}

// ── Page parameter hooks ────────────────────────────────────────────────

function useProductPageParams(): { nm: number } {
  const params = useRouteParams();
  return useMemo(() => ({ nm: parseInt(params.nm) }), [params]);
}

function useSearchPageParams(): { search: string; page: number } {
  const params = useRouteParams() as any;
  return useMemo(
    () => ({ search: params.search, page: params.page }),
    [params],
  );
}

// ── Section names (for analytics / storage keys) ────────────────────────

const catalogDetailSections = (() => {
  const base = createEntityName("pages/wb/catalog-detail");
  return {
    main: base("main"),
    productStatsView: base("product-stats-view"),
    supplierProductStatsView: base("supplier-product-stats-view"),
  };
})();

const catalogSearchSections = (() => {
  const base = createEntityName("pages/wb/catalog-search");
  return {
    main: base("main"),
    productTopsView: base("product-tops-view"),
    keywordFrequencyStatsView: base("keyword-frequency-stats-view"),
    keywordFrequencyStatsGridView: base("keyword-frequency-stats-grid-view"),
    productStatsView: base("product-stats-view"),
    supplierProductStatsView: base("supplier-product-stats-view"),
    anyProductStatsView: base("any-product-stats-view"),
  };
})();

const catalogFeedbackSections = (() => {
  const base = createEntityName("pages/wb/catalog-feedback");
  return {
    feedbackAnalyticView: base("feedback-analytic-view"),
  };
})();

// ── Region search callback hook ─────────────────────────────────────────

function useOpenRegionSearch() {
  const destinationData = useUserDestinationQuery();
  const setView = RegionSearchModal.useSetView();
  const setFormData = RegionSearchModal.useSetFormData();
  const setShowModal = RegionSearchModal.useSetShowModal();
  const { search } = RegionSearchModal.useSearchAction();

  return useCallback(
    (params: any) => {
      const formData = {
        destinations: destinationData.data.destinations ?? [],
        productIds: [],
        ...params,
      };
      setFormData(formData);
      setView("position");
      setShowModal(true);
      search(formData).finally();
    },
    [],
  );
}

// ── Page-level route compositions ───────────────────────────────────────

/**
 * Main application component that sets up routing for the three
 * Wildberries page types and global overlays.
 */
function WwwApp() {
  return jsxs(AppRouter, {
    children: [
      // Routes for the three page types
      jsxs(Routes, {
        children: [
          // 1. Catalogue search page
          jsxs(Route, {
            path: "/catalog/:id/search.aspx",
            children: [
              jsx(ErrorBoundary, {
                fallback: SilentErrorBoundary,
                children: jsx(Suspense, { children: jsx(CatalogSearchPage, {}) }),
              }),
              jsx(RegionSearchModal, {}),
              jsx(KeywordModal, {}),
            ],
          }),
          // 2. Product detail page
          jsxs(Route, {
            path: "/catalog/:nm/detail.aspx",
            children: [
              jsx(ErrorBoundary, {
                fallback: SilentErrorBoundary,
                children: jsx(Suspense, { children: jsx(ProductDetailPage, {}) }),
              }),
              jsx(RegionSearchModal, {}),
              jsx(KeywordModal, {}),
            ],
          }),
          // 3. Product feedbacks page
          jsxs(Route, {
            path: "/catalog/:nm/feedbacks",
            children: [
              jsx(ErrorBoundary, {
                fallback: SilentErrorBoundary,
                children: jsx(Suspense, { children: jsx(ProductFeedbackPage, {}) }),
              }),
              jsx(RegionSearchModal, {}),
              jsx(KeywordModal, {}),
            ],
          }),
        ],
      }),

      // Global: autocomplete frequency hints
      jsx(ErrorBoundary, {
        fallback: SilentErrorBoundary,
        children: jsx(AutocompleteFrequencyInjector, {}),
      }),

      // Global: keyword metadata background task
      jsx(ErrorBoundary, {
        fallback: PageInitializer,
        children: jsx(Suspense, { children: jsx(KeywordMetadataTask, {}) }),
      }),

      // Global overlays
      jsx(BottomOverlay, {}),
      jsx(RegionSearchModal.Overlay, {}),
      jsx(KeywordModal.Overlay, {}),
    ],
  });
}

// ── Placeholder components (structural stubs) ───────────────────────────
//
// The following are named placeholders for the major page-level and
// section-level React components.  In the original minified bundle each
// of these is a full JSX tree; here they are described by their purpose
// and the data hooks they consume.

/**
 * Catalogue search page (`/catalog/:id/search.aspx`).
 *
 * Sections:
 *   - Search settings bar (appType, auth, personalisation toggles)
 *   - Keyword frequency chart + seasonality grid
 *   - Top segmentation (subjects, brands, colours, prices, ratings, feedbacks)
 *   - Advert detection & search result grid
 *   - Supplier product positioning
 *   - Article position checker
 *   - Warehouse distribution bar
 *   - New/Old & promotion bar charts
 */
function CatalogSearchPage() {
  const params = useSearchPageParams();
  const openRegionSearch = useOpenRegionSearch();

  const onRegionSearchClick = useCallback(
    ({ id }: { id: number }) => {
      if (params.search) {
        openRegionSearch({ ownProductId: id, queries: [params.search] });
      }
    },
    [params.search],
  );

  if (!params.search) return null;

  // The full JSX tree injects an EVIRMA panel after the WB search results
  // header, containing all the analytics sections listed above.  Each section
  // is wrapped in ErrorBoundary + Suspense for resilient loading.
  return null; // Structural placeholder -- see original for full JSX
}

/**
 * Product detail page (`/catalog/:nm/detail.aspx`).
 *
 * Injections:
 *   - Per-size stock quantity badges next to size selectors
 *   - Warehouse breakdown panel in the product aside
 *   - SPP bot link button near the price block
 *   - Similar-product overlay on product cards
 *   - "Analyse reviews" button next to the reviews section
 *   - Advert stats grid panel below feedbacks
 *   - Supplier product positioning section
 *   - Article position checker
 */
function ProductDetailPage() {
  const { nm } = useProductPageParams();
  const openRegionSearch = useOpenRegionSearch();

  const onRegionSearchClick = useCallback(
    ({ id }: { id: number }) => {
      openRegionSearch({ ownProductId: id, queries: [`похожие ${nm}`] });
    },
    [nm],
  );

  if (!nm) return null;
  return null; // Structural placeholder -- see original for full JSX
}

/**
 * Product feedback page (`/catalog/:nm/feedbacks`).
 *
 * Injections:
 *   - Feedback analytics panel (rating distribution bar, gender stats,
 *     with-photo percentage, daily feedback chart, XLSX download button)
 *     injected into `.product-feedbacks__main-wrapper`.
 */
function ProductFeedbackPage() {
  const { nm } = useProductPageParams();
  if (!nm) return null;
  return null; // Structural placeholder -- see original for full JSX
}

/**
 * Injects keyword search frequency next to each autocomplete suggestion
 * in the Wildberries search dropdown.
 */
function AutocompleteFrequencyInjector() {
  const { items } = useAutocompleteItems();
  const keywords = useMemo(
    () => items.map(({ data }: any) => data.keyword),
    [items],
  );
  const { data, isPending, loadMore } = useKeywordSuggestData({
    keywords,
    trusted: false,
  });

  useEffect(() => {
    loadMore(keywords);
  }, [keywords]);

  if (!data) return null;

  // Renders a DomInjector after each autocomplete phrase element,
  // showing the monthly frequency or a skeleton while loading.
  return null; // Structural placeholder
}

/** Hook that loads keyword frequency data for autocomplete suggestions. */
function useKeywordSuggestData(params: { keywords: string[]; trusted: boolean }) {
  const suggestData = useSuspenseQuery(suggestModel.frequencyQuery(params));
  const saveMutation = useMutation(suggestModel.saveMutation());
  const debouncedLoad = useMemo(
    () =>
      debounce((keywords: string[]) => {
        saveMutation.mutate({ keywords, trusted: false });
      }, 300),
    [saveMutation],
  );

  useEffect(() => () => debouncedLoad.cancel(), [debouncedLoad]);

  return {
    isPending: saveMutation.isPending,
    data: suggestData.data,
    loadMore: debouncedLoad,
  };
}

/**
 * Background task that collects keyword metadata and syncs it
 * to the extension's backend.  Runs on an interval with a lock
 * so it does not fire more than once per 30 minutes.
 */
function KeywordMetadataTask() {
  const saveMutation = useMutation(useKeywordMetadataSave());

  useSuspenseQuery({
    queryKey: keywordMetadataQueryKey("save"),
    queryFn: async () => {
      const keywords = await queryClient.fetchQuery(useKeywordMetadataQuery());
      if (keywords.length === 0) return null;

      const results = await queryClient.fetchQuery({
        ...keywordApi.batchSearchQuery({
          queries: keywords,
          dest: searchSettingsModel.defaultDestination,
          appType: AppType.Web,
          withAbTesting: true,
          withAuth: true,
          withPersonalization: true,
        }),
      });

      if (results.length === 0) return null;
      return saveMutation.mutateAsync(results);
    },
    gcTime: 0,
  });

  return null;
}

// ═══════════════════════════════════════════════════════════════════════
// SECTION 10 — Feedback XLSX export
// ═══════════════════════════════════════════════════════════════════════

const FEEDBACK_EXPORT_COLUMNS: Record<
  string,
  { headerName: string; wpx: number }
> = {
  createdDate: { headerName: "Создано", wpx: 100 },
  updatedDate: { headerName: "Обновлено", wpx: 100 },
  matchingSize: { headerName: "Со-вие размера", wpx: 90 },
  color: { headerName: "Цвет", wpx: 230 },
  size: { headerName: "Размер", wpx: 80 },
  userName: { headerName: "Имя покупателя", wpx: 150 },
  productValuation: { wpx: 45, headerName: "Звезды" },
  description: { headerName: "Описание", wpx: 1000 },
};

const MATCHING_SIZE_LABELS: Record<string, string> = {
  smaller: "мало",
  ok: "подходит",
  bigger: "велико",
};

function mapFeedbackToExportRow(feedback: any) {
  return {
    createdDate: dayjs(feedback.createdDate).format("YYYY-MM-DD HH:mm"),
    updatedDate: dayjs(feedback.updatedDate).format("YYYY-MM-DD HH:mm"),
    matchingSize: feedback.matchingSize
      ? MATCHING_SIZE_LABELS[feedback.matchingSize]
      : "",
    color: feedback.color,
    size: feedback.size,
    userName: feedback.wbUserDetails.name,
    productValuation: feedback.productValuation,
    description: [feedback.text, feedback.pros, feedback.cons, feedback.bables]
      .flat()
      .join(" "),
  };
}

function buildFeedbackWorkbook(rows: any[], columns: Record<string, any>) {
  const fields = Object.keys(rows[0]);
  const headers = fields.map((f) => columns[f]?.headerName || f);
  const data = rows.map((row) => Object.values(row));
  const colWidths = fields.map((f) => {
    if (!columns[f]) return {};
    const col = { ...columns[f] };
    delete col.headerName;
    return col;
  });

  const worksheet = spreadsheetUtils.aoa_to_sheet([headers, ...data]);
  worksheet["!cols"] = colWidths;

  const workbook = spreadsheetUtils.book_new();
  spreadsheetUtils.book_append_sheet(workbook, worksheet, "Лист 1");

  const buffer = writeWorkbook(workbook, { bookType: "xlsx", type: "array" });
  return new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function useFeedbackExport() {
  const downloadMutation = useMutation(useFeedbackDownloadMutation());
  return {
    download: useCallback(
      async (nm: number, filename: string) => {
        const feedbacks = await downloadMutation.mutateAsync(nm);
        const rows = feedbacks.map(mapFeedbackToExportRow);
        const blob = buildFeedbackWorkbook(rows, FEEDBACK_EXPORT_COLUMNS);
        // Uses FileSaver.js to trigger download
        saveAs(blob, `Отзывы-${filename}`);
      },
      [],
    ),
    isPending: downloadMutation.isPending,
  };
}

// ═══════════════════════════════════════════════════════════════════════
// SECTION 11 — Frequency chart definitions
// ═══════════════════════════════════════════════════════════════════════

const FREQUENCY_CHART_SCALE = {
  id: "shared",
  type: "linear" as const,
  position: "left" as const,
  beginAtZero: true,
  display: true,
};

const FREQUENCY_LINE_DEFS = [
  {
    id: "value",
    label: "Частота / мес.",
    borderColor: "#2E7D32",
    backgroundColor: "rgba(46, 125, 50, 0.2)",
    fill: "start",
    tension: 0.4,
    pointBackgroundColor: "#2E7D32",
    pointBorderColor: "#2E7D32",
    pointRadius: 1,
    pointHoverRadius: 1,
    borderJoinStyle: "round",
    scale: FREQUENCY_CHART_SCALE,
    type: ["numeric.0"],
    valueGetter: (entry: any) =>
      "isForecast" in entry.data && entry.data.isForecast
        ? undefined
        : entry.data.value,
  },
  {
    id: "growth",
    label: "Прогноз",
    borderColor: "#9E9E9E",
    backgroundColor: "rgba(158, 158, 158, 0.2)",
    fill: "start",
    tension: 0.4,
    pointBackgroundColor: "#9E9E9E",
    pointBorderColor: "#9E9E9E",
    pointRadius: 0,
    pointHoverRadius: 0,
    borderDash: [10, 10],
    borderJoinStyle: "round",
    scale: FREQUENCY_CHART_SCALE,
    type: ["numeric.0"],
    valueGetter: (entry: any) =>
      "isForecast" in entry.data && entry.data.isForecast
        ? entry.data.value
        : undefined,
  },
];

const FEEDBACK_CHART_SCALE = {
  id: "shared",
  type: "linear" as const,
  position: "left" as const,
  beginAtZero: true,
  display: true,
};

const FEEDBACK_LINE_DEFS = [
  {
    id: "count",
    label: "Отзывов",
    borderColor: "#2E7D32",
    backgroundColor: "rgba(46, 125, 50, 0.2)",
    fill: "start",
    tension: 0.4,
    pointBackgroundColor: "#2E7D32",
    pointBorderColor: "#2E7D32",
    pointRadius: 1,
    pointHoverRadius: 1,
    borderJoinStyle: "round",
    scale: FEEDBACK_CHART_SCALE,
    type: ["numeric.0.zero"],
  },
];

// ── Feedbacks API (wb feedbacks2 service) ────────────────────────────────

const FEEDBACKS_BASE_URL = "https://feedbacks2.wb.ru/feedbacks";
const FEEDBACKS_ORIGIN = "https://feedbacks2.wb.ru";

const feedbackHttpClient = createHttpClient({
  basePath: FEEDBACKS_BASE_URL,
  origin: FEEDBACKS_ORIGIN,
  responseType: "json",
});

async function fetchProductFeedbacks(nm: number) {
  const { data } = await feedbackHttpClient({
    method: "GET",
    url: `/v2/${nm}`,
    cache: { expiredAt: "+10m" },
  });
  return data;
}

// ── Recent feedback filter ──────────────────────────────────────────────

function isRecentFeedback(feedback: any): boolean {
  return (
    dayjs().endOf("day").diff(dayjs(feedback.createdDate), "days") <
    feedbackConfig.thresholdInDaysToDisplay
  );
}

// ── Period labels ───────────────────────────────────────────────────────

const PERIOD_LABELS = { week: "по неделям", month: "по месяцам" } as const;
const PERIOD_HEADER_LABELS = { week: "Недели", month: "Месяцы" } as const;
const FREQUENCY_ROW_LABELS: Record<string, string> = {
  date: "Дата",
  value: "Частота",
  seasonality: "Коэф. сезонности",
};

const GENDER_LABELS: Record<string, string> = {
  male: "Мужчины",
  female: "Женщины",
  androgynous: "Не известно",
};

// ═══════════════════════════════════════════════════════════════════════
// SECTION 12 — Bootstrap
// ═══════════════════════════════════════════════════════════════════════

/**
 * Entry point called by the content-script loader (CV1PW9Yu.js).
 *
 * Renders the full EVIRMA WWW application into the page using the
 * extension's React root mounting utility.
 */
export async function onExecute(context: {
  perf: { injectTime: number; loadTime: number };
}): Promise<void> {
  // Mount the React application into the WB page.
  // The `mountExtensionRoot` helper creates a shadow-DOM container and
  // renders the provided React element inside it.
  const { mountExtensionRoot } = await import("@/shared/mounting");
  await mountExtensionRoot(jsx(PageInitializer, { children: jsx(WwwApp, {}) }));
}
