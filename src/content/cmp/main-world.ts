/**
 * CMP Main-World Script (cmp.wildberries.ru)
 *
 * Injected into the page's JavaScript context (MAIN world) so it can
 * monkey-patch browser APIs that the extension needs to observe.
 *
 * Currently it installs the localStorage.setItem interceptor, which emits
 * bridge events whenever the host page writes to localStorage. This lets
 * the isolated-world content script react to token/auth changes made by
 * the Wildberries CMP application.
 *
 * Original files:
 *   Entry:  assets/CRvT0sT6.js
 *   Module: js/B23hOL-2.js  ->  js/DU3GqCtv.js
 */

import { installLocalStorageInterceptor } from "@/shared/bridge/event-emitter";

installLocalStorageInterceptor();
