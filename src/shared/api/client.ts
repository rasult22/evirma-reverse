/**
 * HTTP/Fetch-клиент для обращений к API Evirma.
 *
 * Оборачивает нативный `fetch` API с типизированной обработкой запросов/ответов,
 * композицией abort-сигналов, параметризованными URL-путями и структурированными
 * классами ошибок для каждого сценария сбоя, с которым работает расширение.
 */

// ---------------------------------------------------------------------------
// Типы
// ---------------------------------------------------------------------------

/** Поддерживаемые форматы тела ответа. */
export type ResponseType =
  | "arrayBuffer"
  | "blob"
  | "json"
  | "formData"
  | "stream"
  | "text";

/** Сигнальное значение, используемое когда API возвращает чанкованные/потоковые данные. */
export const RESPONSE_TYPE_CHUNKED = "chunked" as const;

/**
 * Шаблон URL, чьи сегменты `:param` могут быть заполнены в момент вызова.
 *
 * @example
 * const url = createParameterizedPath("/api/v1/products/:id", { id: "42" });
 * // разрешается в "/api/v1/products/42"
 */
export interface ParameterizedPath {
  path: string;
  params: Record<string, string | number | undefined>;
}

/** Защита типа: является ли значение {@link ParameterizedPath}? */
export function isParameterizedPath(value: unknown): value is ParameterizedPath {
  return typeof value === "object" && value !== null && "path" in value;
}

/** Создать литерал {@link ParameterizedPath}. */
export function createParameterizedPath(
  path: string,
  params: Record<string, string | number | undefined>,
): ParameterizedPath {
  return { path, params };
}

/**
 * Разрешить {@link ParameterizedPath}, заменив каждый сегмент `:key`
 * соответствующим значением из `params`. Ключи применяются начиная с самого длинного,
 * чтобы `:productId` был заменён раньше чем `:product`.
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
// Вспомогательные функции для Abort-сигналов
// ---------------------------------------------------------------------------

/**
 * Объединить один или несколько значений `AbortSignal | undefined` в единый сигнал.
 * Использует `AbortSignal.any` при наличии, иначе возвращает первый истинный сигнал.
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
// Классы ошибок
// ---------------------------------------------------------------------------

/** Базовая ошибка для любого сбоя запроса. */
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

/** Запрос был явно прерван через `AbortSignal`. */
export class RequestAbortError extends RequestError {
  override name = "RequestAbortError";

  constructor() {
    super();
    this.message = "Request was aborted";
    Object.setPrototypeOf(this, RequestAbortError.prototype);
  }
}

/** Общий сбой на уровне сети (DNS, TCP и т.п.). */
export class RequestNetworkError extends RequestError {
  override name = "RequestNetworkError";

  constructor(...args: ConstructorParameters<typeof RequestError>) {
    super(...args);
    this.message = this.message || "Request failed for an unknown reason";
    Object.setPrototypeOf(this, RequestNetworkError.prototype);
  }
}

/** Браузер полностью лишён сетевого соединения. */
export class RequestOfflineError extends RequestError {
  override name = "RequestOfflineError";

  constructor() {
    super();
    this.message = "Request failed: no network connection";
    Object.setPrototypeOf(this, RequestOfflineError.prototype);
  }
}

/** Нарушение политики CORS / Content-Security-Policy (непрозрачный ответ). */
export class RequestSecurityError extends RequestError {
  override name = "RequestSecurityError";

  constructor() {
    super();
    this.message = "Request violates a security policy set by the browser";
    Object.setPrototypeOf(this, RequestSecurityError.prototype);
  }
}

/** Нарушение CORS / CSP, приведшее к непрозрачному перенаправлению. */
export class RequestSecurityRedirectError extends RequestError {
  override name = "RequestSecurityRedirectError";

  constructor() {
    super();
    this.message = "Request violates a security policy set by the browser";
    Object.setPrototypeOf(this, RequestSecurityRedirectError.prototype);
  }
}

/** Запрос превысил настроенный таймаут. */
export class RequestTimeoutError extends RequestError {
  override name = "RequestTimeoutError";

  constructor() {
    super();
    this.message = "Request took too long and timed out";
    Object.setPrototypeOf(this, RequestTimeoutError.prototype);
  }
}

// ---------------------------------------------------------------------------
// Парсер тела ответа  (встроен из YTdlbIqx.js)
// ---------------------------------------------------------------------------

/**
 * Прочитать тело `Response` в явно запрошенном формате.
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
 * Автоматически определить подходящий парсер тела по заголовку `Content-Type`.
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
 * Разобрать тело `Response`.
 *
 * Если задан явный `responseType`, он используется в первую очередь; при сбое
 * парсинга функция откатывается к автоопределению по content-type. Без явного
 * типа автоопределение используется напрямую.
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
// Конфигурация запроса
// ---------------------------------------------------------------------------

export interface RequestConfig {
  /** Полная строка URL **или** объект параметризованного пути. */
  url: string | ParameterizedPath;
  /** Базовый путь, предшествующий URL (например `"https://evirma.ru/api"`). */
  basePath: string;
  /** HTTP-метод. */
  method: string;
  /** Параметры строки запроса (объект) или необработанная строка запроса. */
  params?: Record<string, string> | string;
  /** Заголовки запроса. */
  headers?: Record<string, string>;
  /** Тело запроса: значение, сериализуемое в JSON, `FormData` или `ReadableStream`. */
  data?: unknown;
  /** Способ разбора тела ответа. */
  responseType?: ResponseType;
  /** Внешний abort-сигнал. */
  signal?: AbortSignal;
  /** Таймаут для отдельного запроса в миллисекундах. */
  timeout?: number;
  /** Значение заголовка `Referer`. */
  referrer?: string;
  /** Режим `Request.cache`. */
  requestCache?: RequestCache;
  /** Режим `Request.credentials`. */
  credentials?: RequestCredentials;
  /** Режим `Request.mode` (по умолчанию `"cors"`). */
  mode?: RequestMode;
}

// ---------------------------------------------------------------------------
// Структура ответа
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
// Основная обёртка над fetch
// ---------------------------------------------------------------------------

/**
 * Выполнить HTTP-запрос, описанный {@link RequestConfig}, и вернуть
 * типизированный {@link ApiResponse}.
 *
 * @param config   - Конфигурация запроса.
 * @param overrideResponseType - Принудительно задать конкретный парсер тела вне зависимости от
 *   того, что указано в `config.responseType` (используется внутри для ответов с ошибками).
 */
export async function request<T = unknown>(
  config: RequestConfig,
  overrideResponseType?: ResponseType,
): Promise<ApiResponse<T>> {
  // --- Формирование URL ---------------------------------------------------
  const resolvedPath = isParameterizedPath(config.url)
    ? resolveParameterizedPath(config.url)
    : config.url;

  const url = new URL(`${config.basePath}${resolvedPath}`);

  if (typeof config.params !== "string") {
    for (const key in config.params) {
      url.searchParams.set(key, (config.params as Record<string, string>)[key]);
    }
  }

  // --- Формирование сигнала -----------------------------------------------
  const signal = mergeAbortSignals([
    config.signal,
    config.timeout && config.timeout > 0
      ? AbortSignal.timeout(config.timeout)
      : undefined,
  ]);

  // --- Формирование параметров fetch --------------------------------------
  const init: RequestInit = {
    method: config.method,
    referrer: config.referrer,
    cache: config.requestCache,
    credentials: config.credentials,
    signal,
    mode: config.mode || "cors",
  };

  try {
    // Тело запроса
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

    // Выполнение запроса
    const response = await fetch(url, init);

    // Выбор парсера: для не-OK ответов игнорируем предпочтение вызывающей стороны,
    // чтобы всегда получать тело ошибки как text/json.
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
    // Нет сети
    if (!navigator.onLine) {
      throw new RequestOfflineError();
    }

    // Прерывание запроса
    if (error instanceof Error && error.name === "AbortError") {
      throw new RequestAbortError();
    }

    // Таймаут
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new RequestTimeoutError();
    }

    // Диагностика CORS: повторный запрос без cors для различения ошибок безопасности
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
// Утилиты для Blob / Data-URL
// ---------------------------------------------------------------------------

/** Конвертировать `Blob` в data URL в кодировке base-64. */
export const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve) => {
    const reader = new FileReader();
    reader.readAsDataURL(blob);
    reader.onloadend = () => {
      resolve(reader.result as string);
    };
  });

/** Загрузить URL и вернуть его содержимое как `Blob`. */
export const fetchBlob = async (url: string): Promise<Blob> =>
  (await fetch(url)).blob();
