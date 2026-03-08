/**
 * React Query hooks and providers.
 * Deobfuscated from Csvu4hbP.js
 *
 * This is a wrapper/re-export layer around @tanstack/react-query,
 * providing: QueryClientProvider, useQuery, useSuspenseQuery,
 * useQueries, useSuspenseQueries, useMutation, and query options helpers.
 */

import React from 'react';

// ---------------------------------------------------------------------------
// QueryClient Context
// ---------------------------------------------------------------------------

const QueryClientContext = React.createContext<any>(undefined);

/** Returns the current QueryClient from context. Throws if none is set. */
export const useQueryClient = (): any => {
  const client = React.useContext(QueryClientContext);
  if (!client) {
    throw new Error('No QueryClient set, use QueryClientProvider to set one');
  }
  return client;
};

// ---------------------------------------------------------------------------
// QueryClientProvider
// ---------------------------------------------------------------------------

interface QueryClientProviderProps {
  client: any;
  children: React.ReactNode;
}

/**
 * Provides a QueryClient to descendant components.
 * Mounts/unmounts the client on lifecycle.
 */
export const QueryClientProvider: React.FC<QueryClientProviderProps> = ({ client, children }) => {
  React.useEffect(() => {
    client.mount();
    return () => {
      client.unmount();
    };
  }, [client]);

  return React.createElement(QueryClientContext.Provider, { value: client }, children);
};

// ---------------------------------------------------------------------------
// IsRestoring Context (for SSR hydration)
// ---------------------------------------------------------------------------

const IsRestoringContext = React.createContext<boolean>(false);

export const useIsRestoring = (): boolean => React.useContext(IsRestoringContext);

// ---------------------------------------------------------------------------
// Error Reset Boundary
// ---------------------------------------------------------------------------

interface ErrorResetBoundaryValue {
  clearReset: () => void;
  reset: () => void;
  isReset: () => boolean;
}

function createErrorResetBoundary(): ErrorResetBoundaryValue {
  let wasReset = false;
  return {
    clearReset: () => {
      wasReset = false;
    },
    reset: () => {
      wasReset = true;
    },
    isReset: () => wasReset,
  };
}

const ErrorResetBoundaryContext = React.createContext<ErrorResetBoundaryValue>(
  createErrorResetBoundary()
);

export const useErrorResetBoundary = (): ErrorResetBoundaryValue =>
  React.useContext(ErrorResetBoundaryContext);

interface ErrorResetBoundaryProps {
  children: React.ReactNode | ((boundary: ErrorResetBoundaryValue) => React.ReactNode);
}

export const ErrorResetBoundary: React.FC<ErrorResetBoundaryProps> = ({ children }) => {
  const [boundary] = React.useState(() => createErrorResetBoundary());

  return React.createElement(
    ErrorResetBoundaryContext.Provider,
    { value: boundary },
    typeof children === 'function' ? children(boundary) : children
  );
};

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function applyDefaultOptions(options: any, errorResetBoundary: ErrorResetBoundaryValue): void {
  if (
    (options.suspense || options.throwOnError || options.experimental_prefetchInRender) &&
    !errorResetBoundary.isReset()
  ) {
    options.retryOnMount = false;
  }
}

function clearResetOnMount(errorResetBoundary: ErrorResetBoundaryValue): void {
  React.useEffect(() => {
    errorResetBoundary.clearReset();
  }, [errorResetBoundary]);
}

function shouldThrowError({
  result,
  errorResetBoundary,
  throwOnError,
  query,
  suspense,
}: {
  result: any;
  errorResetBoundary: ErrorResetBoundaryValue;
  throwOnError: any;
  query: any;
  suspense?: boolean;
}): boolean {
  return (
    result.isError &&
    !errorResetBoundary.isReset() &&
    !result.isFetching &&
    query &&
    (suspense && result.data === undefined
      ? true
      : typeof throwOnError === 'function'
        ? throwOnError(result.error, query)
        : !!throwOnError)
  );
}

const suspenseDefaultPlaceholder = (result: any): boolean => {
  return result.state.data === undefined;
};

function applySuspenseDefaults(options: any): void {
  if (options.suspense) {
    const clampStaleTime = (value: any) => (value === 'static' ? value : Math.max(value ?? 1000, 1000));
    const originalStaleTime = options.staleTime;

    options.staleTime =
      typeof originalStaleTime === 'function'
        ? (...args: any[]) => clampStaleTime(originalStaleTime(...args))
        : clampStaleTime(originalStaleTime);

    if (typeof options.gcTime === 'number') {
      options.gcTime = Math.max(options.gcTime, 1000);
    }
  }
}

function isLoadingInitially(result: any, isRestoring: boolean): boolean {
  return result.isLoading && result.isFetching && !isRestoring;
}

function isSuspensePending(options: any, result: any): boolean {
  return !!options?.suspense && result.isPending;
}

function fetchOptimistic(options: any, observer: any, errorResetBoundary: ErrorResetBoundaryValue): any {
  return observer.fetchOptimistic(options).catch(() => {
    errorResetBoundary.clearReset();
  });
}

// No-op function for unsubscribe placeholder
const noop = () => {};

// ---------------------------------------------------------------------------
// useQueries
// ---------------------------------------------------------------------------

interface UseQueriesOptions {
  queries: any[];
  combine?: (results: any[]) => any;
  subscribed?: boolean;
  [key: string]: any;
}

export function useQueries(options: UseQueriesOptions, context?: any) {
  const { queries, ...rest } = options;
  const client = useQueryClient();
  const isRestoring = useIsRestoring();
  const errorResetBoundary = useErrorResetBoundary();

  const resolvedQueries = React.useMemo(
    () =>
      queries.map((query) => {
        const defaulted = client.defaultQueryOptions(query);
        defaulted._optimisticResults = isRestoring ? 'isRestoring' : 'optimistic';
        return defaulted;
      }),
    [queries, client, isRestoring]
  );

  resolvedQueries.forEach((query: any) => {
    applySuspenseDefaults(query);
    applyDefaultOptions(query, errorResetBoundary);
  });

  clearResetOnMount(errorResetBoundary);

  // QueriesObserver manages multi-query subscriptions
  const [observer] = React.useState(() => new (client as any).QueriesObserver(client, resolvedQueries, rest));
  const [optimisticResults, getResults, getRawResults] = observer.getOptimisticResult(resolvedQueries, rest.combine);

  const shouldSubscribe = !isRestoring && rest.subscribed !== false;

  React.useSyncExternalStore(
    React.useCallback(
      (onStoreChange: () => void) =>
        shouldSubscribe ? observer.subscribe(onStoreChange) : noop,
      [observer, shouldSubscribe]
    ),
    () => observer.getCurrentResult(),
    () => observer.getCurrentResult()
  );

  React.useEffect(() => {
    observer.setQueries(resolvedQueries, rest);
  }, [resolvedQueries, rest, observer]);

  // Handle suspense promises
  const suspensePromises = optimisticResults.some((result: any, index: number) =>
    isSuspensePending(resolvedQueries[index], result)
  )
    ? optimisticResults.flatMap((result: any, index: number) => {
        const queryOptions = resolvedQueries[index];
        if (!queryOptions) return [];

        const queryObserver = new (client as any).QueryObserver(client, queryOptions);
        if (isSuspensePending(queryOptions, result)) {
          return fetchOptimistic(queryOptions, queryObserver, errorResetBoundary);
        }
        if (isLoadingInitially(result, isRestoring)) {
          fetchOptimistic(queryOptions, queryObserver, errorResetBoundary);
        }
        return [];
      })
    : [];

  if (suspensePromises.length > 0) {
    throw Promise.all(suspensePromises);
  }

  // Handle error throwing
  const errorResult = optimisticResults.find((result: any, index: number) => {
    const queryOptions = resolvedQueries[index];
    return (
      queryOptions &&
      shouldThrowError({
        result,
        errorResetBoundary,
        throwOnError: queryOptions.throwOnError,
        query: client.getQueryCache().get(queryOptions.queryHash),
        suspense: queryOptions.suspense,
      })
    );
  });

  if (errorResult?.error) {
    throw errorResult.error;
  }

  return getResults(getRawResults());
}

// ---------------------------------------------------------------------------
// Core useBaseQuery (shared logic for useQuery/useSuspenseQuery)
// ---------------------------------------------------------------------------

function useBaseQuery(options: any, ObserverClass: any) {
  const isRestoring = useIsRestoring();
  const errorResetBoundary = useErrorResetBoundary();
  const client = useQueryClient();

  const defaultedOptions = client.defaultQueryOptions(options);

  // Apply experimental hooks
  client.getDefaultOptions().queries?._experimental_beforeQuery?.(defaultedOptions);

  defaultedOptions._optimisticResults = isRestoring ? 'isRestoring' : 'optimistic';

  applySuspenseDefaults(defaultedOptions);
  applyDefaultOptions(defaultedOptions, errorResetBoundary);
  clearResetOnMount(errorResetBoundary);

  const isNewQuery = !client.getQueryCache().get(defaultedOptions.queryHash);
  const [observer] = React.useState(() => new ObserverClass(client, defaultedOptions));
  const result = observer.getOptimisticResult(defaultedOptions);

  const shouldSubscribe = !isRestoring && options.subscribed !== false;

  React.useSyncExternalStore(
    React.useCallback(
      (onStoreChange: () => void) => {
        const unsubscribe = shouldSubscribe ? observer.subscribe(onStoreChange) : noop;
        observer.updateResult();
        return unsubscribe;
      },
      [observer, shouldSubscribe]
    ),
    () => observer.getCurrentResult(),
    () => observer.getCurrentResult()
  );

  React.useEffect(() => {
    observer.setOptions(defaultedOptions);
  }, [defaultedOptions, observer]);

  // Handle suspense
  if (isSuspensePending(defaultedOptions, result)) {
    throw fetchOptimistic(defaultedOptions, observer, errorResetBoundary);
  }

  // Handle throw on error
  if (
    shouldThrowError({
      result,
      errorResetBoundary,
      throwOnError: defaultedOptions.throwOnError,
      query: client.getQueryCache().get(defaultedOptions.queryHash),
      suspense: defaultedOptions.suspense,
    })
  ) {
    throw result.error;
  }

  // Apply experimental after-query hook
  client.getDefaultOptions().queries?._experimental_afterQuery?.(defaultedOptions, result);

  // Handle experimental prefetch in render
  if (defaultedOptions.experimental_prefetchInRender && isLoadingInitially(result, isRestoring)) {
    const promise = isNewQuery
      ? fetchOptimistic(defaultedOptions, observer, errorResetBoundary)
      : client.getQueryCache().get(defaultedOptions.queryHash)?.promise;

    promise?.catch(noop).finally(() => {
      observer.updateResult();
    });
  }

  return defaultedOptions.notifyOnChangeProps ? result : observer.trackResult(result);
}

// ---------------------------------------------------------------------------
// useQuery
// ---------------------------------------------------------------------------

/** Standard query hook — wraps @tanstack/react-query's useQuery. */
export function useQuery(options: any, context?: any) {
  return useBaseQuery(options, options._ObserverClass || getQueryObserverClass());
}

// Placeholder for the actual QueryObserver class reference
let _QueryObserverClass: any = null;

function getQueryObserverClass(): any {
  if (!_QueryObserverClass) {
    // In the actual bundle, this comes from the React Query internals
    throw new Error('QueryObserver class not initialized');
  }
  return _QueryObserverClass;
}

export function setQueryObserverClass(cls: any): void {
  _QueryObserverClass = cls;
}

// ---------------------------------------------------------------------------
// useSuspenseQuery
// ---------------------------------------------------------------------------

/** Suspense-enabled query hook. Always enabled, throws on pending. */
export function useSuspenseQuery(options: any, context?: any) {
  return useBaseQuery(
    {
      ...options,
      enabled: true,
      suspense: true,
      throwOnError: suspenseDefaultPlaceholder,
      placeholderData: undefined,
    },
    getQueryObserverClass()
  );
}

// ---------------------------------------------------------------------------
// useSuspenseQueries
// ---------------------------------------------------------------------------

/** Suspense-enabled multi-query hook. */
export function useSuspenseQueries(options: UseQueriesOptions) {
  return useQueries({
    ...options,
    queries: options.queries.map((query) => ({
      ...query,
      suspense: true,
      throwOnError: suspenseDefaultPlaceholder,
      enabled: true,
      placeholderData: undefined,
    })),
  });
}

// ---------------------------------------------------------------------------
// Query options helpers
// ---------------------------------------------------------------------------

/** Identity function for type-safe query options. */
export function queryOptions<T extends object>(options: T): T {
  return options;
}

/** Identity function for type-safe mutation options. */
export function mutationOptions<T extends object>(options: T): T {
  return options;
}

// ---------------------------------------------------------------------------
// useMutation
// ---------------------------------------------------------------------------

let _MutationObserverClass: any = null;

export function setMutationObserverClass(cls: any): void {
  _MutationObserverClass = cls;
}

/** Mutation hook — wraps @tanstack/react-query's useMutation. */
export function useMutation(options: any, context?: any) {
  const client = useQueryClient();
  const [observer] = React.useState(() => new _MutationObserverClass(client, options));

  React.useEffect(() => {
    observer.setOptions(options);
  }, [observer, options]);

  const result = React.useSyncExternalStore(
    React.useCallback(
      (onStoreChange: () => void) => observer.subscribe(onStoreChange),
      [observer]
    ),
    () => observer.getCurrentResult(),
    () => observer.getCurrentResult()
  );

  const mutate = React.useCallback(
    (variables: any, overrideOptions?: any) => {
      observer.mutate(variables, overrideOptions).catch(noop);
    },
    [observer]
  );

  if (
    result.error &&
    (typeof observer.options.throwOnError === 'function'
      ? observer.options.throwOnError(result.error)
      : observer.options.throwOnError)
  ) {
    throw result.error;
  }

  return { ...result, mutate, mutateAsync: result.mutate };
}

// ---------------------------------------------------------------------------
// Dummy Render component (no-op, used for compatibility)
// ---------------------------------------------------------------------------

/** A no-op component that renders nothing. Used as a placeholder. */
export const RenderNothing: React.FC = () => null;
