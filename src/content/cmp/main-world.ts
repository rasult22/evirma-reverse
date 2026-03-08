/**
 * Скрипт MAIN world для CMP (cmp.wildberries.ru)
 *
 * Внедряется в JavaScript-контекст страницы (MAIN world), чтобы иметь
 * возможность монки-патчить браузерные API, за которыми расширению нужно наблюдать.
 *
 * В настоящее время устанавливает перехватчик localStorage.setItem, который генерирует
 * bridge-события при каждой записи страницы в localStorage. Это позволяет
 * контент-скрипту изолированного мира реагировать на изменения токена/авторизации,
 * производимые приложением Wildberries CMP.
 *
 * Оригинальные файлы:
 *   Точка входа: assets/CRvT0sT6.js
 *   Модуль:      js/B23hOL-2.js  ->  js/DU3GqCtv.js
 */

import { installLocalStorageInterceptor } from "@/shared/bridge/event-emitter";

installLocalStorageInterceptor();
