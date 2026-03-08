/**
 * Мост сообщений Chrome-расширения.
 *
 * Предоставляет типизированную RPC-абстракцию над `chrome.runtime.sendMessage` /
 * `chrome.runtime.onMessage`, позволяя content-скриптам, background
 * service-worker и popup вызывать друг друга с именованными командами,
 * типизированными аргументами и полноценной поддержкой отмены (abort).
 *
 * Существует два варианта моста:
 *
 * 1. **CommandBridge** (`createCommandBridge` / `getCommandBridge`) --
 *    прямой двусторонний обмен сообщениями между любыми двумя контекстами,
 *    разделяющими один runtime расширения.
 *
 * 2. **OriginTabCommandBridge** (`createOriginTabBridge` / `getOriginTabBridge`)
 *    -- трёхзвенный ретранслятор: *content-script A* -> *background* ->
 *    *content-script B* (совпадающий по origin URL). Background выступает
 *    прозрачным «передатчиком» между двумя content-скриптами.
 */

// ---------------------------------------------------------------------------
// Константы и перечисления
// ---------------------------------------------------------------------------

/** Направление / намерение сообщения, проходящего через мост. */
export enum MessageType {
  /** Вызов команды (запрос). */
  Emit = "emit",
  /** Уведомление об отмене ранее отправленного запроса. */
  Abort = "abort",
}

/** Код статуса в ответе моста. */
export enum ResponseStatus {
  Success = 0,
  Error = 1,
}

// ---------------------------------------------------------------------------
// Внутренние типы
// ---------------------------------------------------------------------------

/** Форма сообщения, отправляемого через `chrome.runtime.sendMessage`. */
interface BridgeMessage {
  source: string;
  type: MessageType;
  command?: string;
  args?: unknown;
  options?: BridgeMessageOptions;
  receive?: boolean;
  /** Присутствует только в сообщениях типа `Abort`. */
  signalId?: string;
}

interface BridgeMessageOptions {
  signalId?: string;
  signal?: AbortSignal;
  toTabId?: number;
  origin?: string;
  [key: string]: unknown;
}

interface BridgeResponse {
  type: ResponseStatus;
  data: unknown;
}

/** Сериализованная `Error`, которую можно передать через канал сообщений. */
interface SerializedError {
  name: string;
  message: string;
  stack?: string;
  isSerialized: true;
  cause?: SerializedError;
}

// ---------------------------------------------------------------------------
// Публичные типы опций для вызывающего кода
// ---------------------------------------------------------------------------

export interface CommandExecOptions {
  signal?: AbortSignal;
  toTabId?: number;
  origin?: string;
  [key: string]: unknown;
}

export interface CommandHandlerOptions {
  signal?: AbortSignal;
  sender: chrome.runtime.MessageSender;
  [key: string]: unknown;
}

export type CommandHandler<TArgs = unknown, TResult = unknown> = (
  args: TArgs,
  options: CommandHandlerOptions,
) => TResult | Promise<TResult>;

// ---------------------------------------------------------------------------
// Интерфейсы моста  (возвращаются фабричными функциями)
// ---------------------------------------------------------------------------

export interface CommandBridge {
  /**
   * Отправить команду и дождаться ответа.
   *
   * @returns Результат, возвращённый удалённым обработчиком.
   */
  exec: <T = unknown>(
    command: string,
    args?: unknown,
    options?: CommandExecOptions,
  ) => Promise<T>;

  /**
   * Отправить команду без ожидания ответа (fire-and-forget).
   */
  post: (
    command: string,
    args?: unknown,
    options?: CommandExecOptions,
  ) => Promise<void>;

  /**
   * Зарегистрировать обработчик, вызываемый при получении указанной команды.
   */
  handle: <TArgs = unknown, TResult = unknown>(
    command: string,
    handler: CommandHandler<TArgs, TResult>,
  ) => void;
}

export interface OriginTabBridge {
  /**
   * (Сторона content-script) Отправить команду content-скрипту, запущенному
   * во вкладке, совпадающей по `options.origin`, через ретрансляцию в background.
   */
  exec: <T = unknown>(
    command: string,
    args?: unknown,
    options?: CommandExecOptions,
  ) => Promise<T>;

  /**
   * (Сторона content-script) Вариант {@link exec} без ожидания ответа (fire-and-forget).
   */
  post: (
    command: string,
    args?: unknown,
    options?: CommandExecOptions,
  ) => Promise<void>;

  /**
   * (Сторона content-script) Зарегистрировать обработчик команд,
   * ретранслируемых из других вкладок через background.
   */
  handle: <TArgs = unknown, TResult = unknown>(
    command: string,
    handler: CommandHandler<TArgs, TResult>,
  ) => void;

  /**
   * (Сторона background) Запустить слушатель-ретранслятор, пересылающий
   * сообщения между content-скриптами. Должен вызываться один раз из
   * background service-worker.
   */
  transmitter: () => void;
}

// ---------------------------------------------------------------------------
// Вспомогательные функции для определения окружения
// ---------------------------------------------------------------------------

/** `true`, если код выполняется внутри background service-worker. */
const isBackground: boolean = typeof window === "undefined";

/** Выбрасывает исключение, если вызвана из content-скрипта (т.е. не из background). */
function assertBackground(): void {
  if (!isBackground) {
    throw new Error("Allow only in background-script context");
  }
}

/** Выбрасывает исключение, если вызвана из background (т.е. не из content-скрипта). */
function assertContentScript(): void {
  if (isBackground) {
    throw new Error("Allow only in content-script context");
  }
}

// ---------------------------------------------------------------------------
// Классы ошибок
// ---------------------------------------------------------------------------

/** Базовая ошибка для всех сбоев моста. */
export class CommandBridgeError extends Error {
  override name = "CommandBridgeError";

  constructor(cause?: unknown) {
    super();
    this.message =
      (cause as Error | undefined)?.message || "Something went wrong";
    this.cause = cause;
    Object.setPrototypeOf(this, CommandBridgeError.prototype);
  }
}

/** Канал сообщений был закрыт до того, как обработчик успел ответить. */
export class CommandBridgeChannelCloseError extends CommandBridgeError {
  override name = "CommandBridgeChannelCloseError";

  constructor(...args: ConstructorParameters<typeof CommandBridgeError>) {
    super(...args);
    this.message =
      "Message channel closed before a response was received";
    Object.setPrototypeOf(this, CommandBridgeChannelCloseError.prototype);
  }
}

/** Контекст расширения стал недействительным (например, после обновления). */
export class CommandBridgeContextLostError extends CommandBridgeError {
  override name = "CommandBridgeContextLostError";

  constructor(...args: ConstructorParameters<typeof CommandBridgeError>) {
    super(...args);
    this.message =
      "Request context was lost before the request could complete";
    Object.setPrototypeOf(this, CommandBridgeContextLostError.prototype);
  }
}

// ---------------------------------------------------------------------------
// Вспомогательные функции определения ошибок (используются внутри и экспортируются для логики повторных попыток)
// ---------------------------------------------------------------------------

function hasMessage(value: unknown): value is { message: string } {
  return (
    value !== null &&
    typeof value === "object" &&
    "message" in value &&
    typeof (value as Record<string, unknown>).message === "string"
  );
}

/** Является ли ошибка ошибкой Chrome runtime вида «channel closed»? */
export function isChannelCloseError(error: unknown): boolean {
  return (
    hasMessage(error) &&
    error.message.includes(
      "the message channel closed before a response was received",
    )
  );
}

/** Является ли ошибка ошибкой runtime вида «Extension context invalidated»? */
export function isContextLostError(error: unknown): boolean {
  return (
    hasMessage(error) &&
    error.message.includes("Extension context invalidated.")
  );
}

// ---------------------------------------------------------------------------
// Сериализация ошибок  (ошибки нельзя передавать через chrome.runtime в исходном виде)
// ---------------------------------------------------------------------------

function isSerializedError(value: unknown): value is SerializedError {
  return (
    !!value &&
    typeof value === "object" &&
    "isSerialized" in value &&
    (value as SerializedError).isSerialized === true
  );
}

/**
 * Сериализует `Error` (и всю цепочку `.cause`) в простой объект,
 * который можно безопасно передать через `chrome.runtime.sendMessage`.
 */
export function serializeError(error: Error): SerializedError {
  const stack: Error[] = [error];
  const pendingLinks: Array<{ parent: SerializedError; key: "cause" }> = [];
  const visited = new Map<Error, SerializedError>();

  while (stack.length > 0) {
    const current = stack.pop()!;
    const serialized: SerializedError = {
      name: current.name,
      message: current.message,
      stack: current.stack,
      isSerialized: true,
    };
    visited.set(current, serialized);

    const { cause } = current;
    if (cause instanceof Error) {
      stack.push(cause);
      pendingLinks.push({ parent: serialized, key: "cause" });
    }

    // Связываем первую ожидающую ссылку, у которой ещё нет значения.
    if (pendingLinks.length > 0 && !serialized.cause) {
      const link = pendingLinks.shift()!;
      link.parent[link.key] = serialized;
    }

    if (stack.length === 0 && pendingLinks.length === 0) {
      return serialized;
    }
  }

  throw new Error("Неожиданное состояние в логике сериализации.");
}

/**
 * Восстанавливает `Error` (и цепочку `.cause`) из {@link SerializedError},
 * созданного функцией {@link serializeError}.
 */
export function deserializeError(serialized: SerializedError): Error {
  const queue: Array<{
    source: SerializedError;
    target: Error;
  }> = [];

  const root = new Error(serialized.message);
  root.name = serialized.name;
  root.stack = serialized.stack;

  queue.push({ source: serialized, target: root });

  while (queue.length > 0) {
    const { source, target } = queue.pop()!;
    if (source.cause) {
      const child = new Error(source.cause.message);
      child.name = source.cause.name;
      child.stack = source.cause.stack;
      target.cause = child;
      queue.push({ source: source.cause, target: child });
    }
  }

  return root;
}

// ---------------------------------------------------------------------------
// Управление сигналами отмены  (в рамках запроса, ключ — signalId)
// ---------------------------------------------------------------------------

/**
 * Сопоставляет случайный signal-ID с `AbortController`, чтобы входящее
 * удалённое сообщение `Abort` могло отменить локальную работу.
 */
const remoteSignalControllers = new Map<string, AbortController>();

/**
 * Регистрирует внешний `AbortSignal` для нового запроса.
 *
 * Возвращает уникальный `signalId`, который удалённая сторона может
 * использовать при отмене этого запроса. Если `signal` уже отменён,
 * немедленно выбрасывается ошибка (стандартный контракт `AbortSignal`).
 */
function registerAbortSignal(
  signal: AbortSignal | undefined,
  onAbort?: (signalId: string) => void,
): string | undefined {
  if (!signal) return undefined;
  signal.throwIfAborted();
  const signalId = globalThis.crypto.randomUUID();
  // Сохраняем соответствие, чтобы не нужно было использовать WeakMap из оригинального
  // кода — для принимающей стороны используем строгий Map `remoteSignalControllers`.
  const controllerMap = new WeakMap<AbortSignal, string>();
  controllerMap.set(signal, signalId);
  if (onAbort) {
    signal.addEventListener("abort", () => onAbort(signalId), { once: true });
  }
  return signalId;
}

/**
 * Получает (или лениво создаёт) `AbortSignal`, соответствующий входящему
 * `signalId`. Сигнал отменяется, когда удалённая сторона отправляет
 * сообщение `Abort` с тем же ID.
 */
function getOrCreateRemoteSignal(
  signalId: string | undefined,
): AbortSignal | undefined {
  if (!signalId) return undefined;
  let controller = remoteSignalControllers.get(signalId);
  if (!controller) {
    controller = new AbortController();
    remoteSignalControllers.set(signalId, controller);
  }
  return controller.signal;
}

/** Удаляет abort-контроллер для завершённого запроса. */
function cleanupRemoteSignal(signalId: string | undefined): void {
  if (signalId) {
    remoteSignalControllers.delete(signalId);
  }
}

/**
 * Объединяет несколько опциональных `AbortSignal` в один (тот же хелпер
 * используется в HTTP-клиенте, продублирован здесь для самодостаточности модуля).
 */
function mergeSignals(
  ...signals: Array<AbortSignal | undefined>
): AbortSignal | undefined {
  const defined = signals.filter((s): s is AbortSignal => !!s);
  if (defined.length === 0) return undefined;
  if (typeof AbortSignal.any === "function" && defined.length > 1) {
    return AbortSignal.any(defined);
  }
  return defined[0];
}

// ---------------------------------------------------------------------------
// Сигналы отмены, привязанные к вкладке  (только background — привязаны к времени жизни вкладки)
// ---------------------------------------------------------------------------

const tabSignalControllers = new Map<number, AbortController>();

/** Получает (или создаёт) abort-сигнал, привязанный к конкретной вкладке. */
function getOrCreateTabSignal(
  tabId: number | undefined,
): AbortSignal | undefined {
  if (!tabId) return undefined;
  let controller = tabSignalControllers.get(tabId);
  if (!controller) {
    controller = new AbortController();
    tabSignalControllers.set(tabId, controller);
  }
  return controller.signal;
}

/** Отменяет все активные запросы для закрытой вкладки. */
function onTabRemoved(tabId: number): void {
  const controller = tabSignalControllers.get(tabId);
  if (controller) {
    controller.abort();
    tabSignalControllers.delete(tabId);
  }
}

/** Отменяет все активные запросы при навигации вкладки (status = loading). */
function onTabUpdated(
  tabId: number,
  changeInfo: chrome.tabs.TabChangeInfo,
): void {
  if (changeInfo.status === "loading") {
    onTabRemoved(tabId);
  }
}

// ---------------------------------------------------------------------------
// Слушатель отмены  (обрабатывает входящие сообщения «Abort»)
// ---------------------------------------------------------------------------

/**
 * Создаёт слушатель `chrome.runtime.onMessage`, реагирующий на сообщения
 * `Abort` путём отмены соответствующего локального сигнала.
 */
function createAbortListener(
  bridgeSource: string,
): (
  message: BridgeMessage,
  sender: chrome.runtime.MessageSender,
  sendResponse: (...args: unknown[]) => void,
) => boolean | undefined {
  return (message) => {
    if (message.source !== bridgeSource || message.type !== MessageType.Abort) {
      return false;
    }
    remoteSignalControllers.get(message.signalId!)?.abort();
    return message.receive as boolean | undefined;
  };
}

// ---------------------------------------------------------------------------
// Фабрика слушателей обработчиков команд
// ---------------------------------------------------------------------------

interface HandlerListenerConfig {
  source: string;
  command: string;
  fn: CommandHandler<any, any>;
  isBackground: boolean;
}

/**
 * Создаёт слушатель `chrome.runtime.onMessage`, который диспетчеризует
 * одну именованную команду в переданную функцию-обработчик.
 */
function createCommandListener(
  config: HandlerListenerConfig,
): (
  message: BridgeMessage,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: BridgeResponse) => void,
) => boolean | undefined {
  const { command, fn, source, isBackground: isBg } = config;

  return (message, sender, sendResponse) => {
    if (message.source !== source || message.type !== MessageType.Emit) {
      return false;
    }

    if (message.command !== command) return false;

    // Формируем объединённый abort-сигнал из (a) удалённого signalId и
    // (b) сигнала, привязанного к вкладке (только для background).
    const tabSignal = isBg
      ? getOrCreateTabSignal(sender.tab?.id)
      : undefined;
    const remoteSignal = getOrCreateRemoteSignal(
      message.options?.signalId as string | undefined,
    );
    const mergedSignal = mergeSignals(remoteSignal, tabSignal);

    const respond = (...args: unknown[]) => {
      if (message.receive) sendResponse(...(args as [BridgeResponse]));
    };

    (async () => {
      try {
        const handlerOptions: CommandHandlerOptions = {
          ...(message.options || {}),
          signal: mergedSignal,
          sender,
          signalId: undefined,
        };

        const result = fn(message.args, handlerOptions);
        const resolved = result instanceof Promise ? await result : result;

        respond({ type: ResponseStatus.Success, data: resolved });
      } catch (error: unknown) {
        const serialized = serializeError(error as Error);
        respond({ type: ResponseStatus.Error, data: serialized });
      } finally {
        cleanupRemoteSignal(message.options?.signalId as string | undefined);
      }
    })();

    // Возвращаем `true`, чтобы держать канал сообщений открытым для асинхронного ответа,
    // но только если вызывающая сторона ожидает ответ.
    return message.receive as boolean | undefined;
  };
}

// ---------------------------------------------------------------------------
// Фабрика CommandBridge
// ---------------------------------------------------------------------------

/**
 * Создаёт новый {@link CommandBridge}, привязанный к указанному идентификатору источника.
 *
 * Каждое сообщение, отправленное этим мостом, содержит `source`,
 * чтобы слушатели на другой стороне могли его фильтровать.
 */
function createCommandBridge(source: string): CommandBridge {
  // -- Низкоуровневая отправка -------------------------------------------------------

  const sendMessage = async ({
    command,
    args,
    options,
    receive = true,
  }: {
    command: string;
    args?: unknown;
    options?: CommandExecOptions;
    receive?: boolean;
  }): Promise<unknown> => {
    const send = (payload: BridgeMessage) => {
      if (options?.toTabId) {
        assertBackground();
        return chrome.tabs.sendMessage(options.toTabId, payload);
      }
      return chrome.runtime.sendMessage(payload);
    };

    const signalId = registerAbortSignal(options?.signal, (id) =>
      send({
        receive: false,
        source,
        signalId: id,
        type: MessageType.Abort,
      }),
    );

    try {
      const response = (await send({
        source,
        type: MessageType.Emit,
        command,
        args,
        options: { ...options, signalId },
        receive,
      })) as BridgeResponse;

      if (response.type === ResponseStatus.Error) {
        throw isSerializedError(response.data)
          ? deserializeError(response.data)
          : response.data;
      }

      return response.data;
    } catch (error: unknown) {
      if (isChannelCloseError(error)) {
        throw new CommandBridgeChannelCloseError(error);
      }
      if (isContextLostError(error)) {
        throw new CommandBridgeContextLostError(error);
      }
      throw error;
    }
  };

  // -- Публичный API -----------------------------------------------------------

  const exec = async <T = unknown>(
    command: string,
    args?: unknown,
    options?: CommandExecOptions,
  ): Promise<T> =>
    sendMessage({ command, args, options, receive: true }) as Promise<T>;

  const post = async (
    command: string,
    args?: unknown,
    options?: CommandExecOptions,
  ): Promise<void> => {
    await sendMessage({ command, args, options, receive: false });
  };

  const handle = <TArgs = unknown, TResult = unknown>(
    command: string,
    handler: CommandHandler<TArgs, TResult>,
  ): void => {
    chrome.runtime.onMessage.addListener(
      createCommandListener({
        source,
        command,
        fn: handler as CommandHandler,
        isBackground,
      }),
    );
  };

  // -- Регистрация глобального слушателя отмены и слушателей жизненного цикла вкладок -------------

  const abortListener = createAbortListener(source);
  if (!chrome.runtime.onMessage.hasListener(abortListener)) {
    chrome.runtime.onMessage.addListener(abortListener);
  }

  if (isBackground) {
    if (!chrome.tabs.onRemoved.hasListener(onTabRemoved)) {
      chrome.tabs.onRemoved.addListener(onTabRemoved);
    }
    if (!chrome.tabs.onUpdated.hasListener(onTabUpdated)) {
      chrome.tabs.onUpdated.addListener(onTabUpdated);
    }
  }

  return { exec, post, handle };
}

// ---------------------------------------------------------------------------
// Кэш синглтонов CommandBridge
// ---------------------------------------------------------------------------

const commandBridgeCache = new Map<string, CommandBridge>();

/**
 * Получает (или лениво создаёт) синглтон {@link CommandBridge},
 * идентифицируемый по `name`.
 */
export function getCommandBridge(
  name = "background-command-bridge",
): CommandBridge {
  let bridge = commandBridgeCache.get(name);
  if (!bridge) {
    bridge = createCommandBridge(name);
    commandBridgeCache.set(name, bridge);
  }
  return bridge;
}

// ---------------------------------------------------------------------------
// Вспомогательные функции пинга и поиска вкладок  (только background)
// ---------------------------------------------------------------------------

/**
 * Пингует вкладку, чтобы проверить наличие живого content-скрипта,
 * способного отвечать на сообщения моста.
 */
async function isTabAlive(
  tab: chrome.tabs.Tab,
  bridge: CommandBridge,
): Promise<boolean> {
  if (!tab.id) return false;
  try {
    return await bridge.exec<boolean>("ping", undefined, {
      toTabId: tab.id,
      origin: "@@@empty@@@",
    });
  } catch {
    return false;
  }
}

/**
 * Ожидает (с опросом) готовности вкладки к ответу.
 *
 * Отклоняет промис через 15 секунд, если вкладка так и не ответила на пинг.
 */
function waitForTabReady(
  tab: chrome.tabs.Tab,
  bridge: CommandBridge,
): Promise<chrome.tabs.Tab> {
  return new Promise((resolve, reject) => {
    let timeout: ReturnType<typeof setTimeout>;
    const interval = setInterval(async () => {
      if (await isTabAlive(tab, bridge)) {
        clearInterval(interval);
        clearTimeout(timeout);
        resolve(tab);
      }
    }, 500);

    timeout = setTimeout(() => {
      clearInterval(interval);
      clearTimeout(timeout);
      reject(
        new Error(
          "Вкладка открылась, но дождаться окончания её загрузки не удалось",
        ),
      );
    }, 15_000);
  });
}

/**
 * Фильтрует массив вкладок, оставляя только те, чей content-скрипт
 * жив и отвечает на запросы.
 */
async function filterAliveTabs(
  tabs: chrome.tabs.Tab[],
  bridge: CommandBridge,
): Promise<chrome.tabs.Tab[]> {
  const results = await Promise.all(
    tabs.map(async (tab) =>
      (await isTabAlive(tab, bridge)) ? tab : undefined,
    ),
  );
  return results.filter((t): t is chrome.tabs.Tab => !!t);
}

/**
 * Находит (или создаёт) вкладку, URL которой совпадает с указанным origin,
 * при необходимости перезагружает её и ждёт, пока content-скрипт не станет активным.
 */
async function findOrCreateTabForOrigin(
  originUrl: string,
  bridge: CommandBridge,
): Promise<chrome.tabs.Tab> {
  const urlPattern = `${originUrl}/*`;
  let tab: chrome.tabs.Tab | undefined;

  // 1. Сначала ищем полностью загруженные и живые вкладки.
  let candidates = await chrome.tabs.query({
    url: urlPattern,
    status: "complete",
  });
  candidates = await filterAliveTabs(candidates, bridge);
  tab = candidates[0];
  if (tab) return tab;

  // 2. Пробуем загруженные, но неактивные вкладки, или выгруженные (discarded).
  candidates = await chrome.tabs.query({
    url: urlPattern,
    status: "complete",
    active: false,
  });
  if (candidates.length === 0) {
    candidates = await chrome.tabs.query({
      url: urlPattern,
      status: "unloaded",
    });
  }
  tab = candidates[0];

  if (tab?.id) {
    await chrome.tabs.reload(tab.id);
    await waitForTabReady(tab, bridge);
    return tab;
  }

  // 3. Открываем совершенно новую фоновую вкладку.
  tab = await chrome.tabs.create({ url: originUrl, active: false });
  await waitForTabReady(tab, bridge);
  return tab;
}

/**
 * Дедуплицированная версия {@link findOrCreateTabForOrigin} -- конкурентные
 * запросы для одного и того же origin разделяют единственный активный промис.
 */
const pendingTabLookups = new Map<string, Promise<chrome.tabs.Tab>>();

async function getTabForOrigin(
  originUrl: string,
  bridge: CommandBridge,
): Promise<chrome.tabs.Tab> {
  let pending = pendingTabLookups.get(originUrl);
  if (!pending) {
    pending = findOrCreateTabForOrigin(originUrl, bridge).finally(() => {
      pendingTabLookups.delete(originUrl);
    });
    pendingTabLookups.set(originUrl, pending);
  }
  return pending;
}

// ---------------------------------------------------------------------------
// Общие вспомогательные функции для origin-tab-моста
// ---------------------------------------------------------------------------

/** Защита: content-скрипт не должен отправлять команду самому себе. */
function assertDifferentOrigin(
  command: string,
  targetOrigin: string,
): void {
  if (window.origin === targetOrigin) {
    throw new Error(`Command '${command}' not allow in the same origin`);
  }
}

/** Универсальный хелпер асинхронных повторных попыток. */
async function retryAsync<T>(
  fn: () => Promise<T>,
  options?: {
    retries?: number;
    delayMs?: number;
    shouldRetry?: (error: unknown) => boolean;
  },
): Promise<T> {
  const { retries = 1, delayMs = 0, shouldRetry } = options || {};
  let lastError: unknown;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error;
      if (!(attempt < retries && (!shouldRetry || shouldRetry(lastError)))) {
        break;
      }
      if (attempt < retries && delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastError;
}

// ---------------------------------------------------------------------------
// Фабрика OriginTabBridge
// ---------------------------------------------------------------------------

/**
 * Создаёт {@link OriginTabBridge}, ретранслирующий команды между
 * content-скриптами, запущенными в разных вкладках, через background.
 */
function createOriginTabBridge(name: string): OriginTabBridge {
  const bridge = getCommandBridge(name);

  // -- Сторона content-script --------------------------------------------------

  const exec = async <T = unknown>(
    command: string,
    args?: unknown,
    options?: CommandExecOptions,
  ): Promise<T> => {
    assertContentScript();
    assertDifferentOrigin(command, options?.origin as string);
    return bridge.exec<T>("toBackground", { command, args }, options);
  };

  const post = async (
    command: string,
    args?: unknown,
    options?: CommandExecOptions,
  ): Promise<void> => {
    assertContentScript();
    assertDifferentOrigin(command, options?.origin as string);
    return bridge.post("toBackground", { command, args }, options);
  };

  const handle = <TArgs = unknown, TResult = unknown>(
    command: string,
    handler: CommandHandler<TArgs, TResult>,
  ): void => {
    assertContentScript();
    bridge.handle(
      `toContent/${command}`,
      (
        wrappedArgs: { args: TArgs },
        handlerOptions: CommandHandlerOptions,
      ) => handler(wrappedArgs.args, handlerOptions),
    );
  };

  // -- Сторона background (передатчик) ----------------------------------------

  const transmitter = (): void => {
    assertBackground();

    bridge.handle(
      "toBackground",
      async (
        payload: { command: string; args?: unknown },
        options: CommandHandlerOptions,
      ) => {
        const tab = await getTabForOrigin(
          (options as Record<string, unknown>).origin as string,
          bridge,
        );

        if (!tab.id || !options.sender.tab?.id) {
          throw new Error("tabId is empty");
        }

        return retryAsync(
          () =>
            bridge.exec(`toContent/${payload.command}`, payload, {
              ...options,
              toTabId: tab.id!,
            }),
          {
            retries: 5,
            shouldRetry: (err) =>
              isChannelCloseError(err) || isContextLostError(err),
          },
        );
      },
    );
  };

  // -- Универсально: каждый контекст моста отвечает на «ping» -----------------------

  bridge.handle("ping", () => "pong");

  return { exec, post, handle, transmitter };
}

// ---------------------------------------------------------------------------
// Кэш синглтонов OriginTabBridge
// ---------------------------------------------------------------------------

const originTabBridgeCache = new Map<string, OriginTabBridge>();

/**
 * Получает (или лениво создаёт) синглтон {@link OriginTabBridge},
 * идентифицируемый по `name`.
 */
export function getOriginTabBridge(
  name = "origin-tab-command-bridge",
): OriginTabBridge {
  let bridge = originTabBridgeCache.get(name);
  if (!bridge) {
    bridge = createOriginTabBridge(name);
    originTabBridgeCache.set(name, bridge);
  }
  return bridge;
}

// ---------------------------------------------------------------------------
// Готовые экземпляры синглтонов  (воспроизводят оригинальные экспорты)
// ---------------------------------------------------------------------------

/**
 * Мост, используемый адаптером запросов для ретрансляции HTTP-запросов
 * из content-скриптов в background service-worker.
 */
export const requestAdapterBackgroundBridge: CommandBridge =
  getCommandBridge("request-adapter-background");

/**
 * Мост, используемый адаптером запросов для ретрансляции HTTP-запросов
 * из одного content-скрипта в другой (через background).
 */
export const requestAdapterOriginTabBridge: OriginTabBridge =
  getOriginTabBridge("request-adapter-origin-tab");

/**
 * Мост, используемый очередью запросов на стороне background.
 */
export const requestQueueBackgroundBridge: CommandBridge =
  getCommandBridge("request-queue-background-script");
