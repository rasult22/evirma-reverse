/**
 * Fetch interceptor for Wildberries pages.
 *
 * Monkey-patches `window.fetch` to run a middleware pipeline around every
 * network request.  Built-in middleware:
 *   1. **Pre-request** – emits an `InterceptedRequest` event with request
 *      metadata so content-scripts can observe outgoing calls.
 *   2. **Default fetch** – actually performs the fetch using the original
 *      `window.fetch` (only if no earlier middleware already supplied a
 *      response).
 *   3. **Post-response** – emits an `InterceptedRequestResponse` event with
 *      the full response data (headers, status, parsed body, etc.).
 *
 * Additional middleware can be injected via the `addHandlers` method returned
 * by `installFetchInterceptor()`.
 */

import { bridgeEmitter } from "./event-emitter";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface NormalizedFetchArgs {
  url: URL;
  init: RequestInit;
}

export interface FetchMiddlewareContext {
  /** Call the real (un-patched) `fetch`. */
  originalFetch: (input: URL | string, init?: RequestInit) => Promise<Response>;
  /** The response produced so far (may be `undefined` until set). */
  response: Response | undefined;
  /** Set the response that will be returned to the caller. */
  setResponse: (response: Response) => void;
}

/**
 * A middleware function that participates in the fetch pipeline.
 * Return `false` to short-circuit and skip remaining middleware.
 */
export type FetchMiddleware = (
  args: NormalizedFetchArgs,
  context: FetchMiddlewareContext,
) => Promise<void | false>;

// ---------------------------------------------------------------------------
// Intercepted-request event types
// ---------------------------------------------------------------------------

export enum FetchInterceptEvents {
  InterceptedRequest = "intercepted-request",
  InterceptedRequestResponse = "intercepted-request-response",
}

export interface InterceptedRequestDetail {
  id: string;
  request: {
    headers: Record<string, string>;
    url: string;
    method: string;
    body: unknown;
  };
}

export interface InterceptedResponseDetail {
  headers: Record<string, string>;
  ok: boolean;
  redirected: boolean;
  status: number;
  statusText: string;
  type: ResponseType;
  url: string;
  timestamp: Date;
  data: unknown;
}

export interface InterceptedRequestResponseDetail extends InterceptedRequestDetail {
  response: InterceptedResponseDetail;
}

// ---------------------------------------------------------------------------
// Response body reader (inlined from YTdlbIqx.js)
// ---------------------------------------------------------------------------

type ResponseBodyFormat =
  | "arrayBuffer"
  | "blob"
  | "json"
  | "formData"
  | "stream"
  | "text";

async function readBodyAs(
  response: Response,
  format: ResponseBodyFormat,
): Promise<unknown> {
  switch (format) {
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

async function readBodyByContentType(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type");

  if (contentType) {
    if (contentType.startsWith("text/")) {
      return response.text();
    }
    if (
      contentType.startsWith("application/json") ||
      contentType.startsWith("application/problem+json")
    ) {
      return response.json();
    }
  }

  return response.text();
}

async function readResponseBody(
  response: Response,
  format?: ResponseBodyFormat,
): Promise<unknown> {
  if (!format) {
    return readBodyByContentType(response.clone());
  }

  try {
    return await readBodyAs(response.clone(), format);
  } catch {
    return readBodyByContentType(response.clone());
  }
}

// ---------------------------------------------------------------------------
// WeakMap linking RequestInit -> intercepted request metadata
// ---------------------------------------------------------------------------

const requestMetadataMap = new WeakMap<RequestInit, InterceptedRequestDetail>();

// ---------------------------------------------------------------------------
// Built-in middleware
// ---------------------------------------------------------------------------

/**
 * **Default fetch middleware** – performs the actual network request using the
 * original `window.fetch`, but only if no previous middleware has already set
 * a response on the context.
 */
const defaultFetchMiddleware: FetchMiddleware = async (
  { url, init },
  context,
) => {
  if (context.response) return;
  const response = await context.originalFetch(url, init);
  context.setResponse(response);
};

/**
 * **Pre-request middleware** – fires *before* the real fetch.  Emits an
 * `InterceptedRequest` event so that listeners (content-scripts, devtools,
 * etc.) can observe every outgoing request.
 */
const emitRequestMiddleware: FetchMiddleware = async ({ url, init }) => {
  let body: unknown = init.body;

  try {
    body = typeof init.body === "string" ? JSON.parse(init.body) : init.body;
  } catch {
    // body stays as-is if it cannot be parsed
  }

  const detail: InterceptedRequestDetail = {
    id: globalThis.crypto.randomUUID(),
    request: {
      headers: init.headers
        ? Object.fromEntries(new Headers(init.headers as HeadersInit))
        : {},
      url: url.toString(),
      method: init.method || "GET",
      body,
    },
  };

  requestMetadataMap.set(init, detail);
  bridgeEmitter.emit(FetchInterceptEvents.InterceptedRequest, detail);
};

/**
 * **Post-response middleware** – fires *after* the real fetch.  Reads the
 * response body, builds a serialisable snapshot of the response, and emits an
 * `InterceptedRequestResponse` event paired with the original request
 * metadata.
 */
const emitResponseMiddleware: FetchMiddleware = async ({ init }, context) => {
  const response = context.response;
  if (!response) return;

  const data = await readResponseBody(response);

  const responseDetail: InterceptedResponseDetail = {
    headers: response.headers
      ? Object.fromEntries(response.headers)
      : {},
    ok: response.ok,
    redirected: response.redirected,
    status: response.status,
    statusText: response.statusText,
    type: response.type,
    url: response.url,
    timestamp: new Date(),
    data,
  };

  const requestDetail = requestMetadataMap.get(init);

  bridgeEmitter.emit<InterceptedRequestResponseDetail>(
    FetchInterceptEvents.InterceptedRequestResponse,
    {
      ...requestDetail,
      response: responseDetail,
    } as InterceptedRequestResponseDetail,
  );
};

// ---------------------------------------------------------------------------
// Original fetch reference
// ---------------------------------------------------------------------------

const originalFetch = window.fetch.bind(window);

// ---------------------------------------------------------------------------
// Middleware arrays
//
// Pre-handlers run before the default fetch; post-handlers run after.
// The pipeline order is:  [...preHandlers, ...postHandlers]
// where postHandlers includes the default fetch + response emission.
// ---------------------------------------------------------------------------

const postHandlers: FetchMiddleware[] = [
  defaultFetchMiddleware,
  emitResponseMiddleware,
];

const preHandlers: FetchMiddleware[] = [emitRequestMiddleware];

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface FetchInterceptorHandle {
  /**
   * Insert additional middleware into the pipeline.  They are placed after
   * the built-in pre-handlers but before the default fetch + post-handlers.
   */
  addHandlers: (handlers: FetchMiddleware[]) => void;
}

/**
 * Installs the fetch interceptor by replacing `window.fetch` with a version
 * that runs every request through a middleware pipeline.
 *
 * @returns A handle with an `addHandlers` method for injecting extra
 *          middleware.
 */
export function installFetchInterceptor(): FetchInterceptorHandle {
  let pipeline: FetchMiddleware[] = [...preHandlers, ...postHandlers];

  /**
   * Runs a normalised request through the full middleware pipeline.
   */
  const executePipeline = async (
    args: NormalizedFetchArgs,
  ): Promise<Response | undefined> => {
    const context: FetchMiddlewareContext = {
      originalFetch: (input: URL | string, init?: RequestInit) =>
        input instanceof Request
          ? originalFetch(input, init)
          : originalFetch(input.toString(), init),
      response: undefined,
      setResponse(res: Response) {
        this.response = res;
      },
    };

    for (const middleware of pipeline) {
      if ((await middleware(args, context)) === false) {
        break;
      }
    }

    return context.response;
  };

  // Replace window.fetch -------------------------------------------------

  window.fetch = async function patchedFetch(
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    try {
      let url: URL;
      let normalizedInit: RequestInit;

      if (input instanceof Request) {
        url = new URL(input.url);
        normalizedInit = {
          body: input.body,
          cache: input.cache,
          credentials: input.credentials,
          headers: input.headers,
          integrity: input.integrity,
          keepalive: input.keepalive,
          method: input.method,
          mode: input.mode,
          redirect: input.redirect,
          referrer: input.referrer,
          referrerPolicy: input.referrerPolicy,
          signal: input.signal,
          ...(init || {}),
        };
      } else if (input instanceof URL) {
        url = input;
        normalizedInit = init || {};
      } else {
        url = new URL(
          input,
          /^https?:\/\//.test(input) ? undefined : window.location.origin,
        );
        normalizedInit = init || {};
      }

      return (await executePipeline({
        url,
        init: normalizedInit,
      })) as Response;
    } catch (error) {
      console.error(error);
      return originalFetch(input, init);
    }
  };

  return {
    addHandlers(handlers: FetchMiddleware[]): void {
      pipeline = [...preHandlers, ...handlers, ...postHandlers];
    },
  };
}
