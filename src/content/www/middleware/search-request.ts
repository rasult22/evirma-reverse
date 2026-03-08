/**
 * Fetch middleware, перехватывающий вызовы API каталога Wildberries
 * (`/common/v18/search`) и изменяющий параметры запроса в соответствии
 * с настройками расширения пользователя.
 *
 * Middleware выполняется в MAIN world (JS-контекст страницы) внутри
 * пайплайна перехватчика fetch. Позволяет расширению:
 *
 *   - Переопределять параметр `appType` (Web / Android / iOS)
 *   - Удалять заголовок `authorization`, если пользователь отключил авторизацию
 *   - Удалять заголовки пользовательских данных и параметры персонализации при отключении
 *   - Удалять параметры A/B-тестирования при их отключении
 *
 * Оригинальный файл: js/CiERx-fr.js (экспорт `i` -> `b`)
 */

import type {
  NormalizedFetchArgs,
  FetchMiddlewareContext,
  FetchMiddleware,
} from "@/shared/bridge/fetch-interceptor";
import { AppType } from "@/shared/enums";

// ── Типы настроек ───────────────────────────────────────────────────────

export interface SearchSettings {
  appType: AppType;
  withAuth: boolean;
  withAbTesting: boolean;
  withPersonalization: boolean;
}

// ── Ключи localStorage для хранения настроек ────────────────────────────

const SETTINGS_LOCAL_STORAGE_KEY = "evirma-search-settings";
const SPLIT_INFO_LOCAL_STORAGE_KEY = "evirma-split-info";

const DEFAULT_SETTINGS: SearchSettings = {
  appType: AppType.Web,
  withAuth: true,
  withAbTesting: false,
  withPersonalization: false,
};

// ── Чтение сохранённых настроек ─────────────────────────────────────────

const storedJson = localStorage.getItem(SETTINGS_LOCAL_STORAGE_KEY);
const settings: SearchSettings = storedJson
  ? JSON.parse(storedJson)
  : DEFAULT_SETTINGS;

// ── Реализация middleware ────────────────────────────────────────────────

/**
 * Перехватывает запросы к поисковому эндпоинту WB и применяет настройки
 * расширения пользователя к параметрам запроса и заголовкам.
 */
export const searchRequestMiddleware: FetchMiddleware = async (
  { url, init }: NormalizedFetchArgs,
  context: FetchMiddlewareContext,
): Promise<void> => {
  // Перехватываем только API каталогового поиска
  if (!url.pathname.includes("/common/v18/search")) {
    return;
  }

  const headers = new Headers(init.headers);
  const hasAuthorization = headers.has("authorization");

  // 1. Переопределяем appType, если задан в настройках
  if (settings.appType) {
    url.searchParams.set("appType", settings.appType.toString());
  }

  // 2. Обрабатываем настройки авторизации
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

  // 3. Обрабатываем A/B-тестирование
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

  // Выполняем фактический fetch с изменёнными параметрами
  context.setResponse(
    await context.originalFetch(url, { ...init, headers }),
  );
};
