/**
 * Marketplace search settings and WB search request interceptor.
 * Deobfuscated from CiERx-fr.js
 *
 * Manages search configuration (appType, auth, A/B testing, personalization)
 * and intercepts WB search API requests to modify headers/params based on settings.
 */

import { appConfig } from '../utils/constants'; // mapped from ./BKLOnF_E.js

// ---------------------------------------------------------------------------
// Entity Path Builder
// ---------------------------------------------------------------------------

/**
 * Creates a chainable entity path builder.
 * Each call appends a segment: createEntityPath("detail")("sub") => "entity/marketplace/detail/sub"
 * Calling with no argument or undefined returns the current path string.
 */
export const createEntityPath = (basePath: string) => {
  const build = (currentPath: string) =>
    function (segment?: string): any {
      if (segment === undefined) return currentPath;
      if (segment) return build(`${currentPath}/${segment}`);
      return currentPath;
    };
  return build(basePath);
};

const marketplacePath = createEntityPath('entity/marketplace');

// ---------------------------------------------------------------------------
// WB App Type Enum
// ---------------------------------------------------------------------------

export enum AppType {
  ALL = 0,
  Web = 1,
  Android = 32,
  IOS = 64,
}

export enum Currency {
  Rub = 'rub',
}

export enum Spp {
  Default = '31',
}

// ---------------------------------------------------------------------------
// Search Settings Model
// ---------------------------------------------------------------------------

const searchSettingsPath = marketplacePath('search-settings');

export interface SearchSettings {
  appType: AppType;
  withAuth: boolean;
  withAbTesting: boolean;
  withPersonalization: boolean;
}

export const searchSettingsConfig = {
  modelName: searchSettingsPath(),
  localStorageKey: {
    data: `${appConfig.appName}/${searchSettingsPath()}/v3`,
    splitInfo: 'splitInfoV2',
  },
  defaultSettings: {
    appType: AppType.Web,
    withAuth: true,
    withAbTesting: false,
    withPersonalization: false,
  } as SearchSettings,
};

// Load persisted settings from localStorage (or use defaults)
const persistedJson = localStorage.getItem(searchSettingsConfig.localStorageKey.data);
const currentSettings: SearchSettings = persistedJson
  ? JSON.parse(persistedJson)
  : searchSettingsConfig.defaultSettings;

// ---------------------------------------------------------------------------
// WB Search Request Interceptor
// ---------------------------------------------------------------------------

interface InterceptedRequest {
  url: URL;
  init: RequestInit;
}

interface InterceptContext {
  setResponse: (response: Response) => void;
  originalFetch: typeof fetch;
}

/**
 * Intercepts Wildberries `/common/v18/search` requests to apply
 * the user's search settings (app type, auth, personalization, A/B testing).
 *
 * This runs as a fetch interceptor in the content script.
 */
export const interceptSearchRequest = async (
  { url, init }: InterceptedRequest,
  context: InterceptContext
): Promise<void> => {
  if (!url.pathname.includes('/common/v18/search')) return;

  const headers = new Headers(init.headers);
  const hasAuthorization = headers.has('authorization');

  // Set app type
  if (currentSettings.appType) {
    url.searchParams.set('appType', currentSettings.appType.toString());
  }

  // Handle auth settings
  if (hasAuthorization) {
    if (!currentSettings.withAuth) {
      headers.delete('authorization');
      headers.set('x-userid', '0');
    }

    if (!currentSettings.withPersonalization || !currentSettings.withAuth) {
      headers.delete('x-userdata');
      url.searchParams.delete('uclusters');
    }
  }

  // Handle A/B testing settings
  if (!currentSettings.withAbTesting) {
    const splitInfoRaw = localStorage.getItem(searchSettingsConfig.localStorageKey.splitInfo) || '{}';
    const splitInfo = JSON.parse(splitInfoRaw);

    splitInfo.splitInfo?.search?.forEach(({ key }: { key: string }) => {
      url.searchParams.delete(key);
    });

    if (url.searchParams.has('ab_testing', 'false')) {
      url.searchParams.set('ab_testing', 'false');
    }
  }

  // Execute the modified fetch
  context.setResponse(await context.originalFetch(url, { ...init, headers }));
};

// Re-export for use in other modules
export { AppType as WBAppType };
