/**
 * Fetch middleware that intercepts Wildberries catalogue search API calls
 * (`/common/v18/search`) and modifies request parameters based on the
 * user's extension settings.
 *
 * This middleware runs in the MAIN world (page JS context) inside the
 * fetch interceptor pipeline.  It allows the extension to:
 *
 *   - Override the `appType` query parameter (Web / Android / iOS)
 *   - Strip the `authorization` header when the user disables auth
 *   - Remove user-data headers and personalisation params when disabled
 *   - Strip A/B testing split parameters when disabled
 *
 * Original file: js/CiERx-fr.js (export `i` -> `b`)
 */

import type {
  NormalizedFetchArgs,
  FetchMiddlewareContext,
  FetchMiddleware,
} from "@/shared/bridge/fetch-interceptor";
import { AppType } from "@/shared/enums";

// ── Settings types ──────────────────────────────────────────────────────

export interface SearchSettings {
  appType: AppType;
  withAuth: boolean;
  withAbTesting: boolean;
  withPersonalization: boolean;
}

// ── Local-storage keys for persisted settings ───────────────────────────

const SETTINGS_LOCAL_STORAGE_KEY = "evirma-search-settings";
const SPLIT_INFO_LOCAL_STORAGE_KEY = "evirma-split-info";

const DEFAULT_SETTINGS: SearchSettings = {
  appType: AppType.Web,
  withAuth: true,
  withAbTesting: false,
  withPersonalization: false,
};

// ── Read persisted settings ─────────────────────────────────────────────

const storedJson = localStorage.getItem(SETTINGS_LOCAL_STORAGE_KEY);
const settings: SearchSettings = storedJson
  ? JSON.parse(storedJson)
  : DEFAULT_SETTINGS;

// ── Middleware implementation ────────────────────────────────────────────

/**
 * Intercepts requests to the WB search endpoint and applies the user's
 * extension settings to query parameters and headers.
 */
export const searchRequestMiddleware: FetchMiddleware = async (
  { url, init }: NormalizedFetchArgs,
  context: FetchMiddlewareContext,
): Promise<void> => {
  // Only intercept the catalogue search API
  if (!url.pathname.includes("/common/v18/search")) {
    return;
  }

  const headers = new Headers(init.headers);
  const hasAuthorization = headers.has("authorization");

  // 1. Override appType if configured
  if (settings.appType) {
    url.searchParams.set("appType", settings.appType.toString());
  }

  // 2. Handle auth settings
  if (hasAuthorization) {
    if (!settings.withAuth) {
      headers.delete("authorization");
      headers.set("x-userid", "0");
    }

    if (!settings.withPersonalization || !settings.withAuth) {
      headers.delete("x-userdata");
      url.searchParams.delete("uclusters");
    }
  }

  // 3. Handle A/B testing
  if (!settings.withAbTesting) {
    const splitInfoJson = localStorage.getItem(SPLIT_INFO_LOCAL_STORAGE_KEY) || "{}";
    const splitInfo = JSON.parse(splitInfoJson);

    splitInfo.splitInfo?.search?.forEach(({ key }: { key: string }) => {
      url.searchParams.delete(key);
    });

    if (url.searchParams.has("ab_testing", "false")) {
      url.searchParams.set("ab_testing", "false");
    }
  }

  // Perform the actual fetch with modified parameters
  context.setResponse(
    await context.originalFetch(url, { ...init, headers }),
  );
};
