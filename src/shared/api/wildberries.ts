/**
 * Эндпоинты и HTTP-вызовы Wildberries API.
 *
 * Охватывает WB Advertising API (advert-api.wildberries.ru) и внутренний
 * прокси CMP (campaign-management-platform) через evirma.ru.
 * Также включает вспомогательные функции WB CDN для меню и медиамаршрутов.
 *
 * Source: Dqb6DnzI.js (Evirma 2 v2.28.4)
 */

// ---------------------------------------------------------------------------
// Типы – формы запросов / ответов API
// ---------------------------------------------------------------------------

/** Параметры аутентификации, прикрепляемые к каждому дескриптору запроса. */
export interface AuthenticateOptions {
  withAccessToken?: boolean;
  withUserData?: boolean;
  withSupplierId?: boolean;
  withApiToken?: boolean;
}

/** Дескриптор очереди / ограничения частоты запросов. */
export interface QueueOptions {
  limit: number;
  period: number;
  burst?: number;
}

/** Дескриптор кэша для мемоизации ответов. */
export interface CacheOptions {
  /** Выражение времени жизни, например "+10m" или "+24h". */
  expiredAt: string;
  /** Пользовательский построитель ключа кэша. */
  key?: (ctx: { defaultKey: string }) => string;
}

// ---- Эндпоинты сбора данных Evirma (POST на evirma.ru) --------------------

/** Одна запись CTR ключевого слова, отправляемая в аналитический бэкенд evirma. */
export interface KeywordCtrDataItem {
  article: number;
  date: string;
  keyword: string;
  views: number;
  ctr?: number;
  cpm?: number;
  sum?: number;
  clicks?: number;
  advertId?: number;
}

/** Форма полезной нагрузки метаданных ключевого слова. */
export interface KeywordMetadataMap {
  [keyword: string]: unknown;
}

// ---- WB Advertising CMP API (через прокси evirma.ru) ----------------------

/** Параметры эндпоинта "set plus" (фиксированные фразы). */
export interface SetPlusParams {
  advert_id: string;
  plus: string[];
  fixed: boolean;
}

/** Параметры запроса полной статистики (v3/fullstat). */
export interface FullStatParams {
  interval: DateInterval;
  appType: number;
  id: number;
}

/** Параметры preset-minus (управление исключениями). */
export interface PresetMinusParams {
  nmId: number;
  isExcluded: boolean;
  normQueries: string[];
}

/** Параметры постраничного запроса списка запросов. */
export interface PresetQueryListParams {
  pageSize?: number;
  pageNumber?: number;
  filterQuery?: string;
  from?: string;
  to?: string;
  sortDirection?: "ascend" | "descend";
  nmId?: number;
  calcTotal?: boolean;
  calcPages?: boolean;
}

/** Форма ответа постраничного эндпоинта списка запросов. */
export interface PresetQueryListResponse {
  items: PresetQueryListItem[];
  count: number;
  pages?: number;
}

/** Отдельный элемент внутри ответа списка запросов. */
export interface PresetQueryListItem {
  name: string;
  is_excluded: boolean;
  views: number;
  cpm: number;
  clicks?: number;
  sum?: number;
}

// ---- WB Advertising API (advert-api.wildberries.ru) -----------------------

/** Форма ответа эндпоинта /v0/stats/keywords. */
export interface KeywordsStatsResponse {
  keywords: KeywordsStatsDayEntry[];
}

export interface KeywordsStatsDayEntry {
  date: string;
  stats: KeywordsStatEntry[];
}

export interface KeywordsStatEntry {
  keyword: string;
  views: number;
  clicks: number;
  sum: number;
}

/** Ответ от /v1/stat/words. */
export interface AdvertWordsResponse {
  words: {
    keywords?: Array<{ keyword: string }>;
    pluse?: string[];
    excluded?: string[];
    fixed?: boolean;
  };
}

/** Ответ от /v2/auto/stat-words. */
export interface AutoStatWordsResponse {
  clusters?: Array<{ cluster: string }>;
  excluded?: string[];
}

// ---- WB Supplier portal (JSON-RPC) ----------------------------------------

/** Ответ от метода getExtendedSupplier поставщика. */
export interface ExtendedSupplierResponse {
  result: {
    supplier: {
      users: SupplierUser[];
    };
  };
}

export interface SupplierUser {
  phone: string;
  email: string;
  id: string;
  firstName: string;
  secondName: string;
  patronymic: string;
}

// ---- Эндпоинты WB CDN -----------------------------------------------------

/** Ответ от эндпоинта CDN upstreams. */
export interface CdnUpstreamsResponse {
  origin: string;
}

// ---- Эндпоинт синхронизации авторизации (evirma.ru) -----------------------

/** Запись продавца, отправляемая при синхронизации авторизации. */
export interface AuthSyncSellerPayload {
  wb_seller_id: string;
  name: string;
  wb_seller_old_id: string;
  users: AuthSyncUserPayload[];
}

export interface AuthSyncUserPayload {
  phone: string;
  email: string;
  wb_user_id: string;
  first_name: string;
  second_name: string;
  patronymic: string;
}

// ---- Эндпоинт API-токена (evirma.ru) ---------------------------------------

/** Запрос на проверку наличия API-токена для поставщика. */
export interface ApiTokenCheckRequest {
  supplier: string;
}

/** Запрос на сохранение API-токена для поставщика. */
export interface ApiTokenSaveRequest {
  token: string;
  supplier: string;
}

// ---- Общие вспомогательные типы --------------------------------------------

/** Диапазон дат begin/end, используемый повсеместно в слое API. */
export interface DateInterval {
  begin: string | Date;
  end: string | Date;
}

/** Разобранный JWT-токен с метаданными об истечении срока. */
export interface ParsedToken {
  raw: string;
  payload: Record<string, unknown> & { exp: number };
  expiredAt: Date;
  isExpired: boolean;
  scopes: string[];
}

// ---------------------------------------------------------------------------
// Константы – базовые пути
// ---------------------------------------------------------------------------

/** Префикс приёма данных бэкенда Evirma. */
const EVIRMA_DATA_PATH = "/v1/data";

/** Префикс рекламы WB CMP (проксируется через evirma.ru). */
const WB_CMP_ADVERT_V5_PATH = "/v5";

/** Префикс полной статистики WB CMP. */
const WB_CMP_FULLSTAT_V3_PATH = "/v3/fullstat";

/** Префикс сущности рекламы WB CMP. */
const WB_CMP_ADVERT_V1_PATH = "/v1/advert";

/** WB Advertising API – базовый URL. */
export const WB_ADVERT_API_BASE_URL = "https://advert-api.wildberries.ru/adv";

/** WB Advertising API – префикс статистики ключевых слов. */
const WB_ADVERT_KEYWORDS_STATS_PATH = "/v0/stats/keywords";

/** WB Advertising API – префикс stat words. */
const WB_ADVERT_STAT_V1_PATH = "/v1/stat";

/** WB Advertising API – префикс автоматической кампании. */
const WB_ADVERT_AUTO_V1_PATH = "/v1/auto";

/** WB Advertising API – префикс автоматической кампании v2. */
const WB_ADVERT_AUTO_V2_PATH = "/v2/auto";

/** WB Advertising API – префикс поисковой кампании. */
const WB_ADVERT_SEARCH_V1_PATH = "/v1/search";

/** Префикс данных WB CDN. */
const WB_CDN_DATA_PATH = "/vol0/data";

/** Базовый URL корзины WB CDN. */
const WB_CDN_BASKET_BASE_URL = "https://cdn.wbbasket.ru/api/v3";

/** Префикс авторизации Evirma. */
const EVIRMA_AUTH_PATH = "/v1/auth";

/** Префикс данных Evirma (v1 – управление токенами). */
const EVIRMA_V1_PATH = "/v1";

// ---------------------------------------------------------------------------
// Объекты API-сервисов
//
// Каждый объект группирует связанные вызовы эндпоинтов. В оригинальном коде это были
// тонкие обёртки над общим HTTP-клиентом (`Y` для POST на evirma, `J` для
// прокси CMP, `T` для WB Advertising API, `Ge` для GET CDN).
// ---------------------------------------------------------------------------

/**
 * API сбора данных Evirma – отправляет статистику ключевых слов обратно на evirma.ru
 * для собственных аналитических дашбордов расширения.
 */
export const evirmaDataApi = {
  /**
   * POST /v1/data/kct – отправить строки данных CTR ключевых слов.
   *
   * Аутентификация с access-токеном + данными пользователя.
   */
  sendKeywordsCtrData(data: KeywordCtrDataItem[]) {
    return {
      method: "POST" as const,
      url: `${EVIRMA_DATA_PATH}/kct`,
      data,
      authenticate: { withAccessToken: true, withUserData: true },
    };
  },

  /**
   * POST /v1/data/kmd/save – сохранить карту метаданных ключевых слов.
   *
   * Аутентификация с access-токеном + данными пользователя.
   */
  sendKeywordMetadataMap(data: KeywordMetadataMap) {
    return {
      method: "POST" as const,
      url: `${EVIRMA_DATA_PATH}/kmd/save`,
      data,
      authenticate: { withAccessToken: true, withUserData: true },
    };
  },
};

/**
 * Управление "plus" (фиксированными фразами) WB CMP – проксируется через evirma.ru.
 */
export const wbCmpPlusApi = {
  /**
   * PUT /v5/set-plus – переключить фиксированные фразы для кампании.
   *
   * Ограничение частоты: 1 запрос каждые 2 секунды.
   * Аутентификация с ID поставщика + access-токеном.
   */
  setPlus(advertId: number | string, plus: string[], fixed: boolean) {
    return {
      method: "PUT" as const,
      url: `${WB_CMP_ADVERT_V5_PATH}/set-plus`,
      data: { advert_id: advertId.toString(), plus, fixed },
      queue: { limit: 1, period: 2000 },
      authenticate: { withSupplierId: true, withAccessToken: true },
    };
  },
};

/**
 * API полной статистики WB CMP – возвращает бинарные (protobuf/excel) дампы статистики.
 */
export const wbCmpFullStatApi = {
  /**
   * GET /v3/fullstat – скачать полную статистику кампании.
   *
   * Возвращает ArrayBuffer (бинарные данные).
   * Ограничение частоты: 1 запрос/сек, кэширование на 10 минут.
   * Аутентификация с ID поставщика + access-токеном.
   */
  getStats({ interval, appType, id }: FullStatParams) {
    return {
      method: "GET" as const,
      url: WB_CMP_FULLSTAT_V3_PATH,
      responseType: "arrayBuffer" as const,
      params: {
        advertID: id,
        appType,
        from: interval.begin,
        to: interval.end,
      },
      queue: { limit: 1, period: 1000 },
      cache: { expiredAt: "+10m" },
      authenticate: { withSupplierId: true, withAccessToken: true },
    };
  },
};

/**
 * Управление пресетами рекламы WB CMP (исключения/список запросов).
 */
export const wbCmpAdvertPresetApi = {
  /**
   * PUT /v1/advert/:id/preset/minus – пометить ключевые слова как исключённые для кампании.
   *
   * Аутентификация с ID поставщика + access-токеном.
   */
  setExcluded(
    advertId: number,
    params: PresetMinusParams,
  ) {
    const { nmId, isExcluded, normQueries } = params;
    return {
      method: "PUT" as const,
      url: `${WB_CMP_ADVERT_V1_PATH}/${advertId}/preset/minus`,
      data: { is_excluded: isExcluded, nm_id: nmId, norm_queries: normQueries },
      authenticate: { withSupplierId: true, withAccessToken: true },
    };
  },

  /**
   * GET /v1/advert/:id/preset-info – постраничный список ключевых слов для кампании.
   *
   * Аутентификация с ID поставщика + access-токеном.
   */
  getQueryList(
    advertId: number,
    params: PresetQueryListParams,
  ) {
    const {
      pageSize = 20,
      pageNumber = 1,
      filterQuery = "",
      from,
      to,
      sortDirection = "descend",
      nmId,
      calcTotal = true,
      calcPages = true,
    } = params;

    return {
      method: "GET" as const,
      url: `${WB_CMP_ADVERT_V1_PATH}/${advertId}/preset-info`,
      params: {
        page_size: pageSize,
        page_number: pageNumber,
        filter_query: filterQuery,
        from,
        to,
        sort_direction: sortDirection,
        nm_id: nmId,
        calc_pages: calcPages,
        calc_total: calcTotal,
      },
      authenticate: { withSupplierId: true, withAccessToken: true },
    };
  },
};

/**
 * WB Advertising API – статистика ключевых слов (advert-api.wildberries.ru).
 *
 * Запросы идут напрямую на WB, аутентификация с API-токеном.
 */
export const wbAdvertKeywordsStatsApi = {
  /**
   * GET /v0/stats/keywords – посуточная статистика ключевых слов для кампании.
   *
   * Ограничение частоты: 4 запроса/сек с всплеском до 4.
   * Аутентификация с API-токеном.
   */
  getKeywordsStats({ id, interval }: { id: number; interval: DateInterval }) {
    return {
      method: "GET" as const,
      url: WB_ADVERT_KEYWORDS_STATS_PATH,
      queue: { limit: 4, period: 1000, burst: 4 },
      params: { advert_id: id, from: interval.begin, to: interval.end },
      authenticate: { withApiToken: true },
    };
  },
};

/**
 * WB Advertising API – stat words (поисковые/каталожные кампании).
 */
export const wbAdvertStatWordsApi = {
  /**
   * GET /v1/stat/words – получить все записи ключевых слов для кампании.
   *
   * Аутентификация с API-токеном.
   */
  getWords(campaignId: number): object {
    return {
      method: "GET" as const,
      url: `${WB_ADVERT_STAT_V1_PATH}/words`,
      params: { id: campaignId },
      authenticate: { withApiToken: true },
    };
  },
};

/**
 * WB Advertising API – управление исключениями автоматических кампаний.
 */
export const wbAdvertAutoApi = {
  /**
   * POST /v1/auto/set-excluded – обновить исключённые ключевые слова для автокампании.
   *
   * Аутентификация с API-токеном.
   */
  setExcluded(campaignId: number, excluded: string[]) {
    return {
      method: "POST" as const,
      url: `${WB_ADVERT_AUTO_V1_PATH}/set-excluded`,
      params: { id: campaignId },
      data: { excluded },
      authenticate: { withApiToken: true },
    };
  },
};

/**
 * WB Advertising API – stat words автокампании v2.
 */
export const wbAdvertAutoV2Api = {
  /**
   * GET /v2/auto/stat-words – получить записи ключевых слов на основе кластеров.
   *
   * Аутентификация с API-токеном.
   */
  getStatWords(campaignId: number) {
    return {
      method: "GET" as const,
      url: `${WB_ADVERT_AUTO_V2_PATH}/stat-words`,
      params: { id: campaignId },
      authenticate: { withApiToken: true },
    };
  },
};

/**
 * WB Advertising API – управление поисковыми/каталожными кампаниями.
 */
export const wbAdvertSearchApi = {
  /**
   * POST /v1/search/set-excluded – обновить исключённые ключевые слова.
   *
   * Аутентификация с API-токеном.
   */
  setExcluded(campaignId: number, excluded: string[]) {
    return {
      method: "POST" as const,
      url: `${WB_ADVERT_SEARCH_V1_PATH}/set-excluded`,
      params: { id: campaignId },
      data: { excluded },
      authenticate: { withApiToken: true },
    };
  },

  /**
   * POST /v1/search/set-plus – обновить фиксированные (plus) ключевые слова.
   *
   * Аутентификация с API-токеном.
   */
  setPlus(campaignId: number, plus: string[]) {
    return {
      method: "POST" as const,
      url: `${WB_ADVERT_SEARCH_V1_PATH}/set-plus`,
      params: { id: campaignId },
      data: { pluse: plus },
      authenticate: { withApiToken: true },
    };
  },

  /**
   * GET /v1/search/set-plus – включить/отключить фиксированные ключевые слова для кампании.
   *
   * Аутентификация с API-токеном.
   */
  enablePlus(campaignId: number, fixed: boolean) {
    return {
      method: "GET" as const,
      url: `${WB_ADVERT_SEARCH_V1_PATH}/set-plus`,
      params: { id: campaignId, fixed: fixed ? "true" : "false" },
      authenticate: { withApiToken: true },
    };
  },
};

/**
 * WB CDN – главное меню и медиамаршруты.
 */
export const wbCdnApi = {
  /**
   * GET /vol0/data/main-menu-ru-ru-v3.json – структура главного меню на русском языке.
   *
   * Ограничение частоты: 1 запрос/сек, кэширование на 24 часа.
   */
  getMainMenu() {
    return {
      method: "GET" as const,
      url: `${WB_CDN_DATA_PATH}/main-menu-ru-ru-v3.json`,
      queue: { limit: 1, period: 1000 },
      cache: { expiredAt: "+24h" },
    };
  },

  /**
   * GET https://cdn.wbbasket.ru/api/v3/upstreams – определение маршрутов медиа-CDN.
   *
   * Ограничение частоты: 1 запрос/сек, кэширование на 24 часа.
   * Ключ кэша отбрасывает временную метку для дедупликации.
   */
  getMediaRoutes() {
    return {
      method: "GET" as const,
      basePath: WB_CDN_BASKET_BASE_URL,
      url: "/upstreams",
      queue: { limit: 1, period: 1000 },
      params: { _t: new Date().valueOf() },
      cache: {
        key: ({ defaultKey }: { defaultKey: string }) =>
          defaultKey.split("_").slice(0, 3).join("_"),
        expiredAt: "+24h",
      },
    };
  },
};

/**
 * Управление API-токенами Evirma (проверка и сохранение API-токенов поставщиков).
 */
export const evirmaApiTokenApi = {
  /**
   * POST /v1/data/ptkc – проверить наличие API-токена для поставщика.
   *
   * Аутентификация с access-токеном + данными пользователя.
   */
  check({ supplier }: ApiTokenCheckRequest) {
    return {
      method: "POST" as const,
      url: `${EVIRMA_V1_PATH}/data/ptkc`,
      data: { s: supplier },
      authenticate: { withAccessToken: true, withUserData: true },
    };
  },

  /**
   * POST /v1/data/ptki – сохранить/импортировать API-токен для поставщика.
   *
   * Аутентификация с access-токеном + данными пользователя.
   */
  save({ token, supplier }: ApiTokenSaveRequest) {
    return {
      method: "POST" as const,
      url: `${EVIRMA_V1_PATH}/data/ptki`,
      data: { t: token, s: supplier },
      authenticate: { withAccessToken: true, withUserData: true },
    };
  },
};

/**
 * API синхронизации авторизации Evirma – синхронизирует данные продавцов/пользователей с бэкендом.
 */
export const evirmaAuthSyncApi = {
  /**
   * POST /v1/auth/ext/sync – отправить список продавцов на evirma.ru для синхронизации.
   *
   * Аутентификация с access-токеном + данными пользователя.
   */
  save(sellers: AuthSyncSellerPayload[]) {
    return {
      method: "POST" as const,
      url: `${EVIRMA_AUTH_PATH}/ext/sync`,
      data: { sellers },
      authenticate: { withAccessToken: true, withUserData: true },
    };
  },
};

/**
 * JSON-RPC эндпоинт портала поставщиков WB – получает расширенную информацию о поставщике,
 * включая список пользователей, привязанных к аккаунту продавца.
 */
export const wbSupplierPortalApi = {
  /**
   * POST /suppliers/suppliers-portal-core/suppliers/getExtendedSupplier
   *
   * Использует формат JSON-RPC 2.0. Аутентификация с access-токеном.
   * Учётные данные (cookies) включены.
   */
  getExtendedSupplier(supplierId: string): object {
    return {
      method: "POST" as const,
      url: "/suppliers/suppliers-portal-core/suppliers/getExtendedSupplier",
      data: {
        jsonrpc: "2.0",
        id: "json-rpc_64",
        params: { supplierID: supplierId },
      },
      credentials: "include",
      authenticate: { withAccessToken: true },
    };
  },
};

// ---------------------------------------------------------------------------
// HTTP-адаптер WB Advertising API
//
// В оригинальном коде создавался кастомный HTTP-адаптер для вызовов на
// advert-api.wildberries.ru. Он вставлял заголовок `Authorization` с
// WB API-токеном продавца и применял общий трансформатор ошибок.
// ---------------------------------------------------------------------------

/**
 * Перехватчик запросов, добавляющий WB API-токен в заголовок Authorization,
 * если установлен `authenticate.withApiToken`.
 */
export const wbAdvertApiAuthInterceptor = {
  async onRequest(
    request: { headers: HeadersInit; authenticate?: AuthenticateOptions } & Record<string, unknown>,
  ) {
    const headers = new Headers(request.headers);
    if (request.authenticate?.withApiToken) {
      // В оригинальном коде здесь вызывался `_t()`, который получал WB API-токен
      // из хранилища. Токен должен передаваться вызывающим кодом.
      // headers.set("Authorization", await resolveApiToken());
    }
    return { ...request, headers };
  },
};

// ---------------------------------------------------------------------------
// Вспомогательная функция разбора токена
// ---------------------------------------------------------------------------

/**
 * Разобрать строку сырого JWT в структурированный объект {@link ParsedToken}.
 *
 * Возвращает `undefined`, если токен отсутствует или не может быть декодирован.
 */
export function parseToken(raw: string): ParsedToken | undefined {
  try {
    if (!raw) return undefined;

    // `decodeJwtPayload` был импортирован из модуля утилит авторизации.
    // Встроенное минимальное base64url-декодирование сегмента полезной нагрузки JWT.
    const parts = raw.split(".");
    if (parts.length !== 3) return undefined;

    const payloadJson = atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"));
    const payload = JSON.parse(payloadJson) as Record<string, unknown> & { exp: number };

    const expiredAt = new Date(payload.exp * 1000);
    const isExpired = new Date() > expiredAt;

    return {
      raw,
      payload,
      expiredAt,
      isExpired,
      scopes: extractScopes(payload),
    };
  } catch {
    return undefined;
  }
}

/** Извлечь строки scope из полезной нагрузки JWT (деталь реализации). */
function extractScopes(payload: Record<string, unknown>): string[] {
  // В оригинале использовалась `ss(payload)` – вероятно, читает claim `scope` или `scopes`.
  const raw = payload.scope ?? payload.scopes;
  if (typeof raw === "string") return raw.split(" ");
  if (Array.isArray(raw)) return raw.map(String);
  return [];
}

// ---------------------------------------------------------------------------
// Вспомогательные функции маскирования (для отображения с защитой приватности)
// ---------------------------------------------------------------------------

/**
 * Замаскировать email-адрес для отображения, например "j***n@example.com".
 */
export function maskEmail(email: string): string {
  if (!email || !email.includes("@")) return email;
  const [local, domain] = email.split("@");
  if (!local || !domain || local.length < 2) return email;
  const first = local[0];
  const last = local[local.length - 1];
  const maskedLength = local.length - 2;
  return `${first}${"*".repeat(maskedLength)}${last}@${domain}`;
}

/**
 * Замаскировать номер телефона для отображения, например "+7 9** *** **45".
 */
export function maskPhone(phone: string): string {
  if (!phone || phone.length < 9) return phone;
  const prefix = phone.slice(0, 4);
  const suffix = phone.slice(-4);
  return `${prefix}***${suffix}`;
}

// ---------------------------------------------------------------------------
// Вспомогательные функции маппинга поставщиков
// ---------------------------------------------------------------------------

/** Преобразовать сущность поставщика в формат передачи для auth-sync. */
export function mapSupplierToSyncPayload(supplier: {
  id: string;
  name: string;
  oldId: string;
}): Omit<AuthSyncSellerPayload, "users"> {
  return {
    wb_seller_id: supplier.id,
    name: supplier.name,
    wb_seller_old_id: supplier.oldId,
  };
}

/** Преобразовать сущность пользователя в формат передачи для auth-sync. */
export function mapUserToSyncPayload(
  user: {
    id: string;
    phone: string;
    email: string;
    firstName: string;
    secondName: string;
    patronymic: string;
    me?: boolean;
  },
): AuthSyncUserPayload {
  return {
    phone: user.me ? maskPhone(user.phone) : user.phone,
    email: user.me ? maskEmail(user.email) : user.email,
    wb_user_id: user.id,
    first_name: user.firstName,
    second_name: user.secondName,
    patronymic: user.patronymic,
  };
}

/**
 * Найти поставщика по UUID в списке поставщиков.
 * Выбрасывает исключение, если не найден.
 */
export function findSupplierByUuid(
  uuid: string,
  suppliers: Array<{ id: string }>,
): { id: string } {
  const supplier = suppliers.find((s) => s.id === uuid);
  if (!supplier) {
    throw new Error(
      `Supplier not found: uuid=${uuid}, available=${suppliers.length}`,
    );
  }
  return supplier;
}
