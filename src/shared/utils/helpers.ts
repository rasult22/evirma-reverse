/**
 * Utility / helper functions (lodash-like utilities).
 *
 * Deobfuscated from BXmYQqcg.js – originally a bundle of hand-picked
 * lodash functions used throughout the EVIRMA 2 extension.
 *
 * Every export preserves the original single-letter alias so that
 * call-sites that import  { a, b, … }  keep working.
 */

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Unwrap an ES-module default export.
 * Used internally when the bundled lodash modules are CJS-shaped.
 */
function getDefaultExport<T>(module: T): T {
  if (
    module &&
    (module as any).__esModule &&
    Object.prototype.hasOwnProperty.call(module, 'default')
  ) {
    return (module as any).default;
  }
  return module;
}

// ---------------------------------------------------------------------------
// Exported utilities
// ---------------------------------------------------------------------------

/**
 * Splits `array` into groups of `size`.
 * If `array` can't be split evenly, the final chunk contains the remaining elements.
 *
 * Equivalent to `_.chunk`.
 */
export function chunk<T>(array: T[] | null | undefined, size = 1): T[][] {
  if (!array || !array.length || size < 1) return [];

  const length = array.length;
  const safeSize = Math.max(Math.trunc(size), 0) || 1;
  const result: T[][] = [];

  for (let i = 0; i < length; i += safeSize) {
    result.push(array.slice(i, i + safeSize));
  }

  return result;
}

/**
 * Creates an array of `array` values not included in the `excluded` arrays.
 *
 * Equivalent to `_.difference`.
 */
export function difference<T>(array: T[], ...excluded: T[][]): T[] {
  if (!array || !array.length) return [];
  if (!excluded.length) return [...array];

  const excludeSet = new Set(excluded.flat());
  return array.filter((item) => !excludeSet.has(item));
}

/**
 * Creates a debounced version of `func` that delays invocation until after
 * `wait` milliseconds have elapsed since the last time it was called.
 *
 * Supports `leading`, `trailing`, and `maxWait` options.
 *
 * Equivalent to `_.debounce`.
 */
export interface DebounceOptions {
  leading?: boolean;
  trailing?: boolean;
  maxWait?: number;
}

export interface DebouncedFunction<T extends (...args: any[]) => any> {
  (...args: Parameters<T>): ReturnType<T> | undefined;
  cancel(): void;
  flush(): ReturnType<T> | undefined;
}

export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait = 0,
  options?: DebounceOptions,
): DebouncedFunction<T> {
  let lastArgs: Parameters<T> | undefined;
  let lastThis: any;
  let result: ReturnType<T> | undefined;
  let timerId: ReturnType<typeof setTimeout> | undefined;
  let lastCallTime: number | undefined;
  let lastInvokeTime = 0;

  const leading = options?.leading ?? false;
  const trailing = options?.trailing ?? true;
  const hasMaxWait = options?.maxWait !== undefined;
  const maxWait = hasMaxWait ? Math.max(options!.maxWait!, wait) : 0;

  function invokeFunc(time: number): ReturnType<T> {
    const args = lastArgs!;
    const thisArg = lastThis;
    lastArgs = undefined;
    lastThis = undefined;
    lastInvokeTime = time;
    result = func.apply(thisArg, args);
    return result!;
  }

  function startTimer(pendingFunc: () => void, waitTime: number): void {
    timerId = setTimeout(pendingFunc, waitTime);
  }

  function leadingEdge(time: number): ReturnType<T> | undefined {
    lastInvokeTime = time;
    startTimer(timerExpired, wait);
    return leading ? invokeFunc(time) : result;
  }

  function remainingWait(time: number): number {
    const timeSinceLastCall = time - (lastCallTime ?? 0);
    const timeSinceLastInvoke = time - lastInvokeTime;
    const timeWaiting = wait - timeSinceLastCall;
    return hasMaxWait
      ? Math.min(timeWaiting, maxWait - timeSinceLastInvoke)
      : timeWaiting;
  }

  function shouldInvoke(time: number): boolean {
    const timeSinceLastCall = time - (lastCallTime ?? 0);
    const timeSinceLastInvoke = time - lastInvokeTime;
    return (
      lastCallTime === undefined ||
      timeSinceLastCall >= wait ||
      timeSinceLastCall < 0 ||
      (hasMaxWait && timeSinceLastInvoke >= maxWait)
    );
  }

  function timerExpired(): void {
    const time = Date.now();
    if (shouldInvoke(time)) {
      trailingEdge(time);
      return;
    }
    startTimer(timerExpired, remainingWait(time));
  }

  function trailingEdge(time: number): ReturnType<T> | undefined {
    timerId = undefined;
    if (trailing && lastArgs) {
      return invokeFunc(time);
    }
    lastArgs = undefined;
    lastThis = undefined;
    return result;
  }

  function cancel(): void {
    if (timerId !== undefined) clearTimeout(timerId);
    lastInvokeTime = 0;
    lastArgs = undefined;
    lastCallTime = undefined;
    lastThis = undefined;
    timerId = undefined;
  }

  function flush(): ReturnType<T> | undefined {
    return timerId === undefined ? result : trailingEdge(Date.now());
  }

  function debounced(this: any, ...args: Parameters<T>): ReturnType<T> | undefined {
    const time = Date.now();
    const isInvoking = shouldInvoke(time);

    lastArgs = args;
    lastThis = this;
    lastCallTime = time;

    if (isInvoking) {
      if (timerId === undefined) {
        return leadingEdge(lastCallTime);
      }
      if (hasMaxWait) {
        clearTimeout(timerId);
        startTimer(timerExpired, wait);
        return invokeFunc(lastCallTime);
      }
    }
    if (timerId === undefined) {
      startTimer(timerExpired, wait);
    }
    return result;
  }

  debounced.cancel = cancel;
  debounced.flush = flush;

  return debounced as DebouncedFunction<T>;
}

/**
 * Creates an array of unique values that are included in all given arrays.
 *
 * Equivalent to `_.intersection`.
 */
export function intersection<T>(...arrays: T[][]): T[] {
  if (arrays.length === 0) return [];
  if (arrays.length === 1) return uniq(arrays[0]);

  const first = arrays[0];
  if (!first || !first.length) return [];

  const sets = arrays.slice(1).map((arr) => new Set(arr));
  return first.filter((item) => sets.every((s) => s.has(item)));
}

/**
 * Creates a deep clone of `value`.
 *
 * Equivalent to `_.cloneDeep`.
 */
export function cloneDeep<T>(value: T): T {
  return structuredClone(value);
}

/**
 * Creates an object composed of keys generated from the results of running
 * each element of `collection` through `iteratee`.
 *
 * Equivalent to `_.groupBy`.
 */
export function groupBy<T>(
  collection: T[] | Record<string, T> | null | undefined,
  iteratee: ((value: T) => string | number) | string,
): Record<string, T[]> {
  const result: Record<string, T[]> = {};

  if (collection == null) return result;

  const getKey =
    typeof iteratee === 'function'
      ? iteratee
      : (item: T) => String((item as any)?.[iteratee]);

  const items: T[] = Array.isArray(collection)
    ? collection
    : Object.values(collection);

  for (const item of items) {
    const key = String(getKey(item));
    if (!result[key]) {
      result[key] = [];
    }
    result[key].push(item);
  }

  return result;
}

/**
 * Gets the value at `path` of `object`. If the resolved value is
 * `undefined`, the `defaultValue` is returned in its place.
 *
 * Equivalent to `_.get`.
 */
export function get<T = any>(
  object: any,
  path: string | (string | number)[],
  defaultValue?: T,
): T {
  if (object == null) return defaultValue as T;

  const keys = Array.isArray(path)
    ? path
    : String(path)
        .replace(/\[(\d+)\]/g, '.$1')
        .split('.')
        .filter(Boolean);

  let current: any = object;
  for (const key of keys) {
    if (current == null) return defaultValue as T;
    current = current[key];
  }

  return current === undefined ? (defaultValue as T) : current;
}

/**
 * Sets the value at `path` of `object`. If a portion of `path` doesn't
 * exist, it's created. Arrays are created for missing index properties,
 * objects for all other missing properties.
 *
 * Equivalent to `_.set`. **Mutates** the original object.
 */
export function set<T extends object>(
  object: T,
  path: string | (string | number)[],
  value: any,
): T {
  if (object == null || typeof object !== 'object') return object;

  const keys = Array.isArray(path)
    ? path
    : String(path)
        .replace(/\[(\d+)\]/g, '.$1')
        .split('.')
        .filter(Boolean);

  let current: any = object;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];

    // Guard against prototype pollution
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return object;
    }

    if (i === keys.length - 1) {
      current[key] = value;
    } else {
      if (current[key] == null || typeof current[key] !== 'object') {
        // Decide whether next level should be array or object
        const nextKey = keys[i + 1];
        current[key] = typeof nextKey === 'number' || /^\d+$/.test(String(nextKey))
          ? []
          : {};
      }
      current = current[key];
    }
  }

  return object;
}

/**
 * Creates an array of unique values from `array`.
 *
 * Equivalent to `_.uniq`.
 */
export function uniq<T>(array: T[] | null | undefined): T[] {
  if (!array || !array.length) return [];
  return [...new Set(array)];
}

/**
 * Creates a duplicate-free version of `array` using `iteratee` to produce
 * the value to compare by.
 *
 * Equivalent to `_.uniqBy`.
 */
export function uniqBy<T>(
  array: T[] | null | undefined,
  iteratee: ((value: T) => any) | string,
): T[] {
  if (!array || !array.length) return [];

  const getKey =
    typeof iteratee === 'function'
      ? iteratee
      : (item: T) => (item as any)?.[iteratee];

  const seen = new Set<any>();
  const result: T[] = [];

  for (const item of array) {
    const key = getKey(item);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }

  return result;
}

/**
 * Creates a flattened array of values by running each element in
 * `collection` through `iteratee` and flattening the mapped results.
 *
 * Equivalent to `_.flatMap`.
 */
export function flatMap<T, R>(
  collection: T[] | Record<string, T> | null | undefined,
  iteratee: ((value: T, index: number | string, collection: any) => R | R[]) | string,
): R[] {
  if (collection == null) return [];

  const mapFn =
    typeof iteratee === 'function'
      ? iteratee
      : (item: T) => (item as any)?.[iteratee as string];

  const items = Array.isArray(collection)
    ? collection
    : Object.values(collection);

  const result: R[] = [];
  for (let i = 0; i < items.length; i++) {
    const mapped = mapFn(items[i], i as any, collection);
    if (Array.isArray(mapped)) {
      result.push(...mapped);
    } else {
      result.push(mapped as R);
    }
  }

  return result;
}

/**
 * Sorts `collection` by `iteratees` in the given `orders`.
 *
 * Equivalent to `_.orderBy`.
 */
export function orderBy<T>(
  collection: T[] | Record<string, T> | null | undefined,
  iteratees?: ((value: T) => any) | string | (((value: T) => any) | string)[],
  orders?: ('asc' | 'desc') | ('asc' | 'desc')[],
): T[] {
  if (collection == null) return [];

  const items = Array.isArray(collection)
    ? [...collection]
    : Object.values(collection);

  if (!iteratees) return items;

  const iterateeList = Array.isArray(iteratees) ? iteratees : [iteratees];
  const orderList = orders
    ? Array.isArray(orders)
      ? orders
      : [orders]
    : [];

  const getters = iterateeList.map((iter) =>
    typeof iter === 'function' ? iter : (item: T) => get(item, iter as string),
  );

  return items.sort((a, b) => {
    for (let i = 0; i < getters.length; i++) {
      const valA = getters[i](a);
      const valB = getters[i](b);
      const order = orderList[i] === 'desc' ? -1 : 1;

      if (valA < valB) return -1 * order;
      if (valA > valB) return 1 * order;
    }
    return 0;
  });
}

/**
 * Computes the sum of the values in `array`.
 *
 * Equivalent to `_.sum`.
 */
export function sum(array: number[] | null | undefined): number {
  if (!array || !array.length) return 0;
  let total = 0;
  for (const value of array) {
    if (value !== undefined) {
      total += value;
    }
  }
  return total;
}

/**
 * Computes the mean (average) of the values in `array`.
 *
 * Equivalent to `_.mean`.
 */
export function mean(array: number[] | null | undefined): number {
  if (!array || !array.length) return NaN;
  return sum(array) / array.length;
}

/**
 * Reference to the global object (`globalThis`).
 * The original code exported this directly; kept for backwards compatibility.
 */
export const globalRef: typeof globalThis =
  typeof globalThis !== 'undefined'
    ? globalThis
    : typeof window !== 'undefined'
      ? window
      : typeof global !== 'undefined'
        ? (global as any)
        : typeof self !== 'undefined'
          ? (self as any)
          : ({} as any);

// ---------------------------------------------------------------------------
// Re-export under original single-letter aliases
// ---------------------------------------------------------------------------

export {
  chunk as a,
  difference as b,
  globalRef as c,
  debounce as d,
  uniqBy as e,
  flatMap as f,
  getDefaultExport as g,
  get as h,
  intersection as i,
  cloneDeep as j,
  groupBy as k,
  set as l,
  mean as m,
  orderBy as o,
  sum as s,
  uniq as u,
};
