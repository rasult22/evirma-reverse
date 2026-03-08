/**
 * Перехватчик fetch для страниц Wildberries.
 *
 * Monkey-патчит `window.fetch`, чтобы пропускать каждый сетевой запрос
 * через конвейер middleware. Встроенные middleware:
 *   1. **Pre-request** — генерирует событие `InterceptedRequest` с метаданными
 *      запроса, чтобы content-скрипты могли наблюдать исходящие вызовы.
 *   2. **Default fetch** — выполняет реальный fetch с помощью оригинального
 *      `window.fetch` (только если предыдущий middleware ещё не установил ответ).
 *   3. **Post-response** — генерирует событие `InterceptedRequestResponse` с
 *      полными данными ответа (заголовки, статус, распарсенное тело и т.д.).
 *
 * Дополнительные middleware можно добавить через метод `addHandlers`,
 * возвращаемый функцией `installFetchInterceptor()`.
 */

import { bridgeEmitter } from "./event-emitter";

// ---------------------------------------------------------------------------
// Типы
// ---------------------------------------------------------------------------

export interface NormalizedFetchArgs {
  url: URL;
  init: RequestInit;
}

export interface FetchMiddlewareContext {
  /** Вызов реального (непатченного) `fetch`. */
  originalFetch: (input: URL | string, init?: RequestInit) => Promise<Response>;
  /** Ответ, сформированный на данный момент (может быть `undefined` до установки). */
  response: Response | undefined;
  /** Устанавливает ответ, который будет возвращён вызывающему коду. */
  setResponse: (response: Response) => void;
}

/**
 * Функция middleware, участвующая в конвейере fetch.
 * Верните `false`, чтобы прервать выполнение и пропустить оставшиеся middleware.
 */
export type FetchMiddleware = (
  args: NormalizedFetchArgs,
  context: FetchMiddlewareContext,
) => Promise<void | false>;

// ---------------------------------------------------------------------------
// Типы событий перехваченных запросов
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
// Считыватель тела ответа (встроен из YTdlbIqx.js)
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
// WeakMap, связывающий RequestInit с метаданными перехваченного запроса
// ---------------------------------------------------------------------------

const requestMetadataMap = new WeakMap<RequestInit, InterceptedRequestDetail>();

// ---------------------------------------------------------------------------
// Встроенные middleware
// ---------------------------------------------------------------------------

/**
 * **Middleware fetch по умолчанию** — выполняет реальный сетевой запрос
 * с помощью оригинального `window.fetch`, но только если предыдущий middleware
 * ещё не установил ответ в контексте.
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
 * **Pre-request middleware** — срабатывает *до* реального fetch. Генерирует
 * событие `InterceptedRequest`, чтобы слушатели (content-скрипты, devtools и т.д.)
 * могли наблюдать каждый исходящий запрос.
 */
const emitRequestMiddleware: FetchMiddleware = async ({ url, init }) => {
  let body: unknown = init.body;

  try {
    body = typeof init.body === "string" ? JSON.parse(init.body) : init.body;
  } catch {
    // тело остаётся как есть, если не удаётся его распарсить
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
 * **Post-response middleware** — срабатывает *после* реального fetch. Читает
 * тело ответа, формирует сериализуемый снимок ответа и генерирует событие
 * `InterceptedRequestResponse`, связанное с метаданными исходного запроса.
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
// Ссылка на оригинальный fetch
// ---------------------------------------------------------------------------

const originalFetch = window.fetch.bind(window);

// ---------------------------------------------------------------------------
// Массивы middleware
//
// Pre-обработчики выполняются до fetch по умолчанию; post-обработчики — после.
// Порядок конвейера: [...preHandlers, ...postHandlers],
// где postHandlers включает fetch по умолчанию + генерацию события ответа.
// ---------------------------------------------------------------------------

const postHandlers: FetchMiddleware[] = [
  defaultFetchMiddleware,
  emitResponseMiddleware,
];

const preHandlers: FetchMiddleware[] = [emitRequestMiddleware];

// ---------------------------------------------------------------------------
// Публичный API
// ---------------------------------------------------------------------------

export interface FetchInterceptorHandle {
  /**
   * Добавляет дополнительные middleware в конвейер. Они вставляются после
   * встроенных pre-обработчиков, но до fetch по умолчанию и post-обработчиков.
   */
  addHandlers: (handlers: FetchMiddleware[]) => void;
}

/**
 * Устанавливает перехватчик fetch, заменяя `window.fetch` версией,
 * пропускающей каждый запрос через конвейер middleware.
 *
 * @returns Объект с методом `addHandlers` для добавления дополнительных middleware.
 */
export function installFetchInterceptor(): FetchInterceptorHandle {
  let pipeline: FetchMiddleware[] = [...preHandlers, ...postHandlers];

  /**
   * Пропускает нормализованный запрос через полный конвейер middleware.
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

  // Замена window.fetch -------------------------------------------------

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
