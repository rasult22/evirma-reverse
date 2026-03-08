/**
 * Content script entry point for seller.wildberries.ru (isolated world).
 *
 * Original files:
 *   - assets/BGL1N0dX.js  (bootstrap loader)
 *   - js/Bv0ekRbT.js      (main seller content script application)
 *
 * This script runs in the extension's isolated world and bootstraps the full
 * seller UI overlay. It injects React-based analytics widgets into various
 * pages on seller.wildberries.ru:
 *   - Sales funnel stats on the analytics pages
 *   - Customer profile / entry point analytics
 *   - Promotional banners and CTA injections across seller pages
 *   - Background data collection tasks (discounts, API tokens, funnel data, etc.)
 *
 * The corresponding MAIN world script (main-world.ts) installs fetch and
 * localStorage interceptors so this script can observe network traffic and
 * storage changes made by the host page.
 */

import React from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";

// ---------------------------------------------------------------------------
// Shared modules (from the extension's shared layer)
// ---------------------------------------------------------------------------

import { bridgeEmitter, LocalStorageInterceptEvents } from "@/shared/bridge/event-emitter";
import type { InterceptedSetItemPayload } from "@/shared/bridge/event-emitter";

// ---------------------------------------------------------------------------
// Placeholder imports — these point to large shared chunks that are not yet
// deobfuscated.  The aliases below describe the *role* of each import so that
// future deobfuscation passes can wire them up properly.
//
// D59klTH8.js  → core runtime (dayjs, React, Redux, saga helpers, routing)
// DB-IGGvy.js  → shared UI components & feature modules
// Dqb6DnzI.js  → app-level bootstrap, error/loading state, route wrapper
// C3-_7kNr.js  → UI primitives (FlexBox, Icons, Button, Alert, Analytics)
// CNgRYsll.js  → side-effect only (unknown)
// vmEs6V5t.js  → side-effect only (unknown)
// CiERx-fr.js  → feature key factory
// Csvu4hbP.js  → react-query wrappers (useQuery, useMutation, etc.)
// BXmYQqcg.js  → lodash utilities (chunk, flatten, uniq, orderBy, etc.)
// BKLOnF_E.js  → route config / URL builder
// DAAINnEI.js  → side-effect only (unknown)
// CWM6bwqD.js  → side-effect only (unknown)
// Pu9cs6CM.js  → side-effect only (unknown)
// 2uAT3mg1.js  → side-effect only (unknown)
// C8LPD7Z6.js  → side-effect only (unknown)
// RwTJjIe1.js  → fetch interceptor (MAIN world, loaded as side-effect here)
// YTdlbIqx.js  → response body reader
// DU3GqCtv.js  → event emitter + localStorage interceptor
// ---------------------------------------------------------------------------

// These would be real imports in the built extension. Shown here as typed
// placeholders so the structure is clear.

// From D59klTH8.js (core runtime):
import type { Dayjs } from "dayjs";
// dayjs, jsx, createSlice, createSelector, call, all, race, take, put,
// fork, select, takeEvery, Route, Switch, useEffect/React, etc.

// From DB-IGGvy.js (shared UI / feature modules):
// queryKeyFactory, apiClient, httpAdapters, interceptorFactory,
// selectors, TaskScheduler, featureKey, FlexBox, etc.

// From Dqb6DnzI.js (app bootstrap):
// combineQueryResults, appModule, ErrorDisplay, LoadingWrapper, etc.

// From C3-_7kNr.js (UI primitives):
// FlexBox, Icons, Button, Alert, Analytics

// From Csvu4hbP.js (react-query wrappers):
// useQuery, useSuspenseQuery, useQueries, useMutation, useQueriesResult

// From BXmYQqcg.js (lodash utilities):
// chunk, flatten, uniq, orderBy, etc.

// From BKLOnF_E.js (route/URL config):
// routeConfig (with outRoute, wb base URLs, etc.)

// From CiERx-fr.js (feature key factory):
// createFeatureKey

// From DU3GqCtv.js (event emitter):
// bridgeEmitter, LocalStorageInterceptEvents

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface PerformanceInfo {
  injectTime: number;
  loadTime: number;
}

interface SupplierProps {
  supplierId: string;
}

/** A filter describing the current page state from WB's analytics UI. */
interface AnalyticsFilter {
  brands: number[];
  nms: number[];
  subjects: number[];
  tagIds: number[];
  start: string;
  end: string;
  repeatedAction: string;
}

/** Raw filter stored in localStorage by WB's analytics frontend. */
interface RawAnalyticsFilter {
  brands: Array<{ id: number }>;
  nms: Array<{ id: number }>;
  subjects: Array<{ id: number }>;
  tags: Array<{ id: number }>;
  promos: Array<{ id: number }>;
  main: { isNotIncludeNMsWithoutSales: { value: boolean } };
}

/** Entry point type for customer profile analytics. */
enum EntryPointType {
  Search = "search",
  Shelves = "shelves",
  Catalog = "catalog",
  External = "external",
  Other = "other",
}

/** Metric field keys used in the sales funnel grid. */
type BaseMetricKey =
  | "viewCount"
  | "openCard"
  | "addToCart"
  | "orders"
  | "ordersSum"
  | "buyoutPercent";

type CalculatedMetricKey = "ctr" | "openToCart" | "cartToOrder" | "avgPrice" | "cro";

type AllMetricKey = BaseMetricKey | CalculatedMetricKey | "buyoutCount" | "buyoutSum" | "crp";

interface MetricDayValue {
  current: number;
  dynamics: number;
}

interface MetricData {
  total: number;
  days: Record<string, MetricDayValue>;
}

type BaseMetricsMap = Record<BaseMetricKey, MetricData>;

interface GridRowData {
  id: string;
  nm: number;
  name: AllMetricKey;
  totalValue: number;
  days: Array<{ date: string; value: number; dynamics: number }>;
  isTotal: boolean;
}

interface LoadMoreRowData {
  id: string;
  isLoadMore: boolean;
  visible: boolean;
}

interface FunnelReportParams {
  currentPeriod: { start: string; end: string };
  prevPeriod?: { start: string; end: string };
  nms: number[];
  brands?: number[];
  subjects?: number[];
  tagIds?: number[];
  orderBy?: { field: string; mode: string };
  skipDeletedNm?: boolean;
  limit?: number;
  offset?: number;
}

interface ProductMeta {
  nmId: number;
  name: string;
  vendorCode: string;
  brandName: string;
}

interface EntryPointRawItem {
  name: string;
  viewCount: number;
  openCard: number;
  orders: number;
  addToCart: number;
  detailedEntryPoints: Array<{
    name: string;
    viewCount: number;
    openCard: number;
    orders: number;
    addToCart: number;
  }>;
}

interface EntryPointData {
  entryPoints: EntryPointRawItem[];
  total: { viewCount: number; openCard: number; orders: number; addToCart: number };
}

interface ConversionMetrics {
  ctr?: number;
  cro?: number;
  crf?: number;
  ordersConversion?: number;
  addToCartConversion?: number;
}

interface ShareMetrics {
  viewCountShare: number;
  openCardShare: number;
  ordersShare: number;
  addToCartShare: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const EVIRMA_API_BASE_PATH = "/v1";
const DISCOUNTS_API_BASE_URL =
  "https://discounts-prices.wildberries.ru/ns/dp-api/discounts-prices/suppliers/api";
const TASK_DELAY_MS = 5000;
const DATE_SEPARATOR = " - ";

const SALES_FUNNEL_METRICS_ORDER: AllMetricKey[] = [
  "viewCount",
  "openCard",
  "addToCart",
  "orders",
  "ordersSum",
  "avgPrice",
  "ctr",
  "openToCart",
  "cartToOrder",
  "cro",
  "buyoutPercent",
];

const BASE_METRICS: BaseMetricKey[] = [
  "viewCount",
  "openCard",
  "addToCart",
  "orders",
  "ordersSum",
  "buyoutPercent",
];

const CALCULATED_METRICS: CalculatedMetricKey[] = [
  "ctr",
  "openToCart",
  "cartToOrder",
  "avgPrice",
  "cro",
];

/** Map from AllMetricKey to the WB API response field name. */
const METRIC_TO_API_FIELD: Partial<Record<AllMetricKey, string>> = {
  viewCount: "viewCount",
  openCard: "openCardCount",
  addToCart: "addToCartCount",
  orders: "orderCount",
  ordersSum: "orderSum",
  buyoutCount: "buyoutCount",
  buyoutSum: "buyoutSum",
  buyoutPercent: "buyoutPercent",
};

/** Metric display labels (short form). */
const METRIC_SHORT_LABELS: Partial<Record<AllMetricKey, string>> = {
  viewCount: "Показы карточки всего",
  openCard: "Переходы",
  addToCart: "Корзины",
  orders: "Заказы, шт.",
  ordersSum: "Заказы, ₽",
  avgPrice: "Средняя цена",
  buyoutCount: "Выкупили товаров",
  buyoutSum: "Выкупили на сумму",
  buyoutPercent: "% выкупа",
  ctr: "CTR общий",
  openToCart: "CR в корзину",
  cartToOrder: "CR в заказ",
  cro: "CRO",
  crp: "CRP",
};

/** Metric tooltip labels (longer descriptions). */
const METRIC_TOOLTIP_LABELS: Partial<Record<AllMetricKey, string>> = {
  openCard: "Переходы",
  addToCart: "Корзины",
  orders: "Заказы, шт.",
  ordersSum: "Заказы, ₽",
  avgPrice: "Средняя цена",
  buyoutCount: "Выкупили товаров",
  buyoutSum: "Выкупили на сумму",
  buyoutPercent: '% выкупа - без учета "сегодня"',
  openToCart: "Конверсия из перехода в корзину",
  cartToOrder: "Конверсия из корзины в заказ",
  cro: "CRO - конверсия из перехода в ЗАКАЗ",
  crp: "CRP - конверсия из перехода в ПРОДАЖУ",
};

const ENTRY_POINT_TYPE_ORDER: EntryPointType[] = [
  EntryPointType.Search,
  EntryPointType.Shelves,
  EntryPointType.Catalog,
  EntryPointType.External,
  EntryPointType.Other,
];

/** Map from WB's Russian entry point names to our enum. */
const ENTRY_POINT_NAME_TO_TYPE: Record<string, EntryPointType> = {
  "Поиск": EntryPointType.Search,
  "Главная страница": EntryPointType.Shelves,
  "Карточка товара": EntryPointType.Shelves,
  "Каталог": EntryPointType.Catalog,
  "Переходы по ссылке": EntryPointType.External,
};

const ENTRY_POINT_BADGE_CONFIG: Record<
  EntryPointType,
  { label: string; badgeType: string }
> = {
  [EntryPointType.Search]: { label: "Поиск", badgeType: "info" },
  [EntryPointType.Shelves]: { label: "Полки", badgeType: "warning" },
  [EntryPointType.Catalog]: { label: "Каталог", badgeType: "gray" },
  [EntryPointType.External]: { label: "По ссылке", badgeType: "error" },
  [EntryPointType.Other]: { label: "Прочее", badgeType: "default" },
};

/** Tooltips for WB entry point names. */
const ENTRY_POINT_TOOLTIPS: Record<string, string[]> = {
  "Карточка товара": [
    'В этой точке входа учитывается не только трафик из других карточек товаров, но также из рекламных блоков — например, «С этим товаром искали» или «Смотрите также».',
    'Из каруселей — например, «С этим товаром рекомендуют» или «Похожие товары». А также переходы по баннерам акций и через функцию поиска похожих товаров по фото',
  ],
  "Каталог": [
    'Помимо прямых переходов из «Каталога», эта точка входа включает переходы из тегов, баннеров и рекламных блоков в подразделах «Каталога»',
  ],
  "Покупки": [
    'Эта точка входа включает трафик из раздела «Мои покупки», в том числе карусели «Вы недавно смотрели» и «Похожие товары»',
  ],
  "Главная страница": [
    'Эта точка входа включает переходы из баннеров, каруселей и сториз на главной странице приложения для покупателей',
  ],
  "Специальные акции": [
    'Учитываются переходы из акции «Распродаром!» и «Чёрная пятница»',
  ],
  "Другое": [
    "Здесь отображены источники трафика, которые не учитываются в остальных точках входа",
  ],
  "Поисковая выдача": [
    "Учитываются переходы из результатов поиска на сайте или в приложении Wildberries",
  ],
  "Личный кабинет": [
    'Эта точка входа включает переходы из раздела «Личный кабинет»',
  ],
};

/** CSS module class names (from the original build). */
const SALES_FUNNEL_CSS = {
  container: "vjDeIRh",
  productImage: "REItGd0",
  link: "z7jdmGP",
  iconCopy: "IyqjjfT",
  productName: "-Kj3BRO",
};

const TOTAL_LABEL_CSS = {
  container: "J2yQDQk",
  totalLabel: "haf7bbx",
};

// (Additional CSS class maps omitted for brevity -- they map to the
//  original hashed CSS module class names and follow the same pattern.)

// ---------------------------------------------------------------------------
// Utility functions
// ---------------------------------------------------------------------------

/** Extend dayjs with custom parse format plugin. */
dayjs.extend(customParseFormat);

/**
 * Creates a localStorage change watcher that triggers a callback when a
 * specific key is written to localStorage by the host page.
 */
function createLocalStorageWatcher(config: {
  key: string | ((key: string) => boolean);
  parser?: (value: string) => unknown;
}): (callback: (parsed: unknown) => void) => () => void {
  return (callback) => {
    const handler = (payload: InterceptedSetItemPayload): boolean => {
      const keyMatches =
        typeof config.key === "function"
          ? config.key(payload.key)
          : payload.key === config.key;

      if (keyMatches) {
        const parsed = config.parser ? config.parser(payload.value) : payload.value;
        callback(parsed);
        return true;
      }
      return false;
    };

    bridgeEmitter.addListener(LocalStorageInterceptEvents.InterceptedSetItem, handler);
    return () => bridgeEmitter.removeListener(LocalStorageInterceptEvents.InterceptedSetItem, handler);
  };
}

/** Safe division: returns 0 if divisor is 0. */
function safeDivide(numerator: number, denominator: number, multiplier = 1): number {
  return denominator === 0 ? 0 : (numerator / denominator) * multiplier;
}

/** Percentage calculation, returns undefined if total is 0. */
function calculatePercentage(part: number, total: number): number | undefined {
  return total ? (part / total) * 100 : undefined;
}

/** Share calculation: returns 0 if total is 0. */
function calculateShare(part: number, total: number): number {
  return total ? (part / total) * 100 : 0;
}

/** Calculate dynamics (percent change) between two values. */
function calculateDynamics(current: number, previous: number): number {
  return previous === 0 ? (current > 0 ? 100 : 0) : ((current - previous) / previous) * 100;
}

/**
 * Resolve an entry point name from WB to our canonical EntryPointType.
 */
function resolveEntryPointType(name: string): EntryPointType {
  return ENTRY_POINT_NAME_TO_TYPE[name] ?? EntryPointType.Other;
}

/** Get the API field name for a given metric key. */
function getApiFieldName(metricKey: AllMetricKey): string | undefined {
  return METRIC_TO_API_FIELD[metricKey];
}

/** Get a metric total from a metrics map. */
function getMetricTotal(metrics: BaseMetricsMap | undefined, key: string): number {
  return (metrics as Record<string, MetricData> | undefined)?.[key]?.total ?? 0;
}

/** Get a metric's daily value for a specific date. */
function getMetricDayValue(
  metrics: BaseMetricsMap | undefined,
  key: string,
  date: string,
): number {
  return (
    (metrics as Record<string, MetricData> | undefined)?.[key]?.days?.[date]?.current ?? 0
  );
}

/** Get sorted date keys (newest first). */
function getSortedDates(data: Record<string, unknown>): string[] {
  return Object.keys(data).sort().reverse();
}

/** Get today's date as YYYY-MM-DD. */
function getTodayDateString(): string {
  return new Date().toISOString().split("T")[0];
}

/**
 * Generate a list of date strings between start and end, newest first,
 * excluding today, limited to a given count.
 */
function generateDateRange(
  period: { start: string | Date; end: string | Date },
  format = "YYYY-MM-DD",
  limit = 14,
): string[] {
  if (!period.start || !period.end) return [];

  const startDate = dayjs(period.start);
  const dayCount = dayjs(period.end).diff(startDate, "day") + 1;
  const todayStr = dayjs().format(format);

  return Array.from({ length: dayCount }, (_, i) => startDate.add(i, "day").format(format))
    .reverse()
    .filter((d) => d !== todayStr)
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// Conversion metric calculators
// ---------------------------------------------------------------------------

/** Calculate conversion metrics from raw counters. */
function calculateConversions(item: {
  viewCount: number;
  openCard: number;
  orders: number;
  addToCart: number;
}): ConversionMetrics {
  return {
    ctr: calculatePercentage(item.openCard, item.viewCount),
    cro: calculatePercentage(item.orders, item.openCard),
    crf: calculatePercentage(item.orders, item.viewCount),
    ordersConversion: calculatePercentage(item.orders, item.addToCart),
    addToCartConversion: calculatePercentage(item.addToCart, item.openCard),
  };
}

/** Calculate share metrics relative to a total row. */
function calculateShares(
  item: { viewCount: number; openCard: number; orders: number; addToCart: number },
  total: { viewCount: number; openCard: number; orders: number; addToCart: number },
): ShareMetrics {
  return {
    viewCountShare: calculateShare(item.viewCount, total.viewCount),
    openCardShare: calculateShare(item.openCard, total.openCard),
    ordersShare: calculateShare(item.orders, total.orders),
    addToCartShare: calculateShare(item.addToCart, total.addToCart),
  };
}

/** Extract the base traffic counters from an item. */
function extractBaseCounters(item: {
  viewCount: number;
  openCard: number;
  orders: number;
  addToCart: number;
}): { viewCount: number; openCard: number; orders: number; addToCart: number } {
  return {
    addToCart: item.addToCart,
    openCard: item.openCard,
    orders: item.orders,
    viewCount: item.viewCount,
  };
}

// ---------------------------------------------------------------------------
// Sales funnel data processing
// ---------------------------------------------------------------------------

/** Computed metric definitions with total and daily calculator functions. */
const COMPUTED_METRIC_CALCULATORS: Record<
  CalculatedMetricKey | "crp",
  {
    totalCalculator: (m: BaseMetricsMap) => number;
    dailyCalculator: (m: BaseMetricsMap, date: string) => number;
  }
> = {
  openToCart: {
    totalCalculator: (m) => safeDivide(getMetricTotal(m, "addToCart"), getMetricTotal(m, "openCard"), 100),
    dailyCalculator: (m, date) =>
      safeDivide(getMetricDayValue(m, "addToCart", date), getMetricDayValue(m, "openCard", date), 100),
  },
  cartToOrder: {
    totalCalculator: (m) => safeDivide(getMetricTotal(m, "orders"), getMetricTotal(m, "addToCart"), 100),
    dailyCalculator: (m, date) =>
      safeDivide(getMetricDayValue(m, "orders", date), getMetricDayValue(m, "addToCart", date), 100),
  },
  avgPrice: {
    totalCalculator: (m) => safeDivide(getMetricTotal(m, "ordersSum"), getMetricTotal(m, "orders")),
    dailyCalculator: (m, date) =>
      safeDivide(getMetricDayValue(m, "ordersSum", date), getMetricDayValue(m, "orders", date)),
  },
  cro: {
    totalCalculator: (m) => safeDivide(getMetricTotal(m, "orders"), getMetricTotal(m, "openCard"), 100),
    dailyCalculator: (m, date) => {
      const openCard = getMetricDayValue(m, "openCard", date);
      const orders = getMetricDayValue(m, "orders", date);
      return safeDivide(orders, openCard, 100);
    },
  },
  crp: {
    totalCalculator: (m) => {
      const cro = safeDivide(getMetricTotal(m, "orders"), getMetricTotal(m, "openCard"), 100);
      const buyoutPercent = getMetricTotal(m, "buyoutPercent");
      return (cro * buyoutPercent) / 100;
    },
    dailyCalculator: (m, date) => {
      const openCard = getMetricDayValue(m, "openCard", date);
      const orders = getMetricDayValue(m, "orders", date);
      const cro = safeDivide(orders, openCard, 100);
      const buyoutPercent = getMetricDayValue(m, "buyoutPercent", date);
      return (cro * buyoutPercent) / 100;
    },
  },
  ctr: {
    totalCalculator: (m) => safeDivide(getMetricTotal(m, "openCard"), getMetricTotal(m, "viewCount"), 100),
    dailyCalculator: (m, date) =>
      safeDivide(getMetricDayValue(m, "openCard", date), getMetricDayValue(m, "viewCount", date), 100),
  },
};

/**
 * Initialise an empty metrics map with zeroed-out day entries.
 */
function createEmptyMetricsMap(dates: string[]): BaseMetricsMap {
  const result = {} as BaseMetricsMap;
  for (const metric of BASE_METRICS) {
    const days: Record<string, MetricDayValue> = {};
    for (const date of dates) {
      days[date] = { current: 0, dynamics: 0 };
    }
    result[metric] = { total: 0, days };
  }
  return result;
}

/**
 * Fill in day-over-day dynamics for every base metric.
 */
function fillDayOverDayDynamics(metrics: BaseMetricsMap, dates: string[]): void {
  for (const metric of BASE_METRICS) {
    if (!metrics[metric]) continue;
    for (let i = 0; i < dates.length; i++) {
      const currentDate = dates[i];
      const dayEntry = metrics[metric].days[currentDate];
      if (dayEntry && i < dates.length - 1) {
        const previousDate = dates[i + 1];
        const prevEntry = metrics[metric].days[previousDate];
        if (prevEntry) {
          dayEntry.dynamics = calculateDynamics(dayEntry.current, prevEntry.current);
        }
      }
    }
  }
}

/**
 * Build a base metrics map from chart data, using an aggregator function
 * to extract values per date / metric.
 */
function buildMetricsFromChartData(
  chartData: Record<string, unknown[]>,
  valueExtractor: (dayItems: unknown[], apiField: string) => number,
  additive = true,
): BaseMetricsMap {
  const dates = getSortedDates(chartData);
  const metrics = createEmptyMetricsMap(dates);
  const todayStr = getTodayDateString();

  for (const date of dates) {
    const dayItems = (chartData[date] as unknown[]) || [];
    for (const metric of BASE_METRICS) {
      const apiField = getApiFieldName(metric);
      if (apiField && metrics[metric]) {
        const value = valueExtractor(dayItems, apiField);
        if (date !== todayStr) {
          metrics[metric].total += value;
        }
        if (additive) {
          metrics[metric].days[date].current += value;
        } else {
          metrics[metric].days[date].current = value;
        }
      }
    }
  }

  fillDayOverDayDynamics(metrics, dates);

  // Average buyout percent over non-today dates
  if (metrics.buyoutPercent && dates.length > 0) {
    const nonTodayDates = dates.filter((d) => d !== todayStr);
    const divisor = nonTodayDates.length > 0 ? nonTodayDates.length : 1;
    metrics.buyoutPercent.total = metrics.buyoutPercent.total / divisor;
  }

  return metrics;
}

/**
 * Build metrics for a single product (by nmId) from chart data.
 */
function buildProductMetrics(
  nmId: number,
  chartData: Record<string, Array<{ nmId: number; [key: string]: unknown }>>,
): BaseMetricsMap {
  return buildMetricsFromChartData(
    chartData,
    (dayItems, apiField) => {
      const item = (dayItems as Array<{ nmId: number; [k: string]: number }>).find(
        (x) => x.nmId === nmId,
      );
      return (item && item[apiField]) || 0;
    },
    false,
  );
}

/**
 * Build aggregate ("total") metrics across all products from chart data.
 */
function buildTotalMetrics(
  chartData: Record<string, Array<{ nmId: number; [key: string]: unknown }>>,
): BaseMetricsMap {
  return buildMetricsFromChartData(
    chartData,
    (dayItems, apiField) => {
      if (apiField === "buyoutPercent") {
        const items = (dayItems as Array<{ nmId: number; [k: string]: number }>).filter(
          (x) => x.nmId && x.nmId !== -1,
        );
        return items.length === 0
          ? 0
          : items.reduce((sum, item) => sum + (item[apiField] || 0), 0) / items.length;
      }
      return (dayItems as Array<{ nmId: number; [k: string]: number }>)
        .filter((x) => x.nmId && x.nmId !== -1)
        .reduce((sum, item) => sum + (item[apiField] || 0), 0);
    },
    true,
  );
}

/**
 * Calculate a metric's total value and per-day breakdown (including dynamics).
 */
function calculateMetricBreakdown(
  metricKey: AllMetricKey,
  baseMetrics: BaseMetricsMap,
  chartData: Record<string, unknown>,
): { totalValue: number; days: Array<{ date: string; value: number; dynamics: number }> } {
  const dates = getSortedDates(chartData);
  const calculator = COMPUTED_METRIC_CALCULATORS[metricKey as CalculatedMetricKey | "crp"];

  if (calculator) {
    const totalValue = calculator.totalCalculator(baseMetrics);
    const days = dates.map((date, index, arr) => {
      const value = calculator.dailyCalculator(baseMetrics, date);
      let dynamics = 0;
      if (index < arr.length - 1) {
        const prevDate = arr[index + 1];
        const prevValue = calculator.dailyCalculator(baseMetrics, prevDate);
        dynamics = calculateDynamics(value, prevValue);
      }
      return { date, value, dynamics };
    });
    return { totalValue, days };
  }

  // For base metrics, use the stored day entries directly
  const dayEntries = (baseMetrics as Record<string, MetricData>)?.[metricKey]?.days ?? {};
  const days = getSortedDates(dayEntries).map((date) => ({
    date,
    value: dayEntries[date]?.current ?? 0,
    dynamics: dayEntries[date]?.dynamics ?? 0,
  }));

  return { totalValue: getMetricTotal(baseMetrics, metricKey), days };
}

// ---------------------------------------------------------------------------
// Entry point data processing
// ---------------------------------------------------------------------------

/**
 * Aggregate entry point data into type-level groups for the summary table.
 */
function aggregateEntryPointsByType(
  data: EntryPointData | null,
): Map<EntryPointType, Record<string, number>> | null {
  if (!data) return null;

  const typeMap = new Map<
    EntryPointType,
    { viewCount: number; openCard: number; orders: number; addToCart: number }
  >();

  data.entryPoints.forEach((ep) => {
    const type = resolveEntryPointType(ep.name);
    let group = typeMap.get(type);
    if (!group) {
      group = { viewCount: 0, openCard: 0, orders: 0, addToCart: 0 };
      typeMap.set(type, group);
    }
    group.viewCount += ep.viewCount;
    group.openCard += ep.openCard;
    group.orders += ep.orders;
    group.addToCart += ep.addToCart;
  });

  const result = new Map<EntryPointType, Record<string, number>>();
  typeMap.forEach((counters, type) => {
    result.set(type, {
      ...extractBaseCounters(counters),
      ...calculateConversions(counters),
      ...calculateShares(counters, data.total),
    });
  });

  return result;
}

/**
 * Transform raw filter data from WB's localStorage into a normalized filter object.
 */
function normalizeAnalyticsFilter(raw: RawAnalyticsFilter): AnalyticsFilter {
  return {
    brands: raw.brands.map((b) => b.id),
    nms: raw.nms.map((n) => n.id),
    subjects: raw.subjects.map((s) => s.id),
    tagIds: raw.tags.map((t) => t.id),
    end: "",
    start: "",
    repeatedAction: "notSelected",
  };
}

// ---------------------------------------------------------------------------
// Sales funnel grid row builder
// ---------------------------------------------------------------------------

/**
 * Transforms chart data into flattened grid rows for the AG Grid table,
 * including both the total summary row and per-product rows.
 */
function buildSalesFunnelGridRows(
  chartDataByDate: Record<string, Array<{ nmId: number; [key: string]: unknown }>>,
): GridRowData[] {
  // Flatten all items, extract unique nmIds (excluding sentinel -1 / 0)
  const allItems = Object.values(chartDataByDate).flat();
  const uniqueNmIds = [...new Set(allItems.map((x) => x.nmId).filter((id) => id && id !== -1))];

  if (uniqueNmIds.length === 0) return [];

  const rows: GridRowData[] = [];

  // If more than one product, add total summary rows
  if (uniqueNmIds.length > 1) {
    const totalMetrics = buildTotalMetrics(chartDataByDate);
    for (const metricKey of SALES_FUNNEL_METRICS_ORDER) {
      const { totalValue, days } = calculateMetricBreakdown(metricKey, totalMetrics, chartDataByDate);
      rows.push({
        id: `total-${metricKey}`,
        nm: -1,
        name: metricKey,
        totalValue,
        days,
        isTotal: true,
      });
    }
  }

  // Sort products by ordersSum descending
  const productOrdersSums: Record<number, number> = {};
  for (const nmId of uniqueNmIds) {
    const productMetrics = buildProductMetrics(nmId, chartDataByDate);
    productOrdersSums[nmId] = productMetrics.ordersSum?.total || 0;
  }

  const sortedNmIds = [...uniqueNmIds].sort(
    (a, b) => (productOrdersSums[b] || 0) - (productOrdersSums[a] || 0),
  );

  // Add per-product rows
  for (const nmId of sortedNmIds) {
    const productMetrics = buildProductMetrics(nmId, chartDataByDate);
    for (const metricKey of SALES_FUNNEL_METRICS_ORDER) {
      const { totalValue, days } = calculateMetricBreakdown(metricKey, productMetrics, chartDataByDate);
      rows.push({
        id: `${nmId}-${metricKey}`,
        nm: nmId,
        name: metricKey,
        totalValue,
        days,
        isTotal: false,
      });
    }
  }

  return rows;
}

// ---------------------------------------------------------------------------
// Discounts data extractor
// ---------------------------------------------------------------------------

/**
 * Extract unique price/SPP pairs from the goods list for the discounts task.
 */
function extractDiscountData(
  goods: Array<{
    nmID: number;
    discountOnSite: number;
    subject: string;
    discountedPrices: number[];
  }>,
): Array<{ article: number; price: number; spp: number }> {
  const seen = new Set<string>();
  const result: Array<{ article: number; price: number; spp: number }> = [];

  goods.forEach(({ nmID, discountOnSite, subject, discountedPrices }) => {
    if (!discountOnSite) return;
    discountedPrices.forEach((price) => {
      const key = `${subject}-${price}`;
      if (!seen.has(key)) {
        seen.add(key);
        result.push({ article: nmID, price, spp: discountOnSite });
      }
    });
  });

  return result;
}

/** Extract subject IDs from a list of subjects. */
function extractSubjectIds(subjects: Array<{ id: number }>): number[] {
  return subjects.map(({ id }) => id);
}

// ---------------------------------------------------------------------------
// The content script application is bootstrapped here.
//
// In the original code, this file renders a full React application using
// ReactDOM, mounts AG Grid-based analytics tables, injects promotional
// CTAs across seller.wildberries.ru pages using a DOM injector component,
// and schedules background data collection tasks via a task scheduler.
//
// The React tree structure (simplified):
//
//   <AppProviders>
//     <SellerApp>
//       <Switch>
//         <Route path="/platform-analytics/customer-profile">
//           <CustomerProfileInjection />
//           <SharedWidgets />
//         </Route>
//         <Route path="/content-analytics/interactive-report">
//           <SalesFunnelStatsInjection />
//           <SharedWidgets />
//         </Route>
//       </Switch>
//       <PromotionalInjections />
//     </SellerApp>
//     <NotificationsWidget />
//     <UpdateBanner />
//     <Suspense>
//       <BackgroundTaskScheduler />
//     </Suspense>
//   </AppProviders>
//
// Background tasks include:
//   - discounts: Collects price/SPP data from seller goods
//   - api-token: Syncs seller API token
//   - funnel-sales: Collects sales funnel report data
//   - funnel-seasonality: Collects seasonality data
//   - funnel-comparisons: Collects market comparison data
//   - orders-turnover: Collects order turnover stats
//   - supplier-user-list-sync: Syncs supplier user lists
// ---------------------------------------------------------------------------

/**
 * Bootstrap the seller content script.
 *
 * Called by the entry point loader (BGL1N0dX.js) with performance timing data.
 * Initialises the app module, mounts the React tree into the page, and
 * starts background data collection.
 */
export async function onExecute(perf?: { perf: PerformanceInfo }): Promise<void> {
  // In the original code, this function:
  // 1. Calls appModule.actions.initApp({ origin: window.location.origin })
  // 2. Waits for the app to be ready
  // 3. Renders the full React tree via the shared renderApp() helper
  //
  // The actual rendering is delegated to shared infrastructure in
  // DB-IGGvy.js (renderApp / AppProviders) which is not yet deobfuscated.

  // Placeholder: the full React app would be mounted here by calling
  // the shared renderApp function with the SellerApp component.
  console.debug("[EVIRMA2] Seller content script loaded", perf);
}

// ---------------------------------------------------------------------------
// Exports (for use by other modules that import from this entry point)
// ---------------------------------------------------------------------------

export {
  // Types
  type PerformanceInfo,
  type SupplierProps,
  type AnalyticsFilter,
  type RawAnalyticsFilter,
  type GridRowData,
  type LoadMoreRowData,
  type FunnelReportParams,
  type ProductMeta,
  type EntryPointData,
  type ConversionMetrics,
  type ShareMetrics,
  type BaseMetricsMap,
  type MetricData,
  type MetricDayValue,

  // Enums
  EntryPointType,

  // Constants
  EVIRMA_API_BASE_PATH,
  DISCOUNTS_API_BASE_URL,
  TASK_DELAY_MS,
  SALES_FUNNEL_METRICS_ORDER,
  BASE_METRICS,
  CALCULATED_METRICS,
  METRIC_SHORT_LABELS,
  METRIC_TOOLTIP_LABELS,
  ENTRY_POINT_TYPE_ORDER,
  ENTRY_POINT_BADGE_CONFIG,
  ENTRY_POINT_TOOLTIPS,

  // Utility functions
  createLocalStorageWatcher,
  safeDivide,
  calculatePercentage,
  calculateShare,
  calculateDynamics,
  resolveEntryPointType,
  getApiFieldName,
  getMetricTotal,
  getMetricDayValue,
  getSortedDates,
  getTodayDateString,
  generateDateRange,

  // Conversion / share calculators
  calculateConversions,
  calculateShares,
  extractBaseCounters,

  // Metric processing
  COMPUTED_METRIC_CALCULATORS,
  createEmptyMetricsMap,
  fillDayOverDayDynamics,
  buildMetricsFromChartData,
  buildProductMetrics,
  buildTotalMetrics,
  calculateMetricBreakdown,

  // Entry point processing
  aggregateEntryPointsByType,
  normalizeAnalyticsFilter,

  // Grid helpers
  buildSalesFunnelGridRows,

  // Data extraction
  extractDiscountData,
  extractSubjectIds,
};
