/**
 * Бизнес-логика — управление ключевыми словами, обработка статистики и
 * преобразование данных кампаний для аналитического расширения Evirma 2 Wildberries.
 *
 * Модуль содержит:
 * - Классификацию типов ключевых слов (common / excluded / fixed)
 * - Агрегацию статистики кампаний из нескольких форматов API
 * - Расчёт метрик CTR / CPC / CPM
 * - Разбивку временных интервалов для постраничных вызовов API
 * - Сохранение настроек отображения (синхронизация между вкладками через BroadcastChannel)
 * - Отслеживание журнала статистики ключевых слов кампании
 *
 * Источник: Dqb6DnzI.js (Evirma 2 v2.28.4)
 */

// ---------------------------------------------------------------------------
// Типы
// ---------------------------------------------------------------------------

/** Три классификации ключевых слов, используемые в расширении. */
export type KeywordType = "common" | "excluded" | "fixed";

/** Запись ключевого слова с его классификацией и списком токенизированных слов. */
export interface KeywordEntry {
  keyword: string;
  type: KeywordType;
  /** Отдельные слова, полученные разбивкой ключевой фразы. */
  words: string[];
}

/** Словарь: ключевая фраза -> запись. */
export type KeywordMap = Record<string, KeywordEntry>;

/** Основные метрики, отслеживаемые по ключевому слову / по дню. */
export interface BaseMetrics {
  views: number;
  clicks: number;
  sum: number;
}

/** Вычисленные рекламные метрики эффективности. */
export interface ComputedMetrics {
  /** Кликабельность: (клики / показы) * 100, округлено до 2 знаков. */
  ctr?: number;
  /** Стоимость клика: сумма / клики, округлено до 2 знаков. */
  cpc?: number;
  /** Стоимость тысячи показов: (сумма * 1000) / показы, округлено до 2 знаков. */
  cpm?: number;
}

/** Статистика за один день с вычисленными метриками. */
export interface DayStats extends BaseMetrics, ComputedMetrics {
  date: Date;
}

/** Агрегированная статистика по ключевому слову с разбивкой по дням. */
export interface KeywordStats extends BaseMetrics, ComputedMetrics {
  keyword: string;
  days: DayStats[];
}

/** Агрегированная статистика по каталогу с разбивкой по дням. */
export interface CatalogStats extends BaseMetrics, ComputedMetrics {
  id: string | number;
  days: DayStats[];
}

/** Ответ full-stat после обработки бинарного дампа CMP. */
export interface FullStatResult {
  keywords: KeywordStats[];
  catalogs?: CatalogStats[];
}

/** Результат статистики по ключевым словам из Advertising API. */
export interface AdvertKeywordStatsResult {
  keywords: KeywordStats[];
}

/** Запись статистики кластера (из списка предустановленных запросов). */
export interface ClusterStatEntry extends BaseMetrics {
  keyword: string;
  cpm?: number;
}

/** Результат разбора списка предустановленных запросов. */
export interface ClusterStatResult {
  keywords: KeywordMap;
  stats: Record<string, ClusterStatEntry>;
}

/** Перечисление типов кампаний, соответствующих рекламным типам WB. */
export enum CampaignType {
  Auto = "auto",
  SearchCatalog = "search",
}

/** Временной диапазон с временными метками начала и конца. */
export interface DateRange {
  begin: Date | string;
  end: Date | string;
}

/** Поддиапазон, полученный при разбивке временного интервала (использует dayjs-подобные объекты). */
export interface DateSubRange {
  begin: unknown;
  end: unknown;
}

/** Константы конфигурации для колонок статистики ключевых слов. */
export interface AdvertKeywordStatsConfig {
  modelName: string;
  columnParams: {
    /** Минимальное количество показов, при котором строка считается значимой. */
    rowViewsThreshold: number;
    /** Множитель ниже суммарного CTR = диапазон "низкий". */
    totalRowCtrLowMultiplier: number;
    /** Множитель выше суммарного CTR = диапазон "высокий". */
    totalRowCtrHighMultiplier: number;
  };
}

/** Константы конфигурации сущности ключевого слова. */
export interface AdvertKeywordConfig {
  modelName: string;
  /** Максимальное количество ключевых слов в списке исключений, разрешённое WB. */
  limitExcluded: number;
  /** Максимальное количество ключевых слов в фиксированном списке, разрешённое WB. */
  limitFixed: number;
}

/** Функция настроек отображения — сохранённые пары ключ-значение для каждого представления. */
export interface ViewOptionsState {
  value: Record<string, unknown>;
  ready: Record<string, boolean>;
}

/** Журнал статистики ключевых слов — отслеживание последней отправки по артикулу (nmId). */
export type LastSendMap = Record<number, Date>;

// ---- Форматы ответов API, используемые парсерами ---------------------------

/** Формат ответа старого CMP-эндпоинта stat-words. */
export interface CmpStatWordsResponse {
  words?: {
    keywords?: Array<{ keyword: string }>;
    pluse?: string[];
    excluded?: string[];
    fixed?: boolean;
  };
}

/** Формат ответа эндпоинта stat-words API v1 (идентичен CMP). */
export type ApiV1StatWordsResponse = CmpStatWordsResponse;

/** Формат ответа эндпоинта auto/stat-words API v2. */
export interface ApiV2StatWordsResponse {
  clusters?: Array<{ cluster: string }>;
  excluded?: string[];
}

/** Запись за один день из /v0/stats/keywords. */
export interface AdvertStatsDayEntry {
  date: string;
  stats: Array<{
    keyword: string;
    views: number;
    clicks: number;
    sum: number;
  }>;
}

/** Формат строк внутри бинарного Excel-листа CMP. */
export interface CmpExcelRow {
  /** Колонка: Дата */
  "Дата": string;
  /** Колонка: Просмотры */
  "Просмотры"?: number;
  /** Колонка: Клики */
  "Клики"?: number;
  /** Колонка: Затраты */
  "Затраты"?: number;
  /** Лист ключевых слов: Ключевая фраза */
  "Ключевая фраза"?: string;
  /** Лист каталога: Каталог ID */
  "Каталог ID"?: string | number;
  [key: string]: unknown;
}

/** Элемент из эндпоинта списка предустановленных запросов. */
export interface PresetQueryItem {
  name: string;
  is_excluded: boolean;
  views: number;
  cpm: number;
  clicks?: number;
  sum?: number;
}

// ---------------------------------------------------------------------------
// Константы
// ---------------------------------------------------------------------------

/** Конфигурация колонок статистики ключевых слов по умолчанию. */
export const ADVERT_KEYWORD_STATS_CONFIG: AdvertKeywordStatsConfig = {
  modelName: "entity/wb/advert-keywords-stats",
  columnParams: {
    rowViewsThreshold: 100,
    totalRowCtrLowMultiplier: 0.6,
    totalRowCtrHighMultiplier: 1.75,
  },
};

/** Конфигурация сущности ключевого слова по умолчанию. */
export const ADVERT_KEYWORD_CONFIG: AdvertKeywordConfig = {
  modelName: "entity/wb/advert-keyword",
  limitExcluded: 1000,
  limitFixed: 1000,
};

/** Минимальное количество показов для строки ключевого слова, при котором она допускается к отправке данных CTR. */
export const VIEW_THRESHOLD = 100;

// ---------------------------------------------------------------------------
// Вычисление метрик
// ---------------------------------------------------------------------------

/**
 * Округлить число до заданного количества десятичных знаков.
 */
export function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/**
 * Вычислить CTR, CPC и CPM из базовых метрик.
 *
 * - CTR = (клики / показы) * 100
 * - CPC = сумма / клики
 * - CPM = (сумма * 1000) / показы
 *
 * Возвращает `undefined` для любой метрики, где делитель равен нулю.
 */
export function computeMetrics(metrics: BaseMetrics): ComputedMetrics {
  const { sum, clicks, views } = metrics;

  const ctr = clicks && views ? roundTo((clicks / views) * 100, 2) : undefined;
  const cpc = sum && clicks ? roundTo(sum / clicks, 2) : undefined;
  const cpm = sum && views ? roundTo((sum * 1000) / views, 2) : undefined;

  return { ctr, cpc, cpm };
}

// ---------------------------------------------------------------------------
// Разбор ключевых слов — адаптеры для нескольких форматов API
// ---------------------------------------------------------------------------

/**
 * Разбить ключевую фразу на отдельные слова.
 *
 * Активно используется при сопоставлении и отображении ключевых слов.
 * В оригинальном коде импортировалась как `w()` из общей утилиты.
 */
export function splitKeywordIntoWords(keyword: string): string[] {
  return keyword.trim().split(/\s+/).filter(Boolean);
}

/**
 * Разобрать ключевые слова из "старого" формата ответа CMP stat-words.
 *
 * Формирует словарь: ключевое слово -> { keyword, words[], type }.
 * Тип определяется тем, в каком подмассиве находится ключевое слово.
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

  // Удалить запись с пустой строкой, которая иногда появляется.
  delete result[""];

  return result;
}

/**
 * Разобрать ключевые слова из ответа WB Advertising API v1 stat-words.
 *
 * Структура идентична старому формату CMP.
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
 * Разобрать ключевые слова из ответа WB Advertising API v2 auto/stat-words.
 *
 * Использует имена кластеров как ключевые слова. Поддерживает только типы "common" и "excluded".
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

/** Собранные парсеры ключевых слов для удобной диспетчеризации. */
export const keywordParsers = {
  fromCmpOld: parseKeywordsFromCmpOld,
  fromApiV1: parseKeywordsFromApiV1,
  fromApiV2: parseKeywordsFromApiV2,
};

// ---------------------------------------------------------------------------
// Обработка статистики — агрегация из разных форматов
// ---------------------------------------------------------------------------

/**
 * Агрегировать строки из разобранного Excel-листа в статистику ключевых слов или каталога.
 *
 * Это общее ядро, используемое парсерами статистики как ключевых слов, так и каталога.
 *
 * @param sheet - Разобранный массив объектов строк из xlsx `sheet_to_json`.
 * @param extractIdentity - Функция, сопоставляющая строку с её идентификатором группировки.
 * @param groupKey - Имя свойства идентификатора, используемое как ключ словаря.
 * @returns Агрегированная статистика с разбивкой по дням.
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

    // --- Накапливаем итоги ---
    let total = totals.get(key);
    if (!total) {
      total = { ...identity, sum: 0, clicks: 0, views: 0, days: [] } as T &
        BaseMetrics & { days: DayStats[] };
      totals.set(key, total);
    }
    total.views += dayMetrics.views;
    total.clicks += dayMetrics.clicks;
    total.sum = roundTo(total.sum + dayMetrics.sum, 2);

    // --- Накапливаем разбивку по дням ---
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

  // --- Формируем итоговые массивы с вычисленными метриками ---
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
 * Разобрать бинарные данные full-stat (Excel-книгу) из эндпоинта CMP /v3/fullstat
 * в статистику ключевых слов и каталога.
 *
 * Ожидает два листа:
 * - "Статистика по ключевым словам" (ключевые слова)
 * - "Статистика по каталогу" (каталоги)
 *
 * @param data - Сырой ArrayBuffer из ответа API.
 * @param xlsxRead - Функция `xlsx.read` (передаётся для избежания прямой зависимости).
 * @param sheetToJson - Функция `xlsx.utils.sheet_to_json`.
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
 * Разобрать статистику ключевых слов из ответа WB Advertising API /v0/stats/keywords
 * (JSON с записями по дням).
 *
 * @param entries - Массив дневных записей из API.
 * @returns Агрегированная статистика по ключевым словам.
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

      // --- Накапливаем итоги ---
      let total = totals.get(keyword);
      if (!total) {
        total = { keyword: stat.keyword, sum: 0, clicks: 0, views: 0 };
        totals.set(keyword, total);
      }
      total.views += dayMetrics.views;
      total.clicks += dayMetrics.clicks;
      total.sum = roundTo(total.sum + dayMetrics.sum, 2);

      // --- Накапливаем разбивку по дням ---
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

  // --- Формируем итоговый массив ---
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

/** Собранные парсеры статистики. */
export const statParsers = {
  fromCmp: parseFullStatFromCmp,
  fromAdvert: parseKeywordStatsFromAdvert,
};

// ---------------------------------------------------------------------------
// Статистика кластеров (список предустановленных запросов)
// ---------------------------------------------------------------------------

/**
 * Восстановить запись статистики кластера с вычисленной `sum` из показов и CPM.
 *
 * sum = (показы / 1000) * cpm
 */
export function buildClusterStatEntry(
  stat: Omit<ClusterStatEntry, "keyword"> & { cpm: number; views: number },
  keyword: string,
): ClusterStatEntry {
  const sum = (stat.views / 1000) * stat.cpm;
  return { ...stat, sum, keyword };
}

/**
 * Разобрать элементы списка предустановленных запросов в словарь ключевых слов и словарь статистики.
 *
 * Каждый элемент содержит `name`, `is_excluded`, `views`, `cpm` и т.д.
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
// Утилиты для работы с временными интервалами
// ---------------------------------------------------------------------------

/**
 * Разбить временной диапазон на поддиапазоны длиной не более `chunkDays` дней каждый.
 *
 * Используется для постраничных запросов к WB stats API, которое имеет
 * ограничение на максимальный период (как правило, 7 дней на запрос).
 *
 * @param range - Полный временной диапазон для разбивки.
 * @param chunkDays - Максимальное количество дней в поддиапазоне.
 * @param dayjs - Конструктор dayjs (передаётся для избежания прямой зависимости).
 * @returns Массив поддиапазонов, начиная с самого раннего.
 */
/**
 * Минимальный dayjs-совместимый интерфейс, используемый в {@link splitDateRange}.
 *
 * Позволяет избежать жёсткой зависимости от dayjs, сохраняя при этом
 * сигнатуры вызовов из оригинального кода.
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

  // Убедиться, что первый поддиапазон начинается с исходного начала диапазона.
  if (subRanges.length > 0 && subRanges[0].begin !== rangeStart) {
    subRanges[0].begin = rangeStart;
  }

  return subRanges;
}

// ---------------------------------------------------------------------------
// Разбор периода из сообщения об ошибке
// ---------------------------------------------------------------------------

/**
 * Извлечь оставшееся количество дней из сообщения об ошибке WB API вида
 * "за период не более N дней/суток".
 *
 * Возвращает скорректированное количество дней (N - 1) или пробрасывает исходную ошибку,
 * если сообщение не соответствует ожидаемому формату.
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
// Вспомогательные функции для изменения типа ключевых слов
// ---------------------------------------------------------------------------

/**
 * Применить изменение типа к набору ключевых слов в словаре.
 *
 * Ключевые слова из `targetList` получают тип `newType`. Ключевые слова, которые ранее
 * имели тип `newType`, но отсутствуют в списке, возвращаются к типу "common".
 *
 * @returns Новый словарь ключевых слов с обновлёнными типами.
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

  // Добавить ключевые слова, которые были в targetList, но отсутствовали в существующем словаре.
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
 * Применить изменение типа только к подмножеству существующих ключевых слов (без добавления новых).
 *
 * Используется в "новом" процессе исключения ключевых слов, где слова должны уже
 * присутствовать в словаре.
 *
 * @returns Новый словарь ключевых слов с обновлёнными типами.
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
// Ошибка превышения лимита исключённых / фиксированных ключевых слов
// ---------------------------------------------------------------------------

/**
 * Пользовательская ошибка, выбрасываемая при попытке превысить лимиты WB на ключевые слова.
 *
 * WB ограничивает список исключений до 1000 записей, а фиксированный список —
 * также до 1000 записей.
 */
export class ExcludedLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExcludedLimitError";
    Object.setPrototypeOf(this, ExcludedLimitError.prototype);
  }
}

// ---------------------------------------------------------------------------
// Вспомогательные функции управления состоянием настроек отображения
// ---------------------------------------------------------------------------

/**
 * Объединить входящие значения настроек отображения с текущим состоянием,
 * помечая каждый обновлённый ключ как "готовый".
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
// Десериализация даты последней отправки
// ---------------------------------------------------------------------------

/**
 * Десериализовать сохранённый словарь последней отправки (строковые даты) в объекты Date
 * с ключами по артикулу nmId.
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
// Журнал статистики ключевых слов — сбор данных CTR
// ---------------------------------------------------------------------------

/**
 * Определить, какие комбинации ключевое слово/день следует отправить в бэкенд evirma
 * на основании порогов показов и дат последней отправки.
 *
 * Это основная логика саги "сохранить статистику ключевых слов":
 * - Включаются только ключевые слова с `views >= VIEW_THRESHOLD`.
 * - Включаются только дни с `views >= VIEW_THRESHOLD` в пределах
 *   окна [lastSendDate, now].
 * - Итоговая строка по ключевому слову в целом добавляется всегда.
 *
 * @returns Массив элементов данных CTR, готовых к отправке.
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

    // Записи по дням в пределах окна сбора.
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

    // Итоговая строка по ключевому слову.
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
// Вспомогательная функция для AG Grid
// ---------------------------------------------------------------------------

/**
 * Проверить, является ли строка последним дочерним элементом своего родителя в дереве AG Grid.
 *
 * Используется для стилизации нижней границы сгруппированных строк.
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
// Слушатель сообщений Chrome-расширения
// ---------------------------------------------------------------------------

/** Известные источники сообщений в протоколе обмена сообщениями расширения. */
export enum MessageSource {
  PopUp = "popup",
  Background = "background",
}

/** Известные действия всплывающего окна. */
export enum PopUpAction {
  UserAuthModal = "userAuthModal",
  UserInfo = "userInfo",
  UserSignOut = "userSignOut",
}

/** Формат входящего сообщения Chrome runtime. */
export interface ChromeRuntimeMessage {
  source: MessageSource;
  action: PopUpAction;
}
