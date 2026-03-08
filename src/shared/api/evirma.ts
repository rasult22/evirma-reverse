/**
 * Evirma API Client
 *
 * Handles all communication with the evirma.ru backend:
 * - Authentication (Telegram-based login/logout, token management)
 * - User info retrieval
 * - Error rules fetching
 * - Cluster/keyword search
 * - WB user-data resolution (userId, supplierId) from cookies/localStorage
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
// Constants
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
// Interfaces
// ---------------------------------------------------------------------------

/** Authentication config attached to requests to indicate what credentials to include. */
export interface AuthenticateOptions {
  /** Include the evirma access token as `Authorization: Bearer <token>`. */
  withAccessToken?: boolean;
  /** Include WB user-data headers (Evirma-Wb-UserId, Evirma-Wb-SellerId). */
  withUserData?: boolean;
}

/** Configuration for evirma API config constants. */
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

/** JWT payload from evirma access token. */
export interface EvirmaJwtPayload {
  user?: number;
  [key: string]: unknown;
}

/** WB user-data extracted from cookies / localStorage. */
export interface WildberriesUserData {
  userId: number | undefined;
  supplierId: string | undefined;
}

/** Response from GET /v1/auth/ext/userinfo */
export interface UserInfoResponse {
  user: EvirmaUser;
  token: string;
}

/** Evirma user object returned by the backend. */
export interface EvirmaUser {
  email?: string;
  isSubscribedToMax?: boolean;
  isSubscribedToTelegramBot?: boolean;
  [key: string]: unknown;
}

/** Response from POST /v1/auth/ext/url — returns a Telegram auth link. */
export interface AuthLinkResponse {
  url?: string;
  token?: string;
  [key: string]: unknown;
}

/** Response from GET /v1/auth/ext/check/:token */
export interface AuthCheckResponse {
  confirmed: boolean;
  [key: string]: unknown;
}

/** Error reporting rule fetched from /v1/error-rules.json */
export interface ErrorRule {
  name: string;
  allow: boolean;
}

/** Cluster search request parameters. */
export interface ClusterSearchParams {
  query: string;
  [key: string]: unknown;
}

/** Frequency data structure returned in cluster responses. */
export interface FrequencyData {
  monthly: { value?: number };
  weekly: { value?: number; trend?: number };
  daily: { value?: number };
  year: { value?: number };
}

/** Cluster keyword entry (raw API response shape). */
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

/** Cluster search response (raw). */
export interface ClusterSearchResponse {
  clusters: RawClusterKeyword[];
  subjects: Record<number, string>;
}

/** Parsed cluster keyword for UI consumption. */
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
// Config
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
// Token storage  (extension-level storage, shared across content scripts)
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

/** Retrieve the stored evirma access token. */
export async function getAccessToken(): Promise<string | undefined> {
  if (cachedAccessToken === undefined) {
    cachedAccessToken = await evirmaTokenStorage.get({ key: ACCESS_TOKEN_STORAGE_KEY });
  }
  return cachedAccessToken;
}

/** Persist a new evirma access token. */
export async function setAccessToken(token: string): Promise<void> {
  await evirmaTokenStorage.set({ key: ACCESS_TOKEN_STORAGE_KEY, value: token });
  cachedAccessToken = token;
}

/** Clear the stored evirma access token (logout). */
export async function clearAccessToken(): Promise<void> {
  await evirmaTokenStorage.remove(ACCESS_TOKEN_STORAGE_KEY);
  cachedAccessToken = undefined;
}

// ---------------------------------------------------------------------------
// JWT helpers
// ---------------------------------------------------------------------------

/** Decode a JWT and return its payload. */
export function decodeJwt(token: string): EvirmaJwtPayload {
  try {
    return JSON.parse(atob(token.split('.')[1]));
  } catch {
    throw new Error("Can't parse JWT token");
  }
}

// ---------------------------------------------------------------------------
// WB user-data resolution
// ---------------------------------------------------------------------------

/** Read the WB access token from localStorage (available on cmp.wildberries.ru). */
function getLocalAccessToken(): string | undefined {
  return localStorage.getItem(evirmaConfig.localStorageKey.accessToken) || undefined;
}

/** Read the WB supplier-id from cookies. */
function getLocalSupplierId(): string | undefined {
  return getCookie(evirmaConfig.cookieKey.supplierId) || undefined;
}

/** Build a WildberriesUserData object from locally available sources. */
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
 * Resolves WB user data. On the CMP origin it reads localStorage/cookies directly.
 * From other origins it asks the CMP frame via the messaging channel.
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

  // In the real extension, a third fallback uses a cross-origin messaging channel
  // (dn.exec("wb/getUserData", undefined, { origin: WB_CMP_ORIGIN })) to ask the
  // CMP content-script for the data. That part depends on the messaging infra.

  return cachedUserData;
}

// ---------------------------------------------------------------------------
// Evirma request adapter (middleware pipeline)
// ---------------------------------------------------------------------------

export interface EvirmaRequestConfig extends RequestConfig {
  /** Whether to unwrap `.result` / `.data` from the response body automatically. */
  rawResponse?: boolean;
  authenticate?: AuthenticateOptions;
  origin?: string;
}

/**
 * Authentication middleware for the evirma API adapter.
 *
 * - Attaches `Authorization: Bearer <token>` when `withAccessToken` is set.
 * - Attaches `Evirma-Wb-UserId` and `Evirma-Wb-SellerId` when `withUserData` is set.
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
 * Low-level evirma HTTP client. Created by composing middleware:
 *   retry -> auth(evirmaAuthMiddleware) -> queue
 *
 * Default base path: https://evirma.ru/api
 * Response type: JSON
 */
const evirmaHttpClient = createRequestAdapter({
  middleware: composeMiddleware([withRetry, withAuth(evirmaAuthMiddleware), withQueue]),
  defaultConfig: {
    basePath: EVIRMA_API_BASE_URL,
    responseType: 'json',
  },
});

/**
 * High-level evirma API request function.
 *
 * Adds standard headers (X-Request-Id, Evirma-Wb-DeviceId) and automatically
 * unwraps `response.data.result ?? response.data.data` unless `rawResponse` is set.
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
 * Request a Telegram-based authentication link.
 * POST /v1/auth/ext/url
 *
 * The returned URL should be opened in a new tab for the user to authenticate
 * via the Evirma Telegram bot.
 */
export function getAuthLink(): Promise<AuthLinkResponse> {
  return evirmaRequest<AuthLinkResponse>({
    method: 'POST',
    url: `${AUTH_ENDPOINT}/ext/url`,
    authenticate: { withUserData: true },
  });
}

/**
 * Check whether the user has confirmed authentication for the given token.
 * GET /v1/auth/ext/check/:token
 *
 * This is polled after opening the Telegram auth link until `confirmed === true`
 * or the timeout (default 30 minutes) is reached.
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
 * Fetch the authenticated user's profile info.
 * GET /v1/auth/ext/userinfo
 *
 * Returns both the user object and a fresh access token.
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
 * Log the current user out.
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

/** Grouped auth API namespace. */
export const authApi = {
  getAuthLink,
  getAuthCheck,
  getUserInfo,
  logout,
} as const;

// ---------------------------------------------------------------------------
// Error rules API  (/v1/error-rules.json)
// ---------------------------------------------------------------------------

/** Default error suppression rules baked into the extension. */
export const DEFAULT_ERROR_RULES: ErrorRule[] = [
  { name: 'RequestAdapterContextLostError', allow: false },
  { name: 'HandledError', allow: false },
];

/**
 * Fetch the server-side error reporting rules.
 * GET /v1/error-rules.json
 *
 * These rules determine which errors should be reported vs. silently swallowed.
 * The response is cached for 6 hours in extension storage.
 */
export function getErrorRules(): Promise<ErrorRule[]> {
  return evirmaRequest<ErrorRule[]>({
    method: 'GET',
    url: ERROR_RULES_ENDPOINT,
    rawResponse: true,
    authenticate: { withAccessToken: true, withUserData: true },
  });
}

/** Grouped error-rules API namespace. */
export const errorRulesApi = {
  list: getErrorRules,
} as const;

// ---------------------------------------------------------------------------
// Cluster / keyword search API  (/v1/cluster)
// ---------------------------------------------------------------------------

/**
 * Search for keyword clusters.
 * GET /v1/cluster/search?query=...
 *
 * Returns clustered keyword frequency data, product counts, and conversion metrics.
 */
export function searchClusters(params: ClusterSearchParams): Promise<ClusterSearchResponse> {
  return evirmaRequest<ClusterSearchResponse>({
    method: 'GET',
    url: `${CLUSTER_ENDPOINT}/search`,
    params,
    authenticate: { withAccessToken: true, withUserData: true },
  });
}

/** Grouped cluster API namespace. */
export const clusterApi = {
  search: searchClusters,
} as const;

// ---------------------------------------------------------------------------
// Frequency data helpers
// ---------------------------------------------------------------------------

/** Round a float to a given number of decimal places. */
export function roundToFixed(value: number, decimals: number): number {
  return parseFloat(value.toFixed(decimals));
}

/**
 * Build a standard FrequencyData object from raw API frequency fields.
 *
 * @param freq  - Object with `monthly`, `weekly`, `weekly_trend` fields.
 * @param year  - Annual frequency value (freq365).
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
 * Parse a raw cluster keyword into a ClusterKeyword for UI display.
 *
 * @param raw       - Raw keyword data from the API.
 * @param subjects  - Map of subject IDs to their display names.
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

  // Estimate orders from frequency * conversion rate
  const orders: Record<string, { value?: number }> = {};
  for (const key of Object.keys(freq) as Array<keyof FrequencyData>) {
    const freqValue = (freq[key] as { value?: number }).value;
    const orderValue = cro && freqValue ? Math.round((cro / 100) * freqValue) : undefined;
    orders[key] = { value: orderValue };
  }

  return {
    keyword: raw.keyword,
    words: [], // populated by the word-splitter utility (su) in the calling code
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
// Auth flow helpers (for saga / state management integration)
// ---------------------------------------------------------------------------

/**
 * Full login flow constants used by the auth saga.
 */
export const AUTH_FLOW_CONFIG = {
  modelName: 'feature/evirma-user-login',
  maxView: 30,
  retry: {
    /** Initial delay between auth-check polls (3 seconds). */
    delay: 3_000,
    /** Maximum total wait time before giving up (30 minutes). */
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
  /** Telegram group URL for users who do not have Telegram. */
  urlTgMaxEvirmaJoin: 'https://t.me/+19QtjcQwF4gxMmYy',
} as const;

/**
 * User info feature constants.
 */
export const USER_INFO_CONFIG = {
  modelName: 'feature/evirma-user-info',
  myAccountURL: EVIRMA_MY_ACCOUNT_URL,
} as const;

/**
 * User data model constants.
 */
export const USER_MODEL_CONFIG = {
  modelName: 'user',
  storage: { key: 'cache' },
} as const;

/**
 * Error rules model constants.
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
// Installed extensions detection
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
 * List of competitor extensions the app detects.
 * - "nr" = some extension (blkidjnfpdkelkkelhlongdbiiabfojn)
 * - "mk" = some extension (hgldjkalfmhnlaldjageiphbhfacieip)
 * - "mg" = some extension (hcamomjnbljieinbgbmgbimfpchjhfna)
 */
export const COMPETITOR_EXTENSIONS: ExtensionDetectEntry[] = [
  { name: 'nr', asset: 'chrome-extension://blkidjnfpdkelkkelhlongdbiiabfojn/js/inject.js' },
  { name: 'mk', asset: 'chrome-extension://hgldjkalfmhnlaldjageiphbhfacieip/intercepter.js' },
  { name: 'mg', asset: 'chrome-extension://hcamomjnbljieinbgbmgbimfpchjhfna/assets/icons/icon.png' },
];

/**
 * Detect which competitor extensions are installed by performing HEAD requests
 * against their known asset URLs.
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
 * Filter detection results to only installed extension names.
 */
export function getInstalledExtensionNames(results: ExtensionDetectResult[]): string[] {
  return results.filter((r) => r.isInstall).map((r) => r.name);
}

// ---------------------------------------------------------------------------
// Header-too-large error cookie cleanup
// ---------------------------------------------------------------------------

interface CookieToRemove {
  name: string;
  domain: string;
}

/**
 * Cookies that may cause "header too large" errors when the neuromarket
 * competitor extension is installed. These are cleaned up when the "nr"
 * extension is *not* present (meaning the user uninstalled it but cookies remain).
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
