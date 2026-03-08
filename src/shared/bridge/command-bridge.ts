/**
 * Chrome extension messaging bridge.
 *
 * Provides a typed RPC-style abstraction over `chrome.runtime.sendMessage` /
 * `chrome.runtime.onMessage` so that content-scripts, the background
 * service-worker, and the popup can call each other with named commands,
 * typed arguments, and proper abort/cancellation support.
 *
 * Two bridge flavours exist:
 *
 * 1. **CommandBridge** (`createCommandBridge` / `getCommandBridge`) --
 *    direct two-way messaging between any two contexts that share the
 *    same extension runtime.
 *
 * 2. **OriginTabCommandBridge** (`createOriginTabBridge` / `getOriginTabBridge`)
 *    -- a three-hop relay: *content-script A* -> *background* ->
 *    *content-script B* (matched by origin URL).  The background acts as a
 *    transparent "transmitter" between the two content-scripts.
 */

// ---------------------------------------------------------------------------
// Constants & Enums
// ---------------------------------------------------------------------------

/** Direction / intent of a message flowing through the bridge. */
export enum MessageType {
  /** A command invocation (request). */
  Emit = "emit",
  /** An abort notification for a previously-sent request. */
  Abort = "abort",
}

/** Status code carried in a bridge response. */
export enum ResponseStatus {
  Success = 0,
  Error = 1,
}

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

/** Shape of a message sent through `chrome.runtime.sendMessage`. */
interface BridgeMessage {
  source: string;
  type: MessageType;
  command?: string;
  args?: unknown;
  options?: BridgeMessageOptions;
  receive?: boolean;
  /** Only present for `Abort` messages. */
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

/** A serialised `Error` that can be sent over the message channel. */
interface SerializedError {
  name: string;
  message: string;
  stack?: string;
  isSerialized: true;
  cause?: SerializedError;
}

// ---------------------------------------------------------------------------
// Public option types used by callers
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
// Bridge interfaces  (returned by the factory functions)
// ---------------------------------------------------------------------------

export interface CommandBridge {
  /**
   * Send a command and wait for a response.
   *
   * @returns The result produced by the remote handler.
   */
  exec: <T = unknown>(
    command: string,
    args?: unknown,
    options?: CommandExecOptions,
  ) => Promise<T>;

  /**
   * Send a command without waiting for a response (fire-and-forget).
   */
  post: (
    command: string,
    args?: unknown,
    options?: CommandExecOptions,
  ) => Promise<void>;

  /**
   * Register a handler that will be invoked when the given command arrives.
   */
  handle: <TArgs = unknown, TResult = unknown>(
    command: string,
    handler: CommandHandler<TArgs, TResult>,
  ) => void;
}

export interface OriginTabBridge {
  /**
   * (Content-script side) Send a command to a content-script running on
   * the tab matched by `options.origin`, relayed through the background.
   */
  exec: <T = unknown>(
    command: string,
    args?: unknown,
    options?: CommandExecOptions,
  ) => Promise<T>;

  /**
   * (Content-script side) Fire-and-forget variant of {@link exec}.
   */
  post: (
    command: string,
    args?: unknown,
    options?: CommandExecOptions,
  ) => Promise<void>;

  /**
   * (Content-script side) Register a handler for commands relayed from
   * other tabs through the background.
   */
  handle: <TArgs = unknown, TResult = unknown>(
    command: string,
    handler: CommandHandler<TArgs, TResult>,
  ) => void;

  /**
   * (Background side) Start the relay listener that forwards messages
   * between content-scripts.  Must be called once from the background
   * service-worker.
   */
  transmitter: () => void;
}

// ---------------------------------------------------------------------------
// Environment helpers
// ---------------------------------------------------------------------------

/** `true` when running inside the background service-worker. */
const isBackground: boolean = typeof window === "undefined";

/** Throws if called from a content-script (i.e. not background). */
function assertBackground(): void {
  if (!isBackground) {
    throw new Error("Allow only in background-script context");
  }
}

/** Throws if called from the background (i.e. not a content-script). */
function assertContentScript(): void {
  if (isBackground) {
    throw new Error("Allow only in content-script context");
  }
}

// ---------------------------------------------------------------------------
// Error classes
// ---------------------------------------------------------------------------

/** Base error for all bridge failures. */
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

/** The message channel was closed before the handler could respond. */
export class CommandBridgeChannelCloseError extends CommandBridgeError {
  override name = "CommandBridgeChannelCloseError";

  constructor(...args: ConstructorParameters<typeof CommandBridgeError>) {
    super(...args);
    this.message =
      "Message channel closed before a response was received";
    Object.setPrototypeOf(this, CommandBridgeChannelCloseError.prototype);
  }
}

/** The extension context was invalidated (e.g. after an update). */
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
// Error detection helpers (used internally & exported for retry logic)
// ---------------------------------------------------------------------------

function hasMessage(value: unknown): value is { message: string } {
  return (
    value !== null &&
    typeof value === "object" &&
    "message" in value &&
    typeof (value as Record<string, unknown>).message === "string"
  );
}

/** Does the error look like a "channel closed" Chrome runtime error? */
export function isChannelCloseError(error: unknown): boolean {
  return (
    hasMessage(error) &&
    error.message.includes(
      "the message channel closed before a response was received",
    )
  );
}

/** Does the error look like an "Extension context invalidated" runtime error? */
export function isContextLostError(error: unknown): boolean {
  return (
    hasMessage(error) &&
    error.message.includes("Extension context invalidated.")
  );
}

// ---------------------------------------------------------------------------
// Error serialisation  (errors cannot be sent over chrome.runtime as-is)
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
 * Serialise an `Error` (and its full `.cause` chain) into a plain object
 * that can safely travel through `chrome.runtime.sendMessage`.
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

    // Wire up the first pending link that still lacks a value.
    if (pendingLinks.length > 0 && !serialized.cause) {
      const link = pendingLinks.shift()!;
      link.parent[link.key] = serialized;
    }

    if (stack.length === 0 && pendingLinks.length === 0) {
      return serialized;
    }
  }

  throw new Error("Unexpected state in serialization logic.");
}

/**
 * Reconstruct an `Error` (and its `.cause` chain) from a
 * {@link SerializedError} produced by {@link serializeError}.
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
// Abort-signal management  (request-scoped, keyed by signalId)
// ---------------------------------------------------------------------------

/**
 * Maps a random signal-ID to an `AbortController` so that a remote
 * `Abort` message can cancel the local work.
 */
const remoteSignalControllers = new Map<string, AbortController>();

/**
 * Register an external `AbortSignal` for a new request.
 *
 * Returns a unique `signalId` that the remote side can reference when it
 * wants to abort this request.  If `signal` is already aborted an error is
 * thrown immediately (standard `AbortSignal` contract).
 */
function registerAbortSignal(
  signal: AbortSignal | undefined,
  onAbort?: (signalId: string) => void,
): string | undefined {
  if (!signal) return undefined;
  signal.throwIfAborted();
  const signalId = globalThis.crypto.randomUUID();
  // Store mapping so the WeakMap in the original code isn't needed -- we
  // use the strong map `remoteSignalControllers` for the receiving side.
  const controllerMap = new WeakMap<AbortSignal, string>();
  controllerMap.set(signal, signalId);
  if (onAbort) {
    signal.addEventListener("abort", () => onAbort(signalId), { once: true });
  }
  return signalId;
}

/**
 * Get (or lazily create) an `AbortSignal` that corresponds to an incoming
 * `signalId`.  The signal is aborted when the remote side sends an
 * `Abort` message with the same ID.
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

/** Clean up the abort controller for a completed request. */
function cleanupRemoteSignal(signalId: string | undefined): void {
  if (signalId) {
    remoteSignalControllers.delete(signalId);
  }
}

/**
 * Merge multiple optional `AbortSignal`s into one (same helper used
 * in the HTTP client, duplicated here to keep the module self-contained).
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
// Tab-scoped abort signals  (background only -- tied to tab lifetime)
// ---------------------------------------------------------------------------

const tabSignalControllers = new Map<number, AbortController>();

/** Get (or create) an abort signal scoped to a specific tab. */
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

/** Abort all in-flight requests for a tab that was closed. */
function onTabRemoved(tabId: number): void {
  const controller = tabSignalControllers.get(tabId);
  if (controller) {
    controller.abort();
    tabSignalControllers.delete(tabId);
  }
}

/** Abort all in-flight requests when a tab navigates away (status = loading). */
function onTabUpdated(
  tabId: number,
  changeInfo: chrome.tabs.TabChangeInfo,
): void {
  if (changeInfo.status === "loading") {
    onTabRemoved(tabId);
  }
}

// ---------------------------------------------------------------------------
// Abort listener  (handles incoming "Abort" messages)
// ---------------------------------------------------------------------------

/**
 * Build a `chrome.runtime.onMessage` listener that reacts to `Abort`
 * messages by aborting the corresponding local signal.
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
// Command handler listener factory
// ---------------------------------------------------------------------------

interface HandlerListenerConfig {
  source: string;
  command: string;
  fn: CommandHandler<any, any>;
  isBackground: boolean;
}

/**
 * Build a `chrome.runtime.onMessage` listener that dispatches a single
 * named command to the provided handler function.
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

    // Build a merged abort signal from (a) the remote signalId and
    // (b) the tab-scoped signal (background only).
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

    // Return `true` to keep the message channel open for the async response,
    // but only if the caller expects a reply.
    return message.receive as boolean | undefined;
  };
}

// ---------------------------------------------------------------------------
// CommandBridge factory
// ---------------------------------------------------------------------------

/**
 * Create a new {@link CommandBridge} bound to the given source identifier.
 *
 * Every message sent by this bridge carries `source` so that listeners on
 * the other side can filter for it.
 */
function createCommandBridge(source: string): CommandBridge {
  // -- Low-level send -------------------------------------------------------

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

  // -- Public API -----------------------------------------------------------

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

  // -- Register global abort listener & tab lifecycle listeners -------------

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
// CommandBridge singleton cache
// ---------------------------------------------------------------------------

const commandBridgeCache = new Map<string, CommandBridge>();

/**
 * Retrieve (or lazily create) a {@link CommandBridge} singleton identified
 * by `name`.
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
// Tab-ping & tab-finding helpers  (background only)
// ---------------------------------------------------------------------------

/**
 * Ping a tab to check whether it has a live content-script that can
 * respond to bridge messages.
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
 * Wait (with polling) for a tab to become responsive.
 *
 * Rejects after 15 seconds if the tab never answers a ping.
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
          "The tab opened, but we couldn't wait for it to finish loading",
        ),
      );
    }, 15_000);
  });
}

/**
 * Filter an array of tabs, keeping only those whose content-script is
 * alive and responding.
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
 * Find (or create) a tab whose URL matches the given origin, reload it if
 * necessary, and wait until its content-script is responsive.
 */
async function findOrCreateTabForOrigin(
  originUrl: string,
  bridge: CommandBridge,
): Promise<chrome.tabs.Tab> {
  const urlPattern = `${originUrl}/*`;
  let tab: chrome.tabs.Tab | undefined;

  // 1. Try fully-loaded, alive tabs first.
  let candidates = await chrome.tabs.query({
    url: urlPattern,
    status: "complete",
  });
  candidates = await filterAliveTabs(candidates, bridge);
  tab = candidates[0];
  if (tab) return tab;

  // 2. Try complete-but-inactive tabs, or unloaded (discarded) tabs.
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

  // 3. Open a brand-new background tab.
  tab = await chrome.tabs.create({ url: originUrl, active: false });
  await waitForTabReady(tab, bridge);
  return tab;
}

/**
 * De-duplicated version of {@link findOrCreateTabForOrigin} -- concurrent
 * requests for the same origin share the same in-flight promise.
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
// Helpers shared by the origin-tab bridge
// ---------------------------------------------------------------------------

/** Guard: a content-script must not send a command to itself. */
function assertDifferentOrigin(
  command: string,
  targetOrigin: string,
): void {
  if (window.origin === targetOrigin) {
    throw new Error(`Command '${command}' not allow in the same origin`);
  }
}

/** Generic async retry helper. */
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
// OriginTabBridge factory
// ---------------------------------------------------------------------------

/**
 * Create an {@link OriginTabBridge} that relays commands between
 * content-scripts running on different tabs via the background.
 */
function createOriginTabBridge(name: string): OriginTabBridge {
  const bridge = getCommandBridge(name);

  // -- Content-script side --------------------------------------------------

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

  // -- Background side (transmitter) ----------------------------------------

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

  // -- Universal: every bridge context answers "ping" -----------------------

  bridge.handle("ping", () => "pong");

  return { exec, post, handle, transmitter };
}

// ---------------------------------------------------------------------------
// OriginTabBridge singleton cache
// ---------------------------------------------------------------------------

const originTabBridgeCache = new Map<string, OriginTabBridge>();

/**
 * Retrieve (or lazily create) an {@link OriginTabBridge} singleton
 * identified by `name`.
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
// Pre-built singleton instances  (mirror the original exports)
// ---------------------------------------------------------------------------

/**
 * Bridge used by the request adapter to relay HTTP requests from
 * content-scripts to the background service-worker.
 */
export const requestAdapterBackgroundBridge: CommandBridge =
  getCommandBridge("request-adapter-background");

/**
 * Bridge used by the request adapter to relay HTTP requests from one
 * content-script to another (through the background).
 */
export const requestAdapterOriginTabBridge: OriginTabBridge =
  getOriginTabBridge("request-adapter-origin-tab");

/**
 * Bridge used by the background-side request queue.
 */
export const requestQueueBackgroundBridge: CommandBridge =
  getCommandBridge("request-queue-background-script");
