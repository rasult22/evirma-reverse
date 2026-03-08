/**
 * TanStack Query v5 Setup
 * =======================
 * Deobfuscated from D59klTH8.js — TanStack Query section.
 *
 * The original extension uses TanStack Query v5 with:
 *   - QueryClient / QueryCache / MutationCache
 *   - QueryObserver / QueriesObserver / MutationObserver
 *   - notifyManager (internal batch scheduling)
 *
 * Original export mapping (from D59klTH8.js):
 *   $  -> QueryClient
 *   Z  -> QueryCache
 *   _  -> MutationCache
 *   c  -> notifyManager
 *   d  -> QueryObserver
 *   M  -> MutationObserver (TanStack, not DOM)
 *   Q  -> QueriesObserver
 *   n  -> noop (empty function utility)
 *   i  -> isServer (environment detection)
 *   s  -> shouldThrowError (utility)
 *
 * Note: The original code uses these low-level observers directly
 * (not just useQuery/useMutation hooks), suggesting custom query
 * management logic for the extension's background/content scripts.
 */

import {
  QueryClient,
  QueryCache,
  MutationCache,
  QueryObserver,
  QueriesObserver,
  MutationObserver as TanStackMutationObserver,
  notifyManager,
} from '@tanstack/react-query';

export {
  QueryClient,
  QueryCache,
  MutationCache,
  QueryObserver,
  QueriesObserver,
  TanStackMutationObserver,
  notifyManager,
};

/** Server environment detection (export key: i) */
export const isServer: boolean =
  typeof window === 'undefined' || 'Deno' in globalThis;

/** Empty function — used as default callback (export key: n) */
export function noop(): void {}

/**
 * Resolve throwOnError option — can be a boolean or a function.
 * (export key: s)
 */
export function shouldThrowError<T extends (...args: any[]) => boolean>(
  throwOnError: boolean | T,
  params: Parameters<T>,
): boolean {
  return typeof throwOnError === 'function'
    ? throwOnError(...params)
    : !!throwOnError;
}
