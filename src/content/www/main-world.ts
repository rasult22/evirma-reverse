/**
 * Скрипт MAIN world для www.wildberries.ru
 *
 * Выполняется в JavaScript-контексте страницы (не в изолированном мире расширения).
 * Устанавливает два перехватчика:
 *
 * 1. **Перехватчик localStorage** -- монки-патчит `localStorage.setItem`
 *    так, чтобы записи генерировали CustomEvent-ы, которые может слушать контент-скрипт.
 *
 * 2. **Перехватчик fetch** -- монки-патчит `window.fetch` для наблюдения и
 *    опционального изменения каждого сетевого запроса/ответа. Здесь же подключается
 *    WWW-специфичный поисковый middleware, позволяющий расширению управлять
 *    параметрами запроса (appType, авторизация, персонализация, A/B-тесты)
 *    при обращениях к API каталога Wildberries.
 *
 * Оригинальные файлы:
 *   точка входа -- assets/9UWeNsFd.js
 *   модуль      -- js/BEvRwJ2i.js
 */

import { installLocalStorageInterceptor } from "@/shared/bridge/event-emitter";
import { installFetchInterceptor } from "@/shared/bridge/fetch-interceptor";
import { searchRequestMiddleware } from "@/content/www/middleware/search-request";

// ── Инициализация ────────────────────────────────────────────────────────

/**
 * Точка входа, вызываемая загрузчиком контент-скрипта MAIN world.
 */
export function onExecute(_context?: {
  perf: { injectTime: number; loadTime: number };
}): void {
  // 1. Перехватываем запись в localStorage, чтобы контент-скрипт изолированного мира
  //    мог наблюдать за изменениями хранилища, производимыми страницей.
  installLocalStorageInterceptor();

  // 2. Устанавливаем перехватчик fetch и регистрируем middleware поискового запроса,
  //    который корректирует вызовы API каталога в зависимости от настроек расширения пользователя.
  const fetchInterceptor = installFetchInterceptor();
  fetchInterceptor.addHandlers([searchRequestMiddleware]);
}
