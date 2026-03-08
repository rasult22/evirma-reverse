/**
 * Настройки поиска маркетплейса и перехватчик поисковых запросов WB.
 * Деобфусцировано из CiERx-fr.js
 *
 * Управляет конфигурацией поиска (appType, авторизация, A/B-тестирование, персонализация)
 * и перехватывает запросы к поисковому API WB для изменения заголовков/параметров
 * на основе настроек.
 */

import { appConfig } from '../utils/constants'; // соответствует ./BKLOnF_E.js

// ---------------------------------------------------------------------------
// Построитель пути сущности
// ---------------------------------------------------------------------------

/**
 * Создаёт цепочечный построитель пути сущности.
 * Каждый вызов добавляет сегмент: createEntityPath("detail")("sub") => "entity/marketplace/detail/sub"
 * Вызов без аргумента или с undefined возвращает текущую строку пути.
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
// Перечисление типов приложения WB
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
// Модель настроек поиска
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

// Загружаем сохранённые настройки из localStorage (или используем значения по умолчанию)
const persistedJson = localStorage.getItem(searchSettingsConfig.localStorageKey.data);
const currentSettings: SearchSettings = persistedJson
  ? JSON.parse(persistedJson)
  : searchSettingsConfig.defaultSettings;

// ---------------------------------------------------------------------------
// Перехватчик поисковых запросов WB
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
 * Перехватывает запросы Wildberries к `/common/v18/search` для применения
 * пользовательских настроек поиска (тип приложения, авторизация, персонализация, A/B-тестирование).
 *
 * Выполняется в виде fetch-перехватчика в контент-скрипте.
 */
export const interceptSearchRequest = async (
  { url, init }: InterceptedRequest,
  context: InterceptContext
): Promise<void> => {
  if (!url.pathname.includes('/common/v18/search')) return;

  const headers = new Headers(init.headers);
  const hasAuthorization = headers.has('authorization');

  // Устанавливаем тип приложения
  if (currentSettings.appType) {
    url.searchParams.set('appType', currentSettings.appType.toString());
  }

  // Обрабатываем настройки авторизации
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

  // Обрабатываем настройки A/B-тестирования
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

  // Выполняем модифицированный fetch-запрос
  context.setResponse(await context.originalFetch(url, { ...init, headers }));
};

// Реэкспорт для использования в других модулях
export { AppType as WBAppType };
