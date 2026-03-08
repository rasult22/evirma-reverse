/**
 * Скрипт MAIN world для seller.wildberries.ru.
 *
 * Оригинальные файлы:
 *   - assets/DQ1Pim6d.js  (загрузчик-бутстрап, выполняется в MAIN world)
 *   - js/BWssyd18.js      (устанавливает перехватчики, загружается DQ1Pim6d.js)
 *   - js/DU3GqCtv.js      (перехватчик localStorage + эмиттер событий)
 *   - js/RwTJjIe1.js      (перехватчик fetch)
 *   - js/YTdlbIqx.js      (парсер тела ответа, используется перехватчиком fetch)
 *
 * Скрипт выполняется в JavaScript-контексте страницы (MAIN world), что даёт ему
 * прямой доступ к `window.fetch`, `localStorage` и другим встроенным API страницы.
 * Устанавливает два перехватчика:
 *
 * 1. **Перехватчик localStorage** -- монки-патчит `localStorage.setItem`
 *    так, чтобы каждая запись также генерировала `CustomEvent` через общий
 *    bridge-эмиттер. Это позволяет контент-скрипту (изолированный мир)
 *    наблюдать за изменениями хранилища, производимыми личным кабинетом продавца WB.
 *
 * 2. **Перехватчик fetch** -- монки-патчит `window.fetch` для запуска
 *    middleware-пайплайна вокруг каждого сетевого запроса с генерацией событий
 *    как для исходящих запросов, так и для входящих ответов. Позволяет контент-скрипту
 *    наблюдать за API-вызовами личного кабинета продавца WB.
 *
 * Оба перехватчика общаются с контент-скриптом изолированного мира через
 * `CustomEvent`-ы на уровне `document`, используя фиксированный UUID в качестве имени канала.
 */

import {
  installLocalStorageInterceptor,
  bridgeEmitter,
  LocalStorageInterceptEvents,
} from "@/shared/bridge/event-emitter";
import type {
  EventEmitter,
  InterceptedSetItemPayload,
} from "@/shared/bridge/event-emitter";

import {
  installFetchInterceptor,
  FetchInterceptEvents,
} from "@/shared/bridge/fetch-interceptor";
import type {
  FetchInterceptorHandle,
  FetchMiddleware,
  NormalizedFetchArgs,
  FetchMiddlewareContext,
  InterceptedRequestDetail,
  InterceptedResponseDetail,
  InterceptedRequestResponseDetail,
} from "@/shared/bridge/fetch-interceptor";

// ---------------------------------------------------------------------------
// Типы
// ---------------------------------------------------------------------------

interface PerformanceInfo {
  injectTime: number;
  loadTime: number;
}

// ---------------------------------------------------------------------------
// Установка перехватчиков
// ---------------------------------------------------------------------------

/**
 * Устанавливает все перехватчики MAIN world для страницы продавца.
 *
 * Это основной побочный эффект данного модуля. При выполнении скрипта
 * в MAIN world:
 *   1. `localStorage.setItem` патчится для генерации bridge-событий.
 *   2. `window.fetch` патчится для генерации bridge-событий на каждый
 *      запрос и ответ.
 *
 * Контент-скрипт изолированного мира слушает эти события, чтобы
 * наблюдать за сетевым трафиком и записями в хранилище личного кабинета продавца.
 */
function installInterceptors(): void {
  installLocalStorageInterceptor();
  installFetchInterceptor();
}

// ---------------------------------------------------------------------------
// Инициализация
// ---------------------------------------------------------------------------

// Устанавливаем перехватчики сразу при загрузке модуля в MAIN world.
installInterceptors();

// ---------------------------------------------------------------------------
// Точка входа (вызывается загрузчиком с данными о производительности)
// ---------------------------------------------------------------------------

/**
 * Вызывается загрузчиком MAIN world (DQ1Pim6d.js) после динамического
 * импорта модуля. Принимает информацию о времени выполнения.
 *
 * В оригинальном коде `DQ1Pim6d.js` — самовызывающаяся функция, которая:
 *   1. Записывает `performance.now()` как `injectTime`
 *   2. Динамически импортирует этот модуль (`BWssyd18.js`)
 *   3. Вызывает `onExecute({ perf: { injectTime, loadTime } })`
 *
 * Поскольку перехватчики уже установлены при загрузке модуля (выше),
 * эта функция служит только хуком жизненного цикла для отслеживания производительности.
 */
export function onExecute(perf?: { perf: PerformanceInfo }): void {
  if (perf) {
    console.debug(
      "[EVIRMA2] Seller MAIN world interceptors installed",
      `inject: ${perf.perf.injectTime.toFixed(2)}ms`,
      `load: ${perf.perf.loadTime.toFixed(2)}ms`,
    );
  }
}

// ---------------------------------------------------------------------------
// Реэкспорты (чтобы потребители могли получить доступ к типам эмиттера/перехватчика)
// ---------------------------------------------------------------------------

export {
  // Эмиттер событий
  bridgeEmitter,
  LocalStorageInterceptEvents,
  type EventEmitter,
  type InterceptedSetItemPayload,

  // Перехватчик fetch
  FetchInterceptEvents,
  type FetchInterceptorHandle,
  type FetchMiddleware,
  type NormalizedFetchArgs,
  type FetchMiddlewareContext,
  type InterceptedRequestDetail,
  type InterceptedResponseDetail,
  type InterceptedRequestResponseDetail,

  // Производительность
  type PerformanceInfo,
};
