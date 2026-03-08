/**
 * CustomEvent-based pub/sub system for communication between
 * MAIN world scripts and content scripts via document-level CustomEvents.
 *
 * Also patches localStorage.setItem to emit events when storage changes.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type EventCallback<T = unknown> = (payload: T) => void;

export interface EventEmitter {
  emit: <T = unknown>(eventName: string, payload: T) => void;
  addListener: <T = unknown>(
    eventName: string,
    callback: EventCallback<T>,
    options?: boolean | AddEventListenerOptions,
  ) => void;
  removeListener: <T = unknown>(
    eventName: string,
    callback: EventCallback<T>,
    options?: boolean | EventListenerOptions,
  ) => void;
  removeAllListeners: (
    eventName: string,
    options?: boolean | EventListenerOptions,
  ) => void;
}

interface EventDetail<T = unknown> {
  name: string;
  payload: T;
}

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export enum LocalStorageInterceptEvents {
  InterceptedSetItem = "intercepted-set-item",
}

export interface InterceptedSetItemPayload {
  key: string;
  value: string;
}

// ---------------------------------------------------------------------------
// Event emitter factory
// ---------------------------------------------------------------------------

/**
 * Creates a CustomEvent-based event emitter that dispatches and listens for
 * events on `document` using a single channel name.  Every emitted message
 * is wrapped in a `CustomEvent` whose `detail` carries `{ name, payload }`.
 *
 * @param channelName - The CustomEvent type string used as the channel.
 */
function createEventEmitter(channelName: string): EventEmitter {
  /**
   * Maps original listener references to their internal DOM-event wrappers
   * so that `removeListener` can correctly unsubscribe.
   */
  const listenerWrapperMap = new Map<EventCallback, EventListener>();

  /**
   * Returns (or lazily creates) the DOM EventListener wrapper that
   * corresponds to a given `callback` for a specific `eventName`.
   */
  function getOrCreateWrapper(
    eventName: string,
    callback: EventCallback,
  ): EventListener {
    let wrapper = listenerWrapperMap.get(callback);

    if (!wrapper) {
      wrapper = (domEvent: Event) => {
        if (
          domEvent instanceof CustomEvent &&
          (domEvent.detail as EventDetail).name === eventName
        ) {
          callback((domEvent.detail as EventDetail).payload);
        }
      };
      listenerWrapperMap.set(callback, wrapper);
    }

    return wrapper;
  }

  function emit<T = unknown>(eventName: string, payload: T): void {
    document.dispatchEvent(
      new CustomEvent<EventDetail<T>>(channelName, {
        detail: { name: eventName, payload },
      }),
    );
  }

  function addListener<T = unknown>(
    eventName: string,
    callback: EventCallback<T>,
    options?: boolean | AddEventListenerOptions,
  ): void {
    document.addEventListener(
      channelName,
      getOrCreateWrapper(eventName, callback as EventCallback),
      options,
    );
  }

  function removeListener<T = unknown>(
    eventName: string,
    callback: EventCallback<T>,
    options?: boolean | EventListenerOptions,
  ): void {
    document.removeEventListener(
      channelName,
      getOrCreateWrapper(eventName, callback as EventCallback),
      options,
    );
    listenerWrapperMap.delete(callback as EventCallback);
  }

  function removeAllListeners(
    _eventName: string,
    options?: boolean | EventListenerOptions,
  ): void {
    listenerWrapperMap.forEach((_wrapper, callback) => {
      removeListener(_eventName, callback, options);
    });
  }

  return { emit, addListener, removeListener, removeAllListeners };
}

// ---------------------------------------------------------------------------
// Singleton emitter instance (shared channel for the extension)
// ---------------------------------------------------------------------------

/**
 * The shared event emitter used across the extension.
 * The UUID acts as a unique, collision-free DOM event channel name.
 */
export const bridgeEmitter: EventEmitter = createEventEmitter(
  "2ee19d60-0d5f-4713-a6d9-d01abe0ee673",
);

// ---------------------------------------------------------------------------
// localStorage.setItem interceptor
// ---------------------------------------------------------------------------

const originalSetItem = localStorage.setItem.bind(localStorage);

/**
 * Monkey-patches `localStorage.setItem` so that every write also emits an
 * `InterceptedSetItem` event through the bridge emitter. This allows
 * content scripts to react to storage changes made by the host page.
 */
export function installLocalStorageInterceptor(): void {
  localStorage.setItem = async function (...args: [string, string]) {
    const result = originalSetItem(...args);
    const [key, value] = args;

    bridgeEmitter.emit<InterceptedSetItemPayload>(
      LocalStorageInterceptEvents.InterceptedSetItem,
      { key, value },
    );

    return result;
  } as Storage["setItem"];
}
