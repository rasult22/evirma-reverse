/**
 * Wildberries API endpoints and HTTP calls.
 *
 * Covers the WB Advertising API (advert-api.wildberries.ru) and the
 * internal CMP (campaign-management-platform) proxy via evirma.ru.
 * Also includes WB CDN helpers for menus and media routes.
 *
 * Source: Dqb6DnzI.js (Evirma 2 v2.28.4)
 */

// ---------------------------------------------------------------------------
// Types – API request / response shapes
// ---------------------------------------------------------------------------

/** Authentication options attached to every request descriptor. */
export interface AuthenticateOptions {
  withAccessToken?: boolean;
  withUserData?: boolean;
  withSupplierId?: boolean;
  withApiToken?: boolean;
}

/** Queue / rate-limit descriptor for request throttling. */
export interface QueueOptions {
  limit: number;
  period: number;
  burst?: number;
}

/** Cache descriptor for response memoization. */
export interface CacheOptions {
  /** Time-to-live expression like "+10m" or "+24h". */
  expiredAt: string;
  /** Custom cache-key builder. */
  key?: (ctx: { defaultKey: string }) => string;
}

// ---- Evirma data-collection endpoints (POST to evirma.ru) -----------------

/** A single keyword CTR record sent to the evirma analytics backend. */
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

/** Keyword metadata payload shape. */
export interface KeywordMetadataMap {
  [keyword: string]: unknown;
}

// ---- WB Advertising CMP API (via evirma.ru proxy) -------------------------

/** Parameters for the "set plus" (fixed-phrase) endpoint. */
export interface SetPlusParams {
  advert_id: string;
  plus: string[];
  fixed: boolean;
}

/** Full statistics request (v3/fullstat) parameters. */
export interface FullStatParams {
  interval: DateInterval;
  appType: number;
  id: number;
}

/** Preset-minus (exclusion management) parameters. */
export interface PresetMinusParams {
  nmId: number;
  isExcluded: boolean;
  normQueries: string[];
}

/** Paginated query-list request parameters. */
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

/** Response shape from the paginated query-list endpoint. */
export interface PresetQueryListResponse {
  items: PresetQueryListItem[];
  count: number;
  pages?: number;
}

/** Individual item inside the query-list response. */
export interface PresetQueryListItem {
  name: string;
  is_excluded: boolean;
  views: number;
  cpm: number;
  clicks?: number;
  sum?: number;
}

// ---- WB Advertising API (advert-api.wildberries.ru) -----------------------

/** Response shape from the /v0/stats/keywords endpoint. */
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

/** Response from /v1/stat/words. */
export interface AdvertWordsResponse {
  words: {
    keywords?: Array<{ keyword: string }>;
    pluse?: string[];
    excluded?: string[];
    fixed?: boolean;
  };
}

/** Response from /v2/auto/stat-words. */
export interface AutoStatWordsResponse {
  clusters?: Array<{ cluster: string }>;
  excluded?: string[];
}

// ---- WB Supplier portal (JSON-RPC) ----------------------------------------

/** Response from supplier portal getExtendedSupplier. */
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

// ---- WB CDN endpoints -----------------------------------------------------

/** Response from the CDN upstreams endpoint. */
export interface CdnUpstreamsResponse {
  origin: string;
}

// ---- Auth sync endpoint (evirma.ru) ----------------------------------------

/** Seller record sent during auth sync. */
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

// ---- API Token endpoint (evirma.ru) ----------------------------------------

/** Request to check if an API token is present for a supplier. */
export interface ApiTokenCheckRequest {
  supplier: string;
}

/** Request to save an API token for a supplier. */
export interface ApiTokenSaveRequest {
  token: string;
  supplier: string;
}

// ---- Shared helpers --------------------------------------------------------

/** A begin/end date range used throughout the API layer. */
export interface DateInterval {
  begin: string | Date;
  end: string | Date;
}

/** Parsed JWT token with expiration metadata. */
export interface ParsedToken {
  raw: string;
  payload: Record<string, unknown> & { exp: number };
  expiredAt: Date;
  isExpired: boolean;
  scopes: string[];
}

// ---------------------------------------------------------------------------
// Constants – base paths
// ---------------------------------------------------------------------------

/** Evirma backend data ingestion prefix. */
const EVIRMA_DATA_PATH = "/v1/data";

/** WB CMP advert prefix (proxied through evirma.ru). */
const WB_CMP_ADVERT_V5_PATH = "/v5";

/** WB CMP full-statistics prefix. */
const WB_CMP_FULLSTAT_V3_PATH = "/v3/fullstat";

/** WB CMP advert entity prefix. */
const WB_CMP_ADVERT_V1_PATH = "/v1/advert";

/** WB Advertising API – base URL. */
export const WB_ADVERT_API_BASE_URL = "https://advert-api.wildberries.ru/adv";

/** WB Advertising API – keywords stats prefix. */
const WB_ADVERT_KEYWORDS_STATS_PATH = "/v0/stats/keywords";

/** WB Advertising API – stat words prefix. */
const WB_ADVERT_STAT_V1_PATH = "/v1/stat";

/** WB Advertising API – auto campaign prefix. */
const WB_ADVERT_AUTO_V1_PATH = "/v1/auto";

/** WB Advertising API – auto campaign v2 prefix. */
const WB_ADVERT_AUTO_V2_PATH = "/v2/auto";

/** WB Advertising API – search campaign prefix. */
const WB_ADVERT_SEARCH_V1_PATH = "/v1/search";

/** WB CDN data prefix. */
const WB_CDN_DATA_PATH = "/vol0/data";

/** WB CDN basket base URL. */
const WB_CDN_BASKET_BASE_URL = "https://cdn.wbbasket.ru/api/v3";

/** Evirma auth prefix. */
const EVIRMA_AUTH_PATH = "/v1/auth";

/** Evirma data prefix (v1 – token management). */
const EVIRMA_V1_PATH = "/v1";

// ---------------------------------------------------------------------------
// API service objects
//
// Each object groups related endpoint calls. In the original code these were
// thin wrappers around a shared HTTP client (`Y` for evirma POST, `J` for
// CMP proxy, `T` for WB advertising API, `Ge` for CDN GET).
// ---------------------------------------------------------------------------

/**
 * Evirma data-collection API – sends keyword statistics back to evirma.ru
 * for the extension's own analytics dashboards.
 */
export const evirmaDataApi = {
  /**
   * POST /v1/data/kct – send keyword CTR data rows.
   *
   * Authenticated with access token + user data.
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
   * POST /v1/data/kmd/save – persist keyword metadata map.
   *
   * Authenticated with access token + user data.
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
 * WB CMP "plus" (fixed-phrase) management – proxied through evirma.ru.
 */
export const wbCmpPlusApi = {
  /**
   * PUT /v5/set-plus – toggle fixed phrases for a campaign.
   *
   * Rate-limited: 1 request per 2 seconds.
   * Authenticated with supplier ID + access token.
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
 * WB CMP full-statistics API – returns binary (protobuf/excel) stat dumps.
 */
export const wbCmpFullStatApi = {
  /**
   * GET /v3/fullstat – download full campaign statistics.
   *
   * Returns ArrayBuffer (binary).
   * Rate-limited: 1 req/sec, cached 10 minutes.
   * Authenticated with supplier ID + access token.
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
 * WB CMP advert preset (exclusion/query-list) management.
 */
export const wbCmpAdvertPresetApi = {
  /**
   * PUT /v1/advert/:id/preset/minus – mark keywords as excluded for a campaign.
   *
   * Authenticated with supplier ID + access token.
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
   * GET /v1/advert/:id/preset-info – paginated list of keywords for a campaign.
   *
   * Authenticated with supplier ID + access token.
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
 * WB Advertising API – keyword statistics (advert-api.wildberries.ru).
 *
 * These calls go directly to WB, authenticated with an API token.
 */
export const wbAdvertKeywordsStatsApi = {
  /**
   * GET /v0/stats/keywords – per-day keyword statistics for a campaign.
   *
   * Rate-limited: 4 reqs/sec with burst of 4.
   * Authenticated with API token.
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
 * WB Advertising API – stat words (search/catalog campaigns).
 */
export const wbAdvertStatWordsApi = {
  /**
   * GET /v1/stat/words – retrieve all keyword entries for a campaign.
   *
   * Authenticated with API token.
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
 * WB Advertising API – auto-campaign exclusion management.
 */
export const wbAdvertAutoApi = {
  /**
   * POST /v1/auto/set-excluded – update excluded keywords for an auto campaign.
   *
   * Authenticated with API token.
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
 * WB Advertising API – auto-campaign v2 stat words.
 */
export const wbAdvertAutoV2Api = {
  /**
   * GET /v2/auto/stat-words – retrieve cluster-based keyword entries.
   *
   * Authenticated with API token.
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
 * WB Advertising API – search/catalog campaign management.
 */
export const wbAdvertSearchApi = {
  /**
   * POST /v1/search/set-excluded – update excluded keywords.
   *
   * Authenticated with API token.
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
   * POST /v1/search/set-plus – update fixed (plus) keywords.
   *
   * Authenticated with API token.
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
   * GET /v1/search/set-plus – enable/disable fixed keywords for a campaign.
   *
   * Authenticated with API token.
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
 * WB CDN – main menu and media routes.
 */
export const wbCdnApi = {
  /**
   * GET /vol0/data/main-menu-ru-ru-v3.json – Russian main menu structure.
   *
   * Rate-limited: 1 req/sec, cached 24 hours.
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
   * GET https://cdn.wbbasket.ru/api/v3/upstreams – media CDN route resolution.
   *
   * Rate-limited: 1 req/sec, cached 24 hours.
   * Cache key strips timestamp for deduplication.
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
 * Evirma API token management (check & save supplier API tokens).
 */
export const evirmaApiTokenApi = {
  /**
   * POST /v1/data/ptkc – check if an API token exists for a supplier.
   *
   * Authenticated with access token + user data.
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
   * POST /v1/data/ptki – save/import an API token for a supplier.
   *
   * Authenticated with access token + user data.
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
 * Evirma auth sync API – synchronises seller/user data with the backend.
 */
export const evirmaAuthSyncApi = {
  /**
   * POST /v1/auth/ext/sync – push seller list to evirma.ru for syncing.
   *
   * Authenticated with access token + user data.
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
 * WB Supplier Portal JSON-RPC endpoint – fetches extended supplier info
 * including the list of users attached to a seller account.
 */
export const wbSupplierPortalApi = {
  /**
   * POST /suppliers/suppliers-portal-core/suppliers/getExtendedSupplier
   *
   * Uses JSON-RPC 2.0 format. Authenticated with access token.
   * Credentials are included (cookies).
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
// WB Advertising API HTTP adapter
//
// The original code created a custom HTTP adapter for calls to
// advert-api.wildberries.ru. It inserted an `Authorization` header with
// the seller's WB API token and applied a shared error transformer.
// ---------------------------------------------------------------------------

/**
 * Request interceptor that injects the WB API token into the Authorization
 * header when `authenticate.withApiToken` is set.
 */
export const wbAdvertApiAuthInterceptor = {
  async onRequest(
    request: { headers: HeadersInit; authenticate?: AuthenticateOptions } & Record<string, unknown>,
  ) {
    const headers = new Headers(request.headers);
    if (request.authenticate?.withApiToken) {
      // In the original code this called `_t()` which resolves the WB API
      // token from storage. The token should be injected by the caller.
      // headers.set("Authorization", await resolveApiToken());
    }
    return { ...request, headers };
  },
};

// ---------------------------------------------------------------------------
// Token parsing helper
// ---------------------------------------------------------------------------

/**
 * Parse a raw JWT string into a structured {@link ParsedToken} object.
 *
 * Returns `undefined` when the token is missing or cannot be decoded.
 */
export function parseToken(raw: string): ParsedToken | undefined {
  try {
    if (!raw) return undefined;

    // `decodeJwtPayload` was imported from the auth utilities module.
    // Inline a minimal base64url decode for the JWT payload segment.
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

/** Extract scope strings from a JWT payload (implementation detail). */
function extractScopes(payload: Record<string, unknown>): string[] {
  // The original used `ss(payload)` – likely reads a `scope` or `scopes` claim.
  const raw = payload.scope ?? payload.scopes;
  if (typeof raw === "string") return raw.split(" ");
  if (Array.isArray(raw)) return raw.map(String);
  return [];
}

// ---------------------------------------------------------------------------
// Obfuscation helpers (for privacy display)
// ---------------------------------------------------------------------------

/**
 * Mask an email address for display, e.g. "j***n@example.com".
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
 * Mask a phone number for display, e.g. "+7 9** *** **45".
 */
export function maskPhone(phone: string): string {
  if (!phone || phone.length < 9) return phone;
  const prefix = phone.slice(0, 4);
  const suffix = phone.slice(-4);
  return `${prefix}***${suffix}`;
}

// ---------------------------------------------------------------------------
// Supplier mapping helpers
// ---------------------------------------------------------------------------

/** Map a supplier entity to the auth-sync wire format. */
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

/** Map a user entity to the auth-sync wire format. */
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
 * Find a supplier by UUID in a supplier list.
 * Throws if not found.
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
