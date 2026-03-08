/**
 * HTTP/Fetch client for Evirma API calls.
 *
 * Wraps the native `fetch` API with typed request/response handling,
 * abort-signal composition, parameterized URL paths, and structured
 * error classes for every failure mode the extension cares about.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** The supported response body formats. */
export type ResponseType =
  | "arrayBuffer"
  | "blob"
  | "json"
  | "formData"
  | "stream"
  | "text";

/** Sentinel value used when the API returns chunked/streaming data. */
export const RESPONSE_TYPE_CHUNKED = "chunked" as const;

/**
 * A URL template whose `:param` segments can be filled at call time.
 *
 * @example
 * const url = createParameterizedPath("/api/v1/products/:id", { id: "42" });
 * // resolves to "/api/v1/products/42"
 */
export interface ParameterizedPath {
  path: string;
  params: Record<string, string | number | undefined>;
}

/** Type-guard: is the value a {@link ParameterizedPath}? */
export function isParameterizedPath(value: unknown): value is ParameterizedPath {
  return typeof value === "object" && value !== null && "path" in value;
}

/** Build a {@link ParameterizedPath} literal. */
export function createParameterizedPath(
  path: string,
  params: Record<string, string | number | undefined>,
): ParameterizedPath {
  return { path, params };
}

/**
 * Resolve a {@link ParameterizedPath} by replacing every `:key` segment with
 * the corresponding value from `params`.  Keys are applied longest-first so
 * that `:productId` is replaced before `:product`.
 */
export function resolveParameterizedPath(url: ParameterizedPath): string {
  return Object.keys(url.params)
    .sort((a, b) => b.localeCompare(a))
    .reduce<string>((result, key) => {
      const value = url.params[key];
      return value !== undefined
        ? result.replace(`:${key}`, value.toString())
        : result;
    }, url.path);
}

// ---------------------------------------------------------------------------
// Abort-signal helpers
// ---------------------------------------------------------------------------

/**
 * Merge one or more `AbortSignal | undefined` values into a single signal.
 * Uses `AbortSignal.any` when available, otherwise returns the first truthy
 * signal.
 */
export function mergeAbortSignals(
  signals: Array<AbortSignal | undefined>,
): AbortSignal | undefined {
  const defined = signals.filter((s): s is AbortSignal => !!s);
  if (defined.length === 0) return undefined;
  if (typeof AbortSignal.any === "function" && defined.length > 1) {
    return AbortSignal.any(defined);
  }
  return defined[0];
}

// ---------------------------------------------------------------------------
// Error classes
// ---------------------------------------------------------------------------

/** Base error for every request failure. */
export class RequestError extends Error {
  override name = "RequestError";

  constructor(cause?: unknown) {
    super();
    this.message =
      (cause as Error | undefined)?.message || "Something went wrong";
    this.cause = cause;
    Object.setPrototypeOf(this, RequestError.prototype);
  }
}

/** The request was explicitly aborted via an `AbortSignal`. */
export class RequestAbortError extends RequestError {
  override name = "RequestAbortError";

  constructor() {
    super();
    this.message = "Request was aborted";
    Object.setPrototypeOf(this, RequestAbortError.prototype);
  }
}

/** A generic network-level failure (DNS, TCP, etc.). */
export class RequestNetworkError extends RequestError {
  override name = "RequestNetworkError";

  constructor(...args: ConstructorParameters<typeof RequestError>) {
    super(...args);
    this.message = this.message || "Request failed for an unknown reason";
    Object.setPrototypeOf(this, RequestNetworkError.prototype);
  }
}

/** The browser has no network connection at all. */
export class RequestOfflineError extends RequestError {
  override name = "RequestOfflineError";

  constructor() {
    super();
    this.message = "Request failed: no network connection";
    Object.setPrototypeOf(this, RequestOfflineError.prototype);
  }
}

/** CORS / Content-Security-Policy violation (opaque response). */
export class RequestSecurityError extends RequestError {
  override name = "RequestSecurityError";

  constructor() {
    super();
    this.message = "Request violates a security policy set by the browser";
    Object.setPrototypeOf(this, RequestSecurityError.prototype);
  }
}

/** CORS / CSP violation that resulted in an opaque redirect. */
export class RequestSecurityRedirectError extends RequestError {
  override name = "RequestSecurityRedirectError";

  constructor() {
    super();
    this.message = "Request violates a security policy set by the browser";
    Object.setPrototypeOf(this, RequestSecurityRedirectError.prototype);
  }
}

/** The request exceeded its configured timeout. */
export class RequestTimeoutError extends RequestError {
  override name = "RequestTimeoutError";

  constructor() {
    super();
    this.message = "Request took too long and timed out";
    Object.setPrototypeOf(this, RequestTimeoutError.prototype);
  }
}

// ---------------------------------------------------------------------------
// Response body parser  (inlined from YTdlbIqx.js)
// ---------------------------------------------------------------------------

/**
 * Read the body of a `Response` in the explicitly requested format.
 */
async function readResponseAs(
  response: Response,
  type: ResponseType,
): Promise<unknown> {
  switch (type) {
    case "arrayBuffer":
      return response.arrayBuffer();
    case "blob":
      return response.blob();
    case "json":
      return response.json();
    case "formData":
      return response.formData();
    case "stream":
      return response.body;
    default:
      return response.text();
  }
}

/**
 * Auto-detect the appropriate body parser from the `Content-Type` header.
 */
async function readResponseAuto(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type");
  if (contentType) {
    if (contentType.startsWith("text/")) return response.text();
    if (
      contentType.startsWith("application/json") ||
      contentType.startsWith("application/problem+json")
    ) {
      return response.json();
    }
  }
  return response.text();
}

/**
 * Parse the body of a `Response`.
 *
 * When an explicit `responseType` is given it is used first; if parsing fails
 * the function falls back to content-type auto-detection.  Without an
 * explicit type, auto-detection is used directly.
 */
async function parseResponseBody(
  response: Response,
  responseType?: ResponseType,
): Promise<unknown> {
  if (!responseType) {
    return readResponseAuto(response.clone());
  }
  try {
    return await readResponseAs(response.clone(), responseType);
  } catch {
    return readResponseAuto(response.clone());
  }
}

// ---------------------------------------------------------------------------
// Request configuration
// ---------------------------------------------------------------------------

export interface RequestConfig {
  /** Full URL string **or** a parameterized path object. */
  url: string | ParameterizedPath;
  /** Base path prepended to the URL (e.g. `"https://evirma.ru/api"`). */
  basePath: string;
  /** HTTP method. */
  method: string;
  /** Query-string parameters (object) or a raw query string. */
  params?: Record<string, string> | string;
  /** Request headers. */
  headers?: Record<string, string>;
  /** Request body: JSON-serialisable value, `FormData`, or `ReadableStream`. */
  data?: unknown;
  /** How to parse the response body. */
  responseType?: ResponseType;
  /** External abort signal. */
  signal?: AbortSignal;
  /** Per-request timeout in milliseconds. */
  timeout?: number;
  /** The `Referer` header value. */
  referrer?: string;
  /** The `Request.cache` mode. */
  requestCache?: RequestCache;
  /** The `Request.credentials` mode. */
  credentials?: RequestCredentials;
  /** The `Request.mode` (defaults to `"cors"`). */
  mode?: RequestMode;
}

// ---------------------------------------------------------------------------
// Response shape
// ---------------------------------------------------------------------------

export interface ApiResponse<T = unknown> {
  headers: Record<string, string>;
  ok: boolean;
  redirected: boolean;
  status: number;
  statusText: string;
  type: ResponseType | string;
  url: string;
  data: T;
  timestamp: Date;
}

// ---------------------------------------------------------------------------
// Core fetch wrapper
// ---------------------------------------------------------------------------

/**
 * Execute an HTTP request described by {@link RequestConfig} and return a
 * typed {@link ApiResponse}.
 *
 * @param config   - The request configuration.
 * @param overrideResponseType - Force a specific body parser regardless of
 *   what `config.responseType` says (used internally for error responses).
 */
export async function request<T = unknown>(
  config: RequestConfig,
  overrideResponseType?: ResponseType,
): Promise<ApiResponse<T>> {
  // --- Build URL -----------------------------------------------------------
  const resolvedPath = isParameterizedPath(config.url)
    ? resolveParameterizedPath(config.url)
    : config.url;

  const url = new URL(`${config.basePath}${resolvedPath}`);

  if (typeof config.params !== "string") {
    for (const key in config.params) {
      url.searchParams.set(key, (config.params as Record<string, string>)[key]);
    }
  }

  // --- Build signal --------------------------------------------------------
  const signal = mergeAbortSignals([
    config.signal,
    config.timeout && config.timeout > 0
      ? AbortSignal.timeout(config.timeout)
      : undefined,
  ]);

  // --- Build fetch init ----------------------------------------------------
  const init: RequestInit = {
    method: config.method,
    referrer: config.referrer,
    cache: config.requestCache,
    credentials: config.credentials,
    signal,
    mode: config.mode || "cors",
  };

  try {
    // Body
    let body: BodyInit | undefined;
    const headers = new Headers(config.headers);

    if (
      config.data instanceof FormData ||
      config.data instanceof ReadableStream
    ) {
      body = config.data as BodyInit;
    } else {
      body = JSON.stringify(config.data);
      if (!headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
    }

    init.headers = headers;
    init.body = body;

    // Execute
    const response = await fetch(url, init);

    // Decide which parser to use: on non-OK responses ignore the caller's
    // preferred type so we always get the error body as text/json.
    const effectiveType = response.ok ? config.responseType : undefined;
    const data = await parseResponseBody(
      response,
      overrideResponseType || effectiveType,
    );

    return {
      headers: response.headers
        ? Object.fromEntries(response.headers)
        : {},
      ok: response.ok,
      redirected: response.redirected,
      status: response.status,
      statusText: response.statusText,
      type: response.type,
      url: response.url,
      data: data as T,
      timestamp: new Date(),
    };
  } catch (error: unknown) {
    // Offline
    if (!navigator.onLine) {
      throw new RequestOfflineError();
    }

    // Abort
    if (error instanceof Error && error.name === "AbortError") {
      throw new RequestAbortError();
    }

    // Timeout
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new RequestTimeoutError();
    }

    // CORS diagnostics: retry without cors to distinguish security errors
    if (
      error instanceof Error &&
      error.message === "Failed to fetch" &&
      init.mode === "cors"
    ) {
      let diagnosticResponse: Response | undefined;
      try {
        diagnosticResponse = await fetch(url, { ...init, mode: "no-cors" });
      } catch (innerError) {
        throw new RequestNetworkError(innerError);
      }
      if (diagnosticResponse.type === "opaque") {
        throw new RequestSecurityError();
      }
      if (diagnosticResponse.type === "opaqueredirect") {
        throw new RequestSecurityRedirectError();
      }
    }

    throw new RequestNetworkError(error);
  }
}

// ---------------------------------------------------------------------------
// Blob / Data-URL utilities
// ---------------------------------------------------------------------------

/** Convert a `Blob` to a base-64 data URL. */
export const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve) => {
    const reader = new FileReader();
    reader.readAsDataURL(blob);
    reader.onloadend = () => {
      resolve(reader.result as string);
    };
  });

/** Fetch a URL and return its content as a `Blob`. */
export const fetchBlob = async (url: string): Promise<Blob> =>
  (await fetch(url)).blob();
