/**
 * MAIN world script for seller.wildberries.ru.
 *
 * Original files:
 *   - assets/DQ1Pim6d.js  (bootstrap loader, runs in MAIN world)
 *   - js/BWssyd18.js      (installs interceptors, loaded by DQ1Pim6d.js)
 *   - js/DU3GqCtv.js      (localStorage interceptor + event emitter)
 *   - js/RwTJjIe1.js      (fetch interceptor)
 *   - js/YTdlbIqx.js      (response body parser, used by fetch interceptor)
 *
 * This script runs in the page's JavaScript context (MAIN world), giving it
 * direct access to the page's `window.fetch`, `localStorage`, and other
 * built-in APIs. It installs two interceptors:
 *
 * 1. **localStorage interceptor** -- Monkey-patches `localStorage.setItem`
 *    so that every write also emits a `CustomEvent` through the shared
 *    bridge emitter. This allows the content script (isolated world) to
 *    observe storage changes made by the WB seller dashboard.
 *
 * 2. **fetch interceptor** -- Monkey-patches `window.fetch` to run a
 *    middleware pipeline around every network request, emitting events for
 *    both outgoing requests and incoming responses. This lets the content
 *    script observe API calls made by the WB seller dashboard.
 *
 * Both interceptors communicate with the isolated-world content script via
 * `document`-level `CustomEvent`s using a fixed UUID as the channel name.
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
// Types
// ---------------------------------------------------------------------------

interface PerformanceInfo {
  injectTime: number;
  loadTime: number;
}

// ---------------------------------------------------------------------------
// Interceptor installation
// ---------------------------------------------------------------------------

/**
 * Install all MAIN-world interceptors for the seller page.
 *
 * This is the main side-effect of this module. When the script executes in
 * the MAIN world:
 *   1. `localStorage.setItem` is patched to emit bridge events.
 *   2. `window.fetch` is patched to emit bridge events for every request
 *      and response.
 *
 * The content script in the isolated world listens for these events to
 * observe the seller dashboard's network traffic and storage writes.
 */
function installInterceptors(): void {
  installLocalStorageInterceptor();
  installFetchInterceptor();
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

// Install interceptors immediately when this module is loaded in MAIN world.
installInterceptors();

// ---------------------------------------------------------------------------
// Entry point (called by the loader with perf timing)
// ---------------------------------------------------------------------------

/**
 * Called by the MAIN world bootstrap loader (DQ1Pim6d.js) after the module
 * has been dynamically imported. Receives performance timing information.
 *
 * In the original code, `DQ1Pim6d.js` is a self-executing function that:
 *   1. Records `performance.now()` as `injectTime`
 *   2. Dynamically imports this module (`BWssyd18.js`)
 *   3. Calls `onExecute({ perf: { injectTime, loadTime } })`
 *
 * Since the interceptors are already installed at module load time (above),
 * this function serves only as a lifecycle hook for performance tracking.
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
// Re-exports (so consumers can access the emitter/interceptor types)
// ---------------------------------------------------------------------------

export {
  // Event emitter
  bridgeEmitter,
  LocalStorageInterceptEvents,
  type EventEmitter,
  type InterceptedSetItemPayload,

  // Fetch interceptor
  FetchInterceptEvents,
  type FetchInterceptorHandle,
  type FetchMiddleware,
  type NormalizedFetchArgs,
  type FetchMiddlewareContext,
  type InterceptedRequestDetail,
  type InterceptedResponseDetail,
  type InterceptedRequestResponseDetail,

  // Performance
  type PerformanceInfo,
};
