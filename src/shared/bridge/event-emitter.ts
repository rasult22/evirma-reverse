/**
 * Система pub/sub на основе CustomEvent для взаимодействия между
 * скриптами основного мира (MAIN world) и content-скриптами через
 * CustomEvent на уровне документа.
 *
 * Также патчит localStorage.setItem для генерации событий при изменении хранилища.
 */

// ---------------------------------------------------------------------------
// Типы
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
// Перечисления
// ---------------------------------------------------------------------------

export enum LocalStorageInterceptEvents {
  InterceptedSetItem = "intercepted-set-item",
}

export interface InterceptedSetItemPayload {
  key: string;
  value: string;
}

// ---------------------------------------------------------------------------
// Фабрика генератора событий
// ---------------------------------------------------------------------------

/**
 * Создаёт генератор событий на основе CustomEvent, который отправляет
 * и принимает события на `document` через единственное имя канала.
 * Каждое отправленное сообщение оборачивается в `CustomEvent`,
 * чей `detail` содержит `{ name, payload }`.
 *
 * @param channelName - Строка типа CustomEvent, используемая как канал.
 */
function createEventEmitter(channelName: string): EventEmitter {
  /**
   * Сопоставляет оригинальные ссылки на слушатели с их внутренними
   * обёртками DOM-событий, чтобы `removeListener` мог корректно отписаться.
   */
  const listenerWrapperMap = new Map<EventCallback, EventListener>();

  /**
   * Возвращает (или лениво создаёт) обёртку DOM EventListener,
   * соответствующую данному `callback` для конкретного `eventName`.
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
// Экземпляр синглтона генератора событий (общий канал для расширения)
// ---------------------------------------------------------------------------

/**
 * Общий генератор событий, используемый во всём расширении.
 * UUID служит уникальным, бесконфликтным именем канала DOM-событий.
 */
export const bridgeEmitter: EventEmitter = createEventEmitter(
  "2ee19d60-0d5f-4713-a6d9-d01abe0ee673",
);

// ---------------------------------------------------------------------------
// Перехватчик localStorage.setItem
// ---------------------------------------------------------------------------

const originalSetItem = localStorage.setItem.bind(localStorage);

/**
 * Monkey-патчит `localStorage.setItem` так, чтобы каждая запись также
 * генерировала событие `InterceptedSetItem` через bridge-эмиттер.
 * Это позволяет content-скриптам реагировать на изменения хранилища,
 * вносимые хост-страницей.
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
