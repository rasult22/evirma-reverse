/**
 * Business logic – keyword management, statistics processing, and campaign
 * data transformations for the Evirma 2 Wildberries analytics extension.
 *
 * This module contains:
 * - Keyword type classification (common / excluded / fixed)
 * - Campaign statistics aggregation from multiple API formats
 * - CTR / CPC / CPM metric calculations
 * - Date interval splitting for paginated API calls
 * - View-options persistence (cross-tab sync via BroadcastChannel)
 * - Campaign keyword stats log tracking
 *
 * Source: Dqb6DnzI.js (Evirma 2 v2.28.4)
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** The three keyword classifications used across the extension. */
export type KeywordType = "common" | "excluded" | "fixed";

/** A keyword entry with its classification and tokenised word list. */
export interface KeywordEntry {
  keyword: string;
  type: KeywordType;
  /** Individual words from splitting the keyword phrase. */
  words: string[];
}

/** Map of keyword phrase -> entry. */
export type KeywordMap = Record<string, KeywordEntry>;

/** Core metrics tracked per keyword / per day. */
export interface BaseMetrics {
  views: number;
  clicks: number;
  sum: number;
}

/** Computed advertising performance metrics. */
export interface ComputedMetrics {
  /** Click-through rate: (clicks / views) * 100, rounded to 2 dp. */
  ctr?: number;
  /** Cost per click: sum / clicks, rounded to 2 dp. */
  cpc?: number;
  /** Cost per mille (thousand impressions): (sum * 1000) / views, rounded to 2 dp. */
  cpm?: number;
}

/** A single day's statistics with computed metrics. */
export interface DayStats extends BaseMetrics, ComputedMetrics {
  date: Date;
}

/** Aggregated keyword statistics with per-day breakdown. */
export interface KeywordStats extends BaseMetrics, ComputedMetrics {
  keyword: string;
  days: DayStats[];
}

/** Aggregated catalog statistics with per-day breakdown. */
export interface CatalogStats extends BaseMetrics, ComputedMetrics {
  id: string | number;
  days: DayStats[];
}

/** Full-stat response after processing the CMP binary dump. */
export interface FullStatResult {
  keywords: KeywordStats[];
  catalogs?: CatalogStats[];
}

/** Keyword stats result from the Advertising API. */
export interface AdvertKeywordStatsResult {
  keywords: KeywordStats[];
}

/** Cluster stats entry (from preset query-list). */
export interface ClusterStatEntry extends BaseMetrics {
  keyword: string;
  cpm?: number;
}

/** Result from parsing the preset query-list. */
export interface ClusterStatResult {
  keywords: KeywordMap;
  stats: Record<string, ClusterStatEntry>;
}

/** Campaign type enum matching the WB advertising types. */
export enum CampaignType {
  Auto = "auto",
  SearchCatalog = "search",
}

/** A date range with begin/end timestamps. */
export interface DateRange {
  begin: Date | string;
  end: Date | string;
}

/** Sub-range produced by splitting a date interval (uses dayjs-like objects). */
export interface DateSubRange {
  begin: unknown;
  end: unknown;
}

/** Configuration constants for keyword stats columns. */
export interface AdvertKeywordStatsConfig {
  modelName: string;
  columnParams: {
    /** Minimum views before a row is considered significant. */
    rowViewsThreshold: number;
    /** Multiplier below total CTR = "low" band. */
    totalRowCtrLowMultiplier: number;
    /** Multiplier above total CTR = "high" band. */
    totalRowCtrHighMultiplier: number;
  };
}

/** Keyword entity configuration constants. */
export interface AdvertKeywordConfig {
  modelName: string;
  /** Maximum keywords allowed in the excluded list by WB. */
  limitExcluded: number;
  /** Maximum keywords allowed in the fixed list by WB. */
  limitFixed: number;
}

/** View-options feature – persisted per-view key-value preferences. */
export interface ViewOptionsState {
  value: Record<string, unknown>;
  ready: Record<string, boolean>;
}

/** Keyword stats log – last-send tracking per article (nmId). */
export type LastSendMap = Record<number, Date>;

// ---- API response shapes consumed by parsers -------------------------------

/** Shape returned by the "old" CMP stat-words endpoint. */
export interface CmpStatWordsResponse {
  words?: {
    keywords?: Array<{ keyword: string }>;
    pluse?: string[];
    excluded?: string[];
    fixed?: boolean;
  };
}

/** Shape returned by the API v1 stat-words endpoint (same as CMP). */
export type ApiV1StatWordsResponse = CmpStatWordsResponse;

/** Shape returned by the API v2 auto/stat-words endpoint. */
export interface ApiV2StatWordsResponse {
  clusters?: Array<{ cluster: string }>;
  excluded?: string[];
}

/** A single day entry from /v0/stats/keywords. */
export interface AdvertStatsDayEntry {
  date: string;
  stats: Array<{
    keyword: string;
    views: number;
    clicks: number;
    sum: number;
  }>;
}

/** Shape of rows inside the CMP binary Excel sheet. */
export interface CmpExcelRow {
  /** Russian column: Дата */
  "Дата": string;
  /** Russian column: Просмотры */
  "Просмотры"?: number;
  /** Russian column: Клики */
  "Клики"?: number;
  /** Russian column: Затраты */
  "Затраты"?: number;
  /** Keyword sheet: Ключевая фраза */
  "Ключевая фраза"?: string;
  /** Catalog sheet: Каталог ID */
  "Каталог ID"?: string | number;
  [key: string]: unknown;
}

/** Item from the preset query-list endpoint. */
export interface PresetQueryItem {
  name: string;
  is_excluded: boolean;
  views: number;
  cpm: number;
  clicks?: number;
  sum?: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Default keyword stats column config. */
export const ADVERT_KEYWORD_STATS_CONFIG: AdvertKeywordStatsConfig = {
  modelName: "entity/wb/advert-keywords-stats",
  columnParams: {
    rowViewsThreshold: 100,
    totalRowCtrLowMultiplier: 0.6,
    totalRowCtrHighMultiplier: 1.75,
  },
};

/** Default keyword entity config. */
export const ADVERT_KEYWORD_CONFIG: AdvertKeywordConfig = {
  modelName: "entity/wb/advert-keyword",
  limitExcluded: 1000,
  limitFixed: 1000,
};

/** Minimum views for a keyword row to be eligible for CTR data submission. */
export const VIEW_THRESHOLD = 100;

// ---------------------------------------------------------------------------
// Metric calculations
// ---------------------------------------------------------------------------

/**
 * Round a number to the specified number of decimal places.
 */
export function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/**
 * Compute CTR, CPC, and CPM from base metrics.
 *
 * - CTR = (clicks / views) * 100
 * - CPC = sum / clicks
 * - CPM = (sum * 1000) / views
 *
 * Returns `undefined` for any metric where the divisor is zero.
 */
export function computeMetrics(metrics: BaseMetrics): ComputedMetrics {
  const { sum, clicks, views } = metrics;

  const ctr = clicks && views ? roundTo((clicks / views) * 100, 2) : undefined;
  const cpc = sum && clicks ? roundTo(sum / clicks, 2) : undefined;
  const cpm = sum && views ? roundTo((sum * 1000) / views, 2) : undefined;

  return { ctr, cpc, cpm };
}

// ---------------------------------------------------------------------------
// Keyword parsing – multiple API format adapters
// ---------------------------------------------------------------------------

/**
 * Split a keyword phrase into individual words.
 *
 * This is used extensively for keyword matching and display.
 * The original code imported this as `w()` from a shared utility.
 */
export function splitKeywordIntoWords(keyword: string): string[] {
  return keyword.trim().split(/\s+/).filter(Boolean);
}

/**
 * Parse keywords from the "old" CMP stat-words response format.
 *
 * Produces a map of keyword -> { keyword, words[], type }.
 * Types are determined by which sub-array contains the keyword.
 */
export function parseKeywordsFromCmpOld(response: CmpStatWordsResponse): KeywordMap {
  const result: KeywordMap = {};

  response?.words?.keywords?.forEach(({ keyword }) => {
    result[keyword] = {
      keyword,
      words: splitKeywordIntoWords(keyword),
      type: "common",
    };
  });

  response?.words?.pluse?.forEach((keyword) => {
    result[keyword] = {
      keyword,
      words: splitKeywordIntoWords(keyword),
      type: "fixed",
    };
  });

  response?.words?.excluded?.forEach((keyword) => {
    result[keyword] = {
      keyword,
      words: splitKeywordIntoWords(keyword),
      type: "excluded",
    };
  });

  // Remove the empty-string entry that sometimes appears.
  delete result[""];

  return result;
}

/**
 * Parse keywords from the WB Advertising API v1 stat-words response.
 *
 * Identical structure to the CMP old format.
 */
export function parseKeywordsFromApiV1(response: ApiV1StatWordsResponse): KeywordMap {
  const result: KeywordMap = {};

  response?.words?.keywords?.forEach(({ keyword }) => {
    result[keyword] = {
      keyword,
      words: splitKeywordIntoWords(keyword),
      type: "common",
    };
  });

  response?.words?.pluse?.forEach((keyword) => {
    result[keyword] = {
      keyword,
      words: splitKeywordIntoWords(keyword),
      type: "fixed",
    };
  });

  response?.words?.excluded?.forEach((keyword) => {
    result[keyword] = {
      keyword,
      words: splitKeywordIntoWords(keyword),
      type: "excluded",
    };
  });

  delete result[""];

  return result;
}

/**
 * Parse keywords from the WB Advertising API v2 auto/stat-words response.
 *
 * Uses cluster names as keywords. Only supports "common" and "excluded" types.
 */
export function parseKeywordsFromApiV2(response: ApiV2StatWordsResponse): KeywordMap {
  const result: KeywordMap = {};

  response?.clusters?.forEach(({ cluster }) => {
    result[cluster] = {
      keyword: cluster,
      words: splitKeywordIntoWords(cluster),
      type: "common",
    };
  });

  response?.excluded?.forEach((keyword) => {
    result[keyword] = {
      keyword,
      words: splitKeywordIntoWords(keyword),
      type: "excluded",
    };
  });

  delete result[""];

  return result;
}

/** Collected keyword parsers for easy dispatch. */
export const keywordParsers = {
  fromCmpOld: parseKeywordsFromCmpOld,
  fromApiV1: parseKeywordsFromApiV1,
  fromApiV2: parseKeywordsFromApiV2,
};

// ---------------------------------------------------------------------------
// Statistics processing – aggregation from different formats
// ---------------------------------------------------------------------------

/**
 * Aggregate rows from a parsed Excel sheet into keyword or catalog stats.
 *
 * This is the shared core used by both keyword and catalog stat parsers.
 *
 * @param sheet - Parsed array of row objects from xlsx `sheet_to_json`.
 * @param extractIdentity - Function that maps a row to its grouping identity.
 * @param groupKey - The property name on the identity used as the map key.
 * @returns Aggregated stats with per-day breakdowns.
 */
export function aggregateSheetRows<T extends Record<string, unknown>>(
  sheet: CmpExcelRow[] | undefined,
  extractIdentity: (row: CmpExcelRow) => T,
  groupKey: keyof T & string,
): Array<T & BaseMetrics & ComputedMetrics & { days: DayStats[] }> {
  if (!sheet) return [];

  const totals = new Map<string | number, T & BaseMetrics & { days: DayStats[] }>();
  const dailyMaps = new Map<string | number, Map<number, BaseMetrics & { date: Date }>>();

  sheet.forEach((row) => {
    const date = new Date(row["Дата"]);
    const dayMetrics: BaseMetrics = {
      views: (row["Просмотры"] as number) || 0,
      clicks: (row["Клики"] as number) || 0,
      sum: (row["Затраты"] as number) || 0,
    };

    const identity = extractIdentity(row);
    const key = identity[groupKey] as string | number;

    // --- Accumulate totals ---
    let total = totals.get(key);
    if (!total) {
      total = { ...identity, sum: 0, clicks: 0, views: 0, days: [] } as T &
        BaseMetrics & { days: DayStats[] };
      totals.set(key, total);
    }
    total.views += dayMetrics.views;
    total.clicks += dayMetrics.clicks;
    total.sum = roundTo(total.sum + dayMetrics.sum, 2);

    // --- Accumulate daily breakdown ---
    let dayMap = dailyMaps.get(key);
    if (!dayMap) {
      dayMap = new Map();
      dailyMaps.set(key, dayMap);
    }

    const dayKey = date.valueOf();
    let dayEntry = dayMap.get(dayKey);
    if (!dayEntry) {
      dayEntry = { date, sum: 0, clicks: 0, views: 0 };
      dayMap.set(dayKey, dayEntry);
    }
    dayEntry.views += dayMetrics.views;
    dayEntry.clicks += dayMetrics.clicks;
    dayEntry.sum = roundTo(dayEntry.sum + dayMetrics.sum, 2);
  });

  // --- Build final arrays with computed metrics ---
  return Array.from(totals, ([, aggregate]) => {
    const key = aggregate[groupKey] as string | number;
    const dayMap = dailyMaps.get(key);

    const days: DayStats[] = dayMap
      ? Array.from(dayMap, ([, day]) => ({
          ...day,
          ...computeMetrics(day),
        })).sort((a, b) => a.date.valueOf() - b.date.valueOf())
      : [];

    return {
      ...aggregate,
      ...computeMetrics(aggregate),
      days,
    };
  });
}

/**
 * Parse full-stat binary data (Excel workbook) from the CMP /v3/fullstat
 * endpoint into keyword and catalog statistics.
 *
 * Expects two sheets:
 * - "Статистика по ключевым словам" (keywords)
 * - "Статистика по каталогу" (catalogs)
 *
 * @param data - Raw ArrayBuffer from the API response.
 * @param xlsxRead - The `xlsx.read` function (passed to avoid direct dependency).
 * @param sheetToJson - The `xlsx.utils.sheet_to_json` function.
 */
export function parseFullStatFromCmp(
  data: ArrayBuffer,
  xlsxRead: (data: ArrayBuffer, opts: { type: string }) => { Sheets: Record<string, unknown> },
  sheetToJson: (sheet: unknown) => CmpExcelRow[],
): FullStatResult {
  const workbook = xlsxRead(data, { type: "binary" });

  const keywords = aggregateSheetRows(
    sheetToJson(workbook.Sheets["Статистика по ключевым словам"]),
    (row) => ({ keyword: row["Ключевая фраза"] as string }),
    "keyword",
  );

  const catalogs = aggregateSheetRows(
    sheetToJson(workbook.Sheets["Статистика по каталогу"]),
    (row) => ({ id: row["Каталог ID"] as string }),
    "id",
  );

  return { keywords, catalogs };
}

/**
 * Parse keyword statistics from the WB Advertising API /v0/stats/keywords
 * response (JSON with per-day entries).
 *
 * @param entries - Array of day entries from the API.
 * @returns Aggregated keyword stats.
 */
export function parseKeywordStatsFromAdvert(
  entries: AdvertStatsDayEntry[],
): AdvertKeywordStatsResult {
  const GROUP_KEY = "keyword";

  const totals = new Map<string, BaseMetrics & { keyword: string }>();
  const dailyMaps = new Map<string, Map<number, BaseMetrics & { date: Date }>>();

  entries.forEach((dayEntry) => {
    const date = new Date(dayEntry.date);

    dayEntry.stats.forEach((stat) => {
      const dayMetrics: BaseMetrics = {
        views: stat.views || 0,
        clicks: stat.clicks || 0,
        sum: stat.sum || 0,
      };

      const keyword = stat[GROUP_KEY];

      // --- Accumulate totals ---
      let total = totals.get(keyword);
      if (!total) {
        total = { keyword: stat.keyword, sum: 0, clicks: 0, views: 0 };
        totals.set(keyword, total);
      }
      total.views += dayMetrics.views;
      total.clicks += dayMetrics.clicks;
      total.sum = roundTo(total.sum + dayMetrics.sum, 2);

      // --- Accumulate daily breakdown ---
      let dayMap = dailyMaps.get(keyword);
      if (!dayMap) {
        dayMap = new Map();
        dailyMaps.set(keyword, dayMap);
      }

      const dayKey = date.valueOf();
      let entry = dayMap.get(dayKey);
      if (!entry) {
        entry = { date, sum: 0, clicks: 0, views: 0 };
        dayMap.set(dayKey, entry);
      }
      entry.views += dayMetrics.views;
      entry.clicks += dayMetrics.clicks;
      entry.sum = roundTo(entry.sum + dayMetrics.sum, 2);
    });
  });

  // --- Build final array ---
  const keywords: KeywordStats[] = Array.from(totals, ([, agg]) => {
    const dayMap = dailyMaps.get(agg.keyword);

    const days: DayStats[] = dayMap
      ? Array.from(dayMap, ([, day]) => ({
          ...day,
          ...computeMetrics(day),
        })).sort((a, b) => a.date.valueOf() - b.date.valueOf())
      : [];

    return {
      ...agg,
      ...computeMetrics(agg),
      days,
    };
  });

  return { keywords };
}

/** Collected stat parsers. */
export const statParsers = {
  fromCmp: parseFullStatFromCmp,
  fromAdvert: parseKeywordStatsFromAdvert,
};

// ---------------------------------------------------------------------------
// Cluster (preset query-list) stats
// ---------------------------------------------------------------------------

/**
 * Reconstruct a cluster stat entry with calculated `sum` from views and CPM.
 *
 * sum = (views / 1000) * cpm
 */
export function buildClusterStatEntry(
  stat: Omit<ClusterStatEntry, "keyword"> & { cpm: number; views: number },
  keyword: string,
): ClusterStatEntry {
  const sum = (stat.views / 1000) * stat.cpm;
  return { ...stat, sum, keyword };
}

/**
 * Parse the preset query-list items into a keyword map and stats dictionary.
 *
 * Each item has `name`, `is_excluded`, `views`, `cpm`, etc.
 */
export function parseClusterStatsFromCmp(
  items: PresetQueryItem[],
): ClusterStatResult {
  const keywords: KeywordMap = {};
  const stats: Record<string, ClusterStatEntry> = {};

  items.forEach(({ name, is_excluded, ...rest }) => {
    stats[name] = buildClusterStatEntry(rest as ClusterStatEntry & { cpm: number; views: number }, name);
    keywords[name] = {
      keyword: name,
      type: is_excluded ? "excluded" : "common",
      words: splitKeywordIntoWords(name),
    };
  });

  return { keywords, stats };
}

export const clusterStatParsers = {
  fromCmp: parseClusterStatsFromCmp,
};

// ---------------------------------------------------------------------------
// Date interval utilities
// ---------------------------------------------------------------------------

/**
 * Split a date range into sub-ranges of at most `chunkDays` days each.
 *
 * Used to paginate requests to the WB stats API which has a maximum
 * period constraint (typically 7 days per request).
 *
 * @param range - The full date range to split.
 * @param chunkDays - Maximum number of days per sub-range.
 * @param dayjs - The dayjs constructor (passed to avoid direct dependency).
 * @returns Array of sub-ranges, oldest first.
 */
/**
 * A minimal dayjs-compatible interface used by {@link splitDateRange}.
 *
 * This avoids a hard dependency on dayjs while preserving the call
 * signatures found in the original code.
 */
export interface DayjsLike {
  subtract(n: number, unit: string): DayjsLike;
  startOf(unit: string): DayjsLike;
  endOf(unit: string): DayjsLike;
  isAfter(other: unknown): boolean;
  format(fmt: string): string;
}

export function splitDateRange(
  range: DateRange,
  chunkDays: number,
  dayjs: (date: Date | string) => DayjsLike,
): DateSubRange[] {
  const subRanges: DateSubRange[] = [];
  const rangeStart = dayjs(range.begin);
  let currentEnd: DayjsLike = dayjs(range.end);
  let cursor: DayjsLike = currentEnd;

  while (cursor.isAfter(rangeStart)) {
    cursor = currentEnd.subtract(chunkDays - 1, "day").startOf("day");
    subRanges.unshift({ begin: cursor, end: currentEnd });
    currentEnd = cursor.subtract(1, "day").endOf("day");
  }

  // Ensure the first sub-range starts at the original range begin.
  if (subRanges.length > 0 && subRanges[0].begin !== rangeStart) {
    subRanges[0].begin = rangeStart;
  }

  return subRanges;
}

// ---------------------------------------------------------------------------
// Error period parsing
// ---------------------------------------------------------------------------

/**
 * Extract the remaining days from a WB API error message that says
 * "за период не более N дней/суток" (for a period of no more than N days).
 *
 * Returns the adjusted day count (N - 1) or throws the original error
 * if the message doesn't match.
 */
export function extractRemainingDaysFromError(
  error: { data: { message?: string } },
  searchPhrase: string,
): number {
  const message = error.data.message;
  const isRelevant = message?.includes(searchPhrase);
  const days = isRelevant
    ? parseInt(message!.match(/(\d+)\s+(дней|суток)/)?.[1] || "0") - 1
    : 0;

  if (days <= 0) {
    throw error;
  }

  return days;
}

// ---------------------------------------------------------------------------
// Keyword type mutation helpers
// ---------------------------------------------------------------------------

/**
 * Apply a type change to a set of keywords in the keyword map.
 *
 * Keywords in `targetList` get assigned `newType`. Keywords previously
 * matching `newType` but NOT in the list revert to "common".
 *
 * @returns A new keyword map with updated types.
 */
export function applyKeywordTypeChange(
  currentKeywords: KeywordMap,
  targetList: string[],
  newType: KeywordType,
): KeywordMap {
  const targetSet = new Set(targetList);

  const updated = Object.values(currentKeywords).reduce<KeywordMap>(
    (acc, entry) => {
      let type = entry.type;

      if (targetSet.delete(entry.keyword)) {
        type = newType;
      } else if (entry.type === newType) {
        type = "common";
      }

      acc[entry.keyword] =
        type !== entry.type ? { ...entry, type } : entry;

      return acc;
    },
    {},
  );

  // Add any keywords that were in targetList but not in the existing map.
  targetSet.forEach((keyword) => {
    updated[keyword] = {
      keyword,
      type: newType,
      words: splitKeywordIntoWords(keyword),
    };
  });

  return updated;
}

/**
 * Apply a type change to a subset of existing keywords only (no additions).
 *
 * Used by the "new" excluded-keyword flow where keywords must already
 * exist in the map.
 *
 * @returns A new keyword map with updated types.
 */
export function applyKeywordTypeChangeExistingOnly(
  currentKeywords: KeywordMap,
  targetList: string[],
  newType: KeywordType,
): KeywordMap {
  const changes = targetList.reduce<KeywordMap>((acc, keyword) => {
    const existing = currentKeywords[keyword];
    if (existing) {
      acc[keyword] = { ...existing, type: newType };
    }
    return acc;
  }, {});

  return { ...currentKeywords, ...changes };
}

// ---------------------------------------------------------------------------
// Excluded / Fixed limit error
// ---------------------------------------------------------------------------

/**
 * Custom error thrown when the user tries to exceed WB's keyword limits.
 *
 * WB restricts the excluded list to 1000 entries and the fixed list
 * to 1000 entries.
 */
export class ExcludedLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExcludedLimitError";
    Object.setPrototypeOf(this, ExcludedLimitError.prototype);
  }
}

// ---------------------------------------------------------------------------
// View-options state management helpers
// ---------------------------------------------------------------------------

/**
 * Merge incoming view-option values into the current state, marking
 * each updated key as "ready".
 */
export function mergeViewOptions(
  current: ViewOptionsState,
  incoming: Record<string, unknown>,
): ViewOptionsState {
  const readyFlags = Object.keys(incoming).reduce<Record<string, boolean>>(
    (acc, key) => {
      acc[key] = true;
      return acc;
    },
    {},
  );

  return {
    value: { ...current.value, ...incoming },
    ready: { ...current.ready, ...readyFlags },
  };
}

// ---------------------------------------------------------------------------
// Last-send date deserialization
// ---------------------------------------------------------------------------

/**
 * Deserialize a stored last-send map (string dates) into Date objects
 * keyed by article nmId.
 */
export function deserializeLastSendMap(
  raw: Record<string, string> | null | undefined,
): LastSendMap {
  return Object.entries(raw || {}).reduce<LastSendMap>(
    (acc, [key, value]) => {
      acc[Number(key)] = new Date(value);
      return acc;
    },
    {},
  );
}

// ---------------------------------------------------------------------------
// Keyword stats log – CTR data collection
// ---------------------------------------------------------------------------

/**
 * Determine which keyword/day combinations should be sent to the
 * evirma backend based on view thresholds and last-send dates.
 *
 * This is the core logic of the "save keyword stats" saga:
 * - Only keywords with `views >= VIEW_THRESHOLD` are included.
 * - Only days with `views >= VIEW_THRESHOLD` within the
 *   [lastSendDate, now] window are included.
 * - A summary row for the keyword as a whole is always added.
 *
 * @returns An array of CTR data items ready to send.
 */
export function collectKeywordCtrData(
  stats: { keywords: KeywordStats[] },
  articleNmId: number,
  advertId: number,
  lastSendDate: Date | null,
  now: Date,
  isBetween: (date: Date, start: Date, end: Date) => boolean,
): Array<{
  keyword: string;
  date: Date;
  views: number;
  ctr?: number;
  cpm?: number;
  sum: number;
  clicks: number;
  advertId: number;
}> {
  const result: Array<{
    keyword: string;
    date: Date;
    views: number;
    ctr?: number;
    cpm?: number;
    sum: number;
    clicks: number;
    advertId: number;
  }> = [];

  const lastSend = lastSendDate || new Date(0);

  stats.keywords.forEach((keywordStat) => {
    if (keywordStat.views < VIEW_THRESHOLD) return;

    // Per-day entries within the collection window.
    keywordStat.days.forEach((dayStat) => {
      if (
        dayStat.views >= VIEW_THRESHOLD &&
        isBetween(dayStat.date, now, lastSend)
      ) {
        result.push({
          keyword: keywordStat.keyword,
          date: dayStat.date,
          views: dayStat.views,
          ctr: dayStat.ctr,
          cpm: keywordStat.cpm,
          sum: keywordStat.sum,
          clicks: keywordStat.clicks,
          advertId,
        });
      }
    });

    // Summary row for the keyword.
    result.push({
      keyword: keywordStat.keyword,
      date: now,
      views: keywordStat.views,
      ctr: keywordStat.ctr,
      cpm: keywordStat.cpm,
      sum: keywordStat.sum,
      clicks: keywordStat.clicks,
      advertId,
    });
  });

  return result;
}

// ---------------------------------------------------------------------------
// AG Grid helper
// ---------------------------------------------------------------------------

/**
 * Check whether a row is the last child of its parent in an AG Grid tree.
 *
 * Used for styling the bottom border of grouped rows.
 */
export function isLastChildInGroup(rowNode: {
  parent?: {
    childrenAfterSort?: unknown[];
  };
}): boolean {
  const siblings = rowNode.parent?.childrenAfterSort;
  return !!siblings && siblings[siblings.length - 1] === rowNode;
}

// ---------------------------------------------------------------------------
// Chrome extension message listener
// ---------------------------------------------------------------------------

/** Known message sources in the extension messaging protocol. */
export enum MessageSource {
  PopUp = "popup",
  Background = "background",
}

/** Known popup actions. */
export enum PopUpAction {
  UserAuthModal = "userAuthModal",
  UserInfo = "userInfo",
  UserSignOut = "userSignOut",
}

/** Incoming Chrome runtime message shape. */
export interface ChromeRuntimeMessage {
  source: MessageSource;
  action: PopUpAction;
}
