/**
 * Evirma API Client
 *
 * Обеспечивает всё взаимодействие с бэкендом evirma.ru:
 * - Аутентификация (вход/выход через Telegram, управление токенами)
 * - Получение информации о пользователе
 * - Загрузка правил обработки ошибок
 * - Поиск кластеров/ключевых слов
 * - Получение данных WB-пользователя (userId, supplierId) из cookies/localStorage
 *
 * Source: DB-IGGvy.js (deobfuscated)
 */

import { createExtensionStorage } from '@/shared/lib/extension-storage';
import { getDeviceId } from '@/shared/lib/device-id';
import { getCookie } from '@/shared/lib/cookies';
import {
  createRequestAdapter,
  composeMiddleware,
  withRetry,
  withAuth,
  withQueue,
  type RequestConfig,
  type RequestResponse,
} from '@/shared/lib/request';

// ---------------------------------------------------------------------------
// Константы
// ---------------------------------------------------------------------------

export const EVIRMA_API_BASE_URL = 'https://evirma.ru/api';
export const EVIRMA_ORIGIN = 'https://evirma.ru';
export const EVIRMA_MY_ACCOUNT_URL = 'https://evirma.ru/my';

const AUTH_ENDPOINT = '/v1/auth';
const ERROR_RULES_ENDPOINT = '/v1/error-rules.json';
const CLUSTER_ENDPOINT = '/v1/cluster';

const ACCESS_TOKEN_STORAGE_KEY = 'access-token';
const EXTENSION_STORAGE_DATA_KEY = 'data';
const SUPPLIER_ID_COOKIE_KEY = 'x-supplier-id-external';

const WB_CMP_ORIGIN = 'https://cmp.wildberries.ru';
const WB_SELLER_ORIGIN = 'https://cmp.wildberries.ru';

// ---------------------------------------------------------------------------
// Интерфейсы
// ---------------------------------------------------------------------------

/** Настройки аутентификации, прикрепляемые к запросам для указания передаваемых учётных данных. */
export interface AuthenticateOptions {
  /** Включить access-токен evirma в заголовок `Authorization: Bearer <token>`. */
  withAccessToken?: boolean;
  /** Включить заголовки с данными WB-пользователя (Evirma-Wb-UserId, Evirma-Wb-SellerId). */
  withUserData?: boolean;
}

/** Конфигурация констант evirma API. */
export interface EvirmaConfig {
  localStorageKey: { accessToken: string };
  extensionStorageDataKey: string;
  cookieKey: { supplierId: string };
  origin: {
    userData: {
      cmp: string;
      seller: string;
    };
  };
}

/** Полезная нагрузка JWT из access-токена evirma. */
export interface EvirmaJwtPayload {
  user?: number;
  [key: string]: unknown;
}

/** Данные WB-пользователя, извлечённые из cookies / localStorage. */
export interface WildberriesUserData {
  userId: number | undefined;
  supplierId: string | undefined;
}

/** Ответ на GET /v1/auth/ext/userinfo */
export interface UserInfoResponse {
  user: EvirmaUser;
  token: string;
}

/** Объект пользователя evirma, возвращаемый бэкендом. */
export interface EvirmaUser {
  email?: string;
  isSubscribedToMax?: boolean;
  isSubscribedToTelegramBot?: boolean;
  [key: string]: unknown;
}

/** Ответ на POST /v1/auth/ext/url — возвращает ссылку для аутентификации через Telegram. */
export interface AuthLinkResponse {
  url?: string;
  token?: string;
  [key: string]: unknown;
}

/** Ответ на GET /v1/auth/ext/check/:token */
export interface AuthCheckResponse {
  confirmed: boolean;
  [key: string]: unknown;
}

/** Правило репортинга ошибок, загружаемое из /v1/error-rules.json */
export interface ErrorRule {
  name: string;
  allow: boolean;
}

/** Параметры запроса поиска по кластерам. */
export interface ClusterSearchParams {
  query: string;
  [key: string]: unknown;
}

/** Структура данных частотности, возвращаемая в ответах кластеров. */
export interface FrequencyData {
  monthly: { value?: number };
  weekly: { value?: number; trend?: number };
  daily: { value?: number };
  year: { value?: number };
}

/** Запись ключевого слова кластера (сырая форма ответа API). */
export interface RawClusterKeyword {
  keyword: string;
  freq_history_weekly?: number[];
  freq_history_monthly?: number[];
  growth_rate?: number;
  freq?: { monthly?: number; weekly?: number; weekly_trend?: number };
  freq365?: number;
  cluster?: { freq_syn?: Record<string, number>; freq_common?: Record<string, number> };
  freq_syn?: number;
  keyword_freq365?: number;
  product_count?: number;
  subjects?: number[];
  conv?: { cro_m?: number; cart_conv_m?: number; order_conv_m?: number };
}

/** Сырой ответ поиска по кластерам. */
export interface ClusterSearchResponse {
  clusters: RawClusterKeyword[];
  subjects: Record<number, string>;
}

/** Разобранное ключевое слово кластера для отображения в UI. */
export interface ClusterKeyword {
  keyword: string;
  words: Array<{ word: string; stem?: string }>;
  freqHistoryWeekly?: number[];
  freqHistoryMonthly?: number[];
  growthRate?: number;
  subject?: string;
  productCount?: number;
  freq: FrequencyData;
  competition?: number;
  cro?: number;
  cartConv?: number;
  orderConv?: number;
  orders: Record<string, { value?: number }>;
}

// ---------------------------------------------------------------------------
// Конфигурация
// ---------------------------------------------------------------------------

export const evirmaConfig: EvirmaConfig = {
  localStorageKey: { accessToken: ACCESS_TOKEN_STORAGE_KEY },
  extensionStorageDataKey: EXTENSION_STORAGE_DATA_KEY,
  cookieKey: { supplierId: SUPPLIER_ID_COOKIE_KEY },
  origin: {
    userData: {
      cmp: WB_CMP_ORIGIN,
      seller: WB_SELLER_ORIGIN,
    },
  },
};

// ---------------------------------------------------------------------------
// Хранилище токенов (хранилище уровня расширения, общее для всех контент-скриптов)
// ---------------------------------------------------------------------------

const evirmaTokenStorage = createExtensionStorage<string>({
  keyPrefix: 'request/evirma-api',
  type: 'local',
});

const evirmaUserDataStorage = createExtensionStorage<WildberriesUserData>({
  keyPrefix: 'request/evirma-api',
  type: 'local',
});

let cachedAccessToken: string | undefined;

/** Получить сохранённый access-токен evirma. */
export async function getAccessToken(): Promise<string | undefined> {
  if (cachedAccessToken === undefined) {
    cachedAccessToken = await evirmaTokenStorage.get({ key: ACCESS_TOKEN_STORAGE_KEY });
  }
  return cachedAccessToken;
}

/** Сохранить новый access-токен evirma. */
export async function setAccessToken(token: string): Promise<void> {
  await evirmaTokenStorage.set({ key: ACCESS_TOKEN_STORAGE_KEY, value: token });
  cachedAccessToken = token;
}

/** Удалить сохранённый access-токен evirma (выход из системы). */
export async function clearAccessToken(): Promise<void> {
  await evirmaTokenStorage.remove(ACCESS_TOKEN_STORAGE_KEY);
  cachedAccessToken = undefined;
}

// ---------------------------------------------------------------------------
// Вспомогательные функции для JWT
// ---------------------------------------------------------------------------

/** Декодировать JWT и вернуть его полезную нагрузку. */
export function decodeJwt(token: string): EvirmaJwtPayload {
  try {
    return JSON.parse(atob(token.split('.')[1]));
  } catch {
    throw new Error("Can't parse JWT token");
  }
}

// ---------------------------------------------------------------------------
// Получение данных WB-пользователя
// ---------------------------------------------------------------------------

/** Прочитать WB access-токен из localStorage (доступно на cmp.wildberries.ru). */
function getLocalAccessToken(): string | undefined {
  return localStorage.getItem(evirmaConfig.localStorageKey.accessToken) || undefined;
}

/** Прочитать WB supplier-id из cookies. */
function getLocalSupplierId(): string | undefined {
  return getCookie(evirmaConfig.cookieKey.supplierId) || undefined;
}

/** Собрать объект WildberriesUserData из локально доступных источников. */
export function getWildberriesUserData(): WildberriesUserData {
  const accessToken = getLocalAccessToken();
  const payload = accessToken ? decodeJwt(accessToken) : undefined;
  return {
    userId: payload?.user as number | undefined,
    supplierId: getLocalSupplierId(),
  };
}

const isOnCmpOrigin =
  typeof window !== 'undefined' &&
  (window.origin === evirmaConfig.origin.userData.cmp ||
    window.origin === evirmaConfig.origin.userData.seller);

let cachedUserData: WildberriesUserData | undefined;

/**
 * Получает данные WB-пользователя. На CMP-источнике читает localStorage/cookies напрямую.
 * С других источников запрашивает данные у CMP-фрейма через канал сообщений.
 */
export async function resolveWildberriesUserData(): Promise<WildberriesUserData | undefined> {
  if (cachedUserData === undefined && isOnCmpOrigin) {
    cachedUserData = getWildberriesUserData();
    await evirmaUserDataStorage.set({
      key: EXTENSION_STORAGE_DATA_KEY,
      value: cachedUserData,
    });
    return cachedUserData;
  }

  if (cachedUserData === undefined) {
    cachedUserData = await evirmaUserDataStorage.get({ key: EXTENSION_STORAGE_DATA_KEY });
  }

  // В реальном расширении третий запасной вариант использует межсайтовый канал сообщений
  // (dn.exec("wb/getUserData", undefined, { origin: WB_CMP_ORIGIN })) для запроса данных
  // у контент-скрипта CMP. Эта часть зависит от инфраструктуры сообщений.

  return cachedUserData;
}

// ---------------------------------------------------------------------------
// Адаптер запросов evirma (цепочка middleware)
// ---------------------------------------------------------------------------

export interface EvirmaRequestConfig extends RequestConfig {
  /** Нужно ли автоматически разворачивать `.result` / `.data` из тела ответа. */
  rawResponse?: boolean;
  authenticate?: AuthenticateOptions;
  origin?: string;
}

/**
 * Middleware аутентификации для адаптера evirma API.
 *
 * - Добавляет `Authorization: Bearer <token>` при установленном `withAccessToken`.
 * - Добавляет `Evirma-Wb-UserId` и `Evirma-Wb-SellerId` при установленном `withUserData`.
 */
const evirmaAuthMiddleware = {
  async onRequest(config: EvirmaRequestConfig): Promise<EvirmaRequestConfig> {
    const headers = new Headers(config.headers);

    if (config.authenticate?.withAccessToken) {
      const token = await getAccessToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    }

    if (config.authenticate?.withUserData) {
      const userData = await resolveWildberriesUserData();
      if (userData?.userId) {
        headers.set('Evirma-Wb-UserId', userData.userId.toString());
      }
      if (userData?.supplierId) {
        headers.set('Evirma-Wb-SellerId', userData.supplierId);
      }
    }

    return { ...config, headers };
  },
};

/**
 * Низкоуровневый HTTP-клиент evirma. Создаётся путём компоновки middleware:
 *   retry -> auth(evirmaAuthMiddleware) -> queue
 *
 * Базовый путь по умолчанию: https://evirma.ru/api
 * Тип ответа: JSON
 */
const evirmaHttpClient = createRequestAdapter({
  middleware: composeMiddleware([withRetry, withAuth(evirmaAuthMiddleware), withQueue]),
  defaultConfig: {
    basePath: EVIRMA_API_BASE_URL,
    responseType: 'json',
  },
});

/**
 * Высокоуровневая функция запроса к evirma API.
 *
 * Добавляет стандартные заголовки (X-Request-Id, Evirma-Wb-DeviceId) и автоматически
 * разворачивает `response.data.result ?? response.data.data`, если не установлен `rawResponse`.
 */
export async function evirmaRequest<T = unknown>(config: EvirmaRequestConfig): Promise<T> {
  const { rawResponse, ...requestConfig } = config;

  const headers = new Headers(requestConfig.headers);
  headers.set('X-Request-Id', globalThis.crypto.randomUUID());

  const deviceId = await getDeviceId();
  headers.set('Evirma-Wb-DeviceId', deviceId);

  const { data } = await evirmaHttpClient({
    ...requestConfig,
    headers,
    transform: {
      response: (response: RequestResponse) => {
        if (!rawResponse) {
          response.data = response.data.result || response.data.data;
        }
        return response;
      },
      ...(requestConfig.transform || {}),
    },
  });

  return data as T;
}

// ---------------------------------------------------------------------------
// Auth API  (/v1/auth)
// ---------------------------------------------------------------------------

/**
 * Запросить ссылку для аутентификации через Telegram.
 * POST /v1/auth/ext/url
 *
 * Полученный URL нужно открыть в новой вкладке, чтобы пользователь
 * выполнил вход через Telegram-бота Evirma.
 */
export function getAuthLink(): Promise<AuthLinkResponse> {
  return evirmaRequest<AuthLinkResponse>({
    method: 'POST',
    url: `${AUTH_ENDPOINT}/ext/url`,
    authenticate: { withUserData: true },
  });
}

/**
 * Проверить, подтвердил ли пользователь аутентификацию по заданному токену.
 * GET /v1/auth/ext/check/:token
 *
 * Опрашивается после открытия ссылки Telegram-авторизации до тех пор, пока
 * `confirmed === true` или не истечёт таймаут (по умолчанию 30 минут).
 */
export function getAuthCheck(token: string): Promise<AuthCheckResponse> {
  return evirmaRequest<AuthCheckResponse>({
    method: 'GET',
    url: `${AUTH_ENDPOINT}/ext/check/${token}`,
    credentials: 'include',
    authenticate: { withUserData: true },
    origin: EVIRMA_ORIGIN,
  });
}

/**
 * Получить информацию профиля аутентифицированного пользователя.
 * GET /v1/auth/ext/userinfo
 *
 * Возвращает объект пользователя и свежий access-токен.
 */
export function getUserInfo(): Promise<UserInfoResponse> {
  return evirmaRequest<UserInfoResponse>({
    method: 'GET',
    url: `${AUTH_ENDPOINT}/ext/userinfo`,
    credentials: 'include',
    authenticate: { withUserData: true },
    origin: EVIRMA_ORIGIN,
  });
}

/**
 * Выполнить выход текущего пользователя.
 * POST /v1/auth/ext/logout
 */
export function logout(): Promise<void> {
  return evirmaRequest<void>({
    method: 'POST',
    url: `${AUTH_ENDPOINT}/ext/logout`,
    credentials: 'include',
    authenticate: { withUserData: true },
    origin: EVIRMA_ORIGIN,
  });
}

/** Сгруппированное пространство имён Auth API. */
export const authApi = {
  getAuthLink,
  getAuthCheck,
  getUserInfo,
  logout,
} as const;

// ---------------------------------------------------------------------------
// API правил ошибок  (/v1/error-rules.json)
// ---------------------------------------------------------------------------

/** Правила подавления ошибок по умолчанию, встроенные в расширение. */
export const DEFAULT_ERROR_RULES: ErrorRule[] = [
  { name: 'RequestAdapterContextLostError', allow: false },
  { name: 'HandledError', allow: false },
];

/**
 * Загрузить серверные правила репортинга ошибок.
 * GET /v1/error-rules.json
 *
 * Правила определяют, какие ошибки следует репортить, а какие — молча игнорировать.
 * Ответ кэшируется на 6 часов в хранилище расширения.
 */
export function getErrorRules(): Promise<ErrorRule[]> {
  return evirmaRequest<ErrorRule[]>({
    method: 'GET',
    url: ERROR_RULES_ENDPOINT,
    rawResponse: true,
    authenticate: { withAccessToken: true, withUserData: true },
  });
}

/** Сгруппированное пространство имён API правил ошибок. */
export const errorRulesApi = {
  list: getErrorRules,
} as const;

// ---------------------------------------------------------------------------
// API поиска кластеров / ключевых слов  (/v1/cluster)
// ---------------------------------------------------------------------------

/**
 * Поиск кластеров ключевых слов.
 * GET /v1/cluster/search?query=...
 *
 * Возвращает данные частотности сгруппированных ключевых слов, количество товаров и метрики конверсии.
 */
export function searchClusters(params: ClusterSearchParams): Promise<ClusterSearchResponse> {
  return evirmaRequest<ClusterSearchResponse>({
    method: 'GET',
    url: `${CLUSTER_ENDPOINT}/search`,
    params,
    authenticate: { withAccessToken: true, withUserData: true },
  });
}

/** Сгруппированное пространство имён API кластеров. */
export const clusterApi = {
  search: searchClusters,
} as const;

// ---------------------------------------------------------------------------
// Вспомогательные функции для данных частотности
// ---------------------------------------------------------------------------

/** Округлить число с плавающей точкой до заданного количества знаков после запятой. */
export function roundToFixed(value: number, decimals: number): number {
  return parseFloat(value.toFixed(decimals));
}

/**
 * Собрать стандартный объект FrequencyData из сырых полей частотности API.
 *
 * @param freq  - Объект с полями `monthly`, `weekly`, `weekly_trend`.
 * @param year  - Годовое значение частотности (freq365).
 */
export function buildFrequencyData(
  freq?: { monthly?: number; weekly?: number; weekly_trend?: number },
  year?: number,
): FrequencyData {
  return {
    monthly: { value: freq?.monthly ?? undefined },
    weekly: { value: freq?.weekly ?? undefined, trend: freq?.weekly_trend ?? undefined },
    daily: { value: freq?.weekly ? freq.weekly / 7 : undefined },
    year: { value: year },
  };
}

/**
 * Разобрать сырое ключевое слово кластера в ClusterKeyword для отображения в UI.
 *
 * @param raw       - Сырые данные ключевого слова из API.
 * @param subjects  - Карта идентификаторов предметов к их отображаемым названиям.
 */
export function parseClusterKeyword(
  raw: RawClusterKeyword,
  subjects?: Record<number, string>,
): ClusterKeyword {
  const freq = buildFrequencyData(
    {
      monthly: raw.freq_syn,
      weekly: raw.freq?.weekly,
      weekly_trend: raw.freq?.weekly_trend,
    },
    raw.keyword_freq365,
  );

  const competition =
    raw.product_count && freq.monthly.value
      ? roundToFixed(raw.product_count / freq.monthly.value, 2)
      : undefined;

  const subjectId = raw.subjects?.[0];
  const cro = raw.conv?.cro_m || undefined;

  // Оценить количество заказов как частотность * коэффициент конверсии
  const orders: Record<string, { value?: number }> = {};
  for (const key of Object.keys(freq) as Array<keyof FrequencyData>) {
    const freqValue = (freq[key] as { value?: number }).value;
    const orderValue = cro && freqValue ? Math.round((cro / 100) * freqValue) : undefined;
    orders[key] = { value: orderValue };
  }

  return {
    keyword: raw.keyword,
    words: [], // заполняется утилитой разбивки слов (su) в вызывающем коде
    freqHistoryWeekly: raw.freq_history_weekly,
    freqHistoryMonthly: raw.freq_history_monthly,
    growthRate: raw.growth_rate,
    subject: subjectId !== undefined ? subjects?.[subjectId] : undefined,
    productCount: raw.product_count,
    freq,
    competition,
    cro,
    cartConv: raw.conv?.cart_conv_m || undefined,
    orderConv: raw.conv?.order_conv_m || undefined,
    orders,
  };
}

// ---------------------------------------------------------------------------
// Вспомогательные функции процесса авторизации (для интеграции с saga / управлением состоянием)
// ---------------------------------------------------------------------------

/**
 * Константы полного процесса входа, используемые auth-сагой.
 */
export const AUTH_FLOW_CONFIG = {
  modelName: 'feature/evirma-user-login',
  maxView: 30,
  retry: {
    /** Начальная задержка между опросами проверки авторизации (3 секунды). */
    delay: 3_000,
    /** Максимальное суммарное время ожидания до отказа (30 минут). */
    delayMax: 1_800_000,
  },
  loading: {
    loadLogin: 'feature/evirma-user-login/loadLogin',
    loadCheck: 'feature/evirma-user-login/loadCheck',
    loadLogout: 'feature/evirma-user-login/loadLogout',
    loadUserInfo: 'feature/evirma-user-login/loadUserInfo',
    loadCheckUserInfo: 'feature/evirma-user-login/loadCheckUserInfo',
  },
  analytics: {
    noTg: 'feature/evirma-user-login/no-tg',
  },
  /** URL Telegram-группы для пользователей без Telegram. */
  urlTgMaxEvirmaJoin: 'https://t.me/+19QtjcQwF4gxMmYy',
} as const;

/**
 * Константы фичи информации о пользователе.
 */
export const USER_INFO_CONFIG = {
  modelName: 'feature/evirma-user-info',
  myAccountURL: EVIRMA_MY_ACCOUNT_URL,
} as const;

/**
 * Константы модели данных пользователя.
 */
export const USER_MODEL_CONFIG = {
  modelName: 'user',
  storage: { key: 'cache' },
} as const;

/**
 * Константы модели правил ошибок.
 */
export const ERROR_RULES_CONFIG = {
  modelName: 'error-rules',
  storage: {
    expiredAt: '+6h',
    key: 'cache',
  },
  defaultRules: DEFAULT_ERROR_RULES,
} as const;

// ---------------------------------------------------------------------------
// Определение установленных расширений
// ---------------------------------------------------------------------------

export interface ExtensionDetectEntry {
  name: string;
  asset: string;
}

export interface ExtensionDetectResult {
  name: string;
  isInstall: boolean;
}

/**
 * Список расширений конкурентов, определяемых приложением.
 * - "nr" = некоторое расширение (blkidjnfpdkelkkelhlongdbiiabfojn)
 * - "mk" = некоторое расширение (hgldjkalfmhnlaldjageiphbhfacieip)
 * - "mg" = некоторое расширение (hcamomjnbljieinbgbmgbimfpchjhfna)
 */
export const COMPETITOR_EXTENSIONS: ExtensionDetectEntry[] = [
  { name: 'nr', asset: 'chrome-extension://blkidjnfpdkelkkelhlongdbiiabfojn/js/inject.js' },
  { name: 'mk', asset: 'chrome-extension://hgldjkalfmhnlaldjageiphbhfacieip/intercepter.js' },
  { name: 'mg', asset: 'chrome-extension://hcamomjnbljieinbgbmgbimfpchjhfna/assets/icons/icon.png' },
];

/**
 * Определить, какие расширения конкурентов установлены, выполняя HEAD-запросы
 * к известным URL их ресурсов.
 */
export async function detectInstalledExtensions(
  entries: ExtensionDetectEntry[],
): Promise<ExtensionDetectResult[]> {
  const check = async (url: string): Promise<boolean> => {
    try {
      await fetch(url, { method: 'HEAD' });
      return true;
    } catch {
      return false;
    }
  };

  return Promise.all(
    entries.map(async ({ asset, name }) => ({
      name,
      isInstall: await check(asset),
    })),
  );
}

/**
 * Отфильтровать результаты обнаружения, оставив только имена установленных расширений.
 */
export function getInstalledExtensionNames(results: ExtensionDetectResult[]): string[] {
  return results.filter((r) => r.isInstall).map((r) => r.name);
}

// ---------------------------------------------------------------------------
// Очистка cookies при ошибке «заголовок слишком большой»
// ---------------------------------------------------------------------------

interface CookieToRemove {
  name: string;
  domain: string;
}

/**
 * Cookies, которые могут вызывать ошибки «заголовок слишком большой» при установленном
 * расширении конкурента neuromarket. Удаляются, когда расширение "nr"
 * *не* обнаружено (пользователь удалил расширение, но cookies остались).
 */
export function getHeaderTooLargeCookies(): CookieToRemove[] {
  const domain =
    typeof window !== 'undefined'
      ? window.location.host.replace('www', '')
      : '';

  return [
    { name: 'neuromarket-token', domain },
    { name: 'neuromarket-xpow-data', domain },
  ];
}
