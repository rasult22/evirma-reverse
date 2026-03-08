/**
 * MAIN world script for www.wildberries.ru
 *
 * This script runs in the page's JavaScript context (not the extension's
 * isolated world). It installs two interceptors:
 *
 * 1. **localStorage interceptor** -- monkey-patches `localStorage.setItem`
 *    so writes emit CustomEvents the content-script can listen for.
 *
 * 2. **fetch interceptor** -- monkey-patches `window.fetch` to observe and
 *    optionally modify every network request/response. The WWW-specific
 *    search middleware is injected here so that the extension can control
 *    query parameters (appType, auth, personalisation, A/B testing) on
 *    Wildberries catalogue search API calls.
 *
 * Original files:
 *   entry  -- assets/9UWeNsFd.js
 *   module -- js/BEvRwJ2i.js
 */

import { installLocalStorageInterceptor } from "@/shared/bridge/event-emitter";
import { installFetchInterceptor } from "@/shared/bridge/fetch-interceptor";
import { searchRequestMiddleware } from "@/content/www/middleware/search-request";

// ── Bootstrap ───────────────────────────────────────────────────────────

/**
 * Entry point called by the MAIN world content-script loader.
 */
export function onExecute(_context?: {
  perf: { injectTime: number; loadTime: number };
}): void {
  // 1. Intercept localStorage writes so the isolated-world content script
  //    can observe storage mutations made by the host page.
  installLocalStorageInterceptor();

  // 2. Install the fetch interceptor and register the search-request
  //    middleware that tweaks catalogue search API calls based on the
  //    user's extension settings.
  const fetchInterceptor = installFetchInterceptor();
  fetchInterceptor.addHandlers([searchRequestMiddleware]);
}
