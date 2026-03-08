/**
 * D59klTH8.js — Main UI & Library Re-exports Module
 * ==================================================
 * Deobfuscated export map for the largest bundle (~606KB).
 *
 * This module re-exports React, ReactDOM, React Router v5, Redux Toolkit,
 * React-Redux, Redux-Saga, TanStack Query v5, Chart.js, Day.js (with plugins),
 * Zustand, Reselect, classnames, file-saver, react-hot-toast,
 * react-tag-autocomplete, rc-tooltip, lvovich (Russian declension), and
 * path-to-regexp.
 *
 * Original export key -> internal identifier -> readable name
 * -----------------------------------------------------------
 *
 * REACT CORE
 * ----------
 * r  -> L          -> React                           (the React module object)
 * R  -> ae         -> ReactDefault                    (Ln(L) — default interop wrapper)
 * a  -> Ex         -> ReactDOM_Internal               (ReactDOM production build)
 * b  -> uy         -> ReactDOM                        (Ln(Ex) — default interop)
 * e  -> Sz         -> ReactDOMClient                  ({createRoot, hydrateRoot})
 * j  -> TF         -> jsxRuntime                      (react/jsx-runtime)
 *
 * CLASSNAMES
 * ----------
 * f  -> Gi         -> classNames                      (classnames library)
 *
 * REACT ROUTER v5
 * ---------------
 * E  -> fz         -> Route                           (react-router Route component)
 * S  -> dz         -> Switch                          (react-router Switch component)
 * l  -> uz         -> MemoryRouter                    (react-router MemoryRouter)
 * B  -> cz         -> generatePath                    (react-router generatePath)
 * u  -> hz         -> useHistory                      (react-router useHistory hook)
 * af -> pz         -> useLocation                     (react-router useLocation hook)
 * F  -> gz         -> useParams                       (react-router useParams hook)
 * O  -> RF         -> pathToRegexp                    (path-to-regexp library)
 *
 * REDUX / REDUX TOOLKIT
 * ---------------------
 * L  -> Ho         -> createAction                    (RTK createAction)
 * h  -> QF         -> createSlice                     (RTK createSlice)
 * a1 -> XF         -> combineSlices                   (RTK combineSlices)
 * a3 -> GF         -> configureStore                  (RTK configureStore)
 * a5 -> KF         -> bindActionCreators              (Redux bindActionCreators)
 * s  -> DF         -> shouldThrowError                (utility: functional update)
 *
 * REACT-REDUX
 * -----------
 * a0 -> FF         -> useSelector                     (react-redux useSelector hook)
 * a4 -> jF         -> useDispatch                     (react-redux useDispatch hook)
 * a9 -> zF         -> ReduxProvider                   (react-redux Provider component)
 *
 * RESELECT
 * --------
 * k  -> WM         -> createSelector                  (reselect createSelector)
 *
 * REDUX-SAGA
 * ----------
 * A  -> oz         -> eventChannel                    (redux-saga eventChannel)
 * a2 -> az         -> createSagaMiddleware            (redux-saga middleware factory)
 * J  -> Kx         -> SAGA_CANCEL_PROMISE             (@@redux-saga/CANCEL_PROMISE symbol)
 * w  -> Ja         -> take                            (redux-saga/effects take)
 * p  -> ZF         -> put                             (redux-saga/effects put)
 * o  -> Wc         -> call                            (redux-saga/effects call)
 * z  -> Gs         -> fork                            (redux-saga/effects fork)
 * m  -> ez         -> select                          (redux-saga/effects select)
 * q  -> JF         -> all                             (redux-saga/effects all)
 * C  -> Qk         -> race                            (redux-saga/effects race)
 * a8 -> w_         -> delay                           (redux-saga/effects delay)
 * v  -> tz         -> takeEvery                       (redux-saga/effects takeEvery)
 * a7 -> nz         -> takeLatest                      (redux-saga/effects takeLatest)
 * y  -> rz         -> takeLeading                     (redux-saga/effects takeLeading)
 * t  -> sz         -> debounce                        (redux-saga/effects debounce)
 * K  -> iz         -> retry                           (redux-saga/effects retry)
 *
 * TANSTACK QUERY v5
 * -----------------
 * $  -> NF         -> QueryClient                     (TanStack QueryClient)
 * Z  -> HE         -> QueryCache                      (TanStack QueryCache)
 * _  -> BE         -> MutationCache                   (TanStack MutationCache)
 * c  -> vt         -> notifyManager                   (TanStack notifyManager)
 * d  -> NE         -> QueryObserver                   (TanStack QueryObserver)
 * M  -> AF         -> MutationObserver_TQ             (TanStack MutationObserver)
 * Q  -> IF         -> QueriesObserver                 (TanStack QueriesObserver)
 * n  -> Kn         -> noop                            (empty function utility)
 * i  -> Bo         -> isServer                        (server environment detection)
 *
 * ZUSTAND
 * -------
 * g  -> qF         -> zustandCreate                   (zustand create store)
 *
 * DAYJS + PLUGINS
 * ---------------
 * x  -> $F         -> dayjs                           (Day.js core library)
 * D  -> wz         -> dayjsCustomParseFormat          (dayjs/plugin/customParseFormat)
 * N  -> Ez         -> dayjsMinMax                     (dayjs/plugin/minMax)
 * I  -> Mz         -> dayjsWeekOfYear                 (dayjs/plugin/weekOfYear)
 * U  -> BF         -> dayjsIsBetween                  (dayjs/plugin/isBetween)
 * V  -> WF         -> dayjsIsSameOrBefore             (dayjs/plugin/isSameOrBefore)
 * T  -> HF         -> dayjsAdvancedFormat             (dayjs/plugin/advancedFormat)
 * P  -> VF         -> dayjsUtc                        (dayjs/plugin/utc)
 * NOTE: Russian locale is initialized as default via wC() call in original bundle.
 *
 * CHART.JS
 * --------
 * ab -> fg         -> Chart                           (Chart.js Chart class)
 * ac -> yz         -> ChartDataLabelsPlugin           (chartjs-plugin-datalabels)
 * ad -> bz         -> ChartComponent                  (react-chartjs-2 base component)
 * aa -> RT         -> hexParse                        (Chart.js color hexParse util)
 *
 * FILE-SAVER
 * ----------
 * H  -> Cz         -> fileSaver                       (file-saver module {saveAs})
 *
 * REACT ERROR BOUNDARY
 * --------------------
 * W  -> UF         -> ErrorBoundary                   (react-error-boundary component)
 *
 * REACT-HOT-TOAST
 * ---------------
 * Y  -> mM         -> ToastBar                        (react-hot-toast ToastBar)
 * X  -> YF         -> Toaster                         (react-hot-toast Toaster container)
 *
 * RC-TOOLTIP
 * ----------
 * a6 -> lz         -> Tooltip                         (rc-tooltip component)
 *
 * REACT-TAG-AUTOCOMPLETE
 * ----------------------
 * ae -> _z         -> ReactTags                       (react-tag-autocomplete)
 *
 * LVOVICH (Russian name declension)
 * ----------------------------------
 * G  -> xz         -> lvovich                         (incline/declension utilities)
 */

// =============================================================================
// React Core
// =============================================================================

export { default as React } from 'react';
export type { ReactNode, ReactElement, FC, ComponentType, RefObject } from 'react';
export { default as ReactDOM } from 'react-dom';
export { createRoot, hydrateRoot } from 'react-dom/client';

// =============================================================================
// React Router v5
// =============================================================================

export {
  Route,
  Switch,
  MemoryRouter,
  generatePath,
  useHistory,
  useLocation,
  useParams,
} from 'react-router';

export { pathToRegexp } from 'path-to-regexp';

// =============================================================================
// Redux Toolkit & Redux
// =============================================================================

export {
  createAction,
  createSlice,
  configureStore,
  combineSlices,
} from '@reduxjs/toolkit';

export { bindActionCreators } from 'redux';

// =============================================================================
// React-Redux
// =============================================================================

export { Provider as ReduxProvider, useSelector, useDispatch } from 'react-redux';

// =============================================================================
// Reselect
// =============================================================================

export { createSelector } from 'reselect';

// =============================================================================
// Redux-Saga
// =============================================================================

export { default as createSagaMiddleware } from 'redux-saga';
export { eventChannel } from 'redux-saga';
export {
  take,
  put,
  call,
  fork,
  select,
  all,
  race,
  delay,
  takeEvery,
  takeLatest,
  takeLeading,
  debounce,
  retry,
} from 'redux-saga/effects';

// =============================================================================
// TanStack Query v5
// =============================================================================

export {
  QueryClient,
  QueryCache,
  MutationCache,
  QueryObserver,
  QueriesObserver,
  notifyManager,
} from '@tanstack/react-query';

// Note: TanStack MutationObserver is exported as MutationObserver_TQ
// to avoid conflict with the DOM MutationObserver
export { MutationObserver as MutationObserver_TQ } from '@tanstack/react-query';

// =============================================================================
// Zustand
// =============================================================================

export { create as zustandCreate } from 'zustand';

// =============================================================================
// Day.js + Plugins
// =============================================================================

export { default as dayjs } from 'dayjs';
// Plugins (must be loaded via dayjs.extend(...) at app init)
export { default as dayjsCustomParseFormat } from 'dayjs/plugin/customParseFormat';
export { default as dayjsMinMax } from 'dayjs/plugin/minMax';
export { default as dayjsWeekOfYear } from 'dayjs/plugin/weekOfYear';
export { default as dayjsIsBetween } from 'dayjs/plugin/isBetween';
export { default as dayjsIsSameOrBefore } from 'dayjs/plugin/isSameOrBefore';
export { default as dayjsAdvancedFormat } from 'dayjs/plugin/advancedFormat';
export { default as dayjsUtc } from 'dayjs/plugin/utc';

// =============================================================================
// Chart.js & react-chartjs-2
// =============================================================================

export { Chart } from 'chart.js';
// Note: Uses chart.js Community (NOT Enterprise)
// The original extension may have used enterprise features

// react-chartjs-2 base chart component
export { Chart as ChartComponent } from 'react-chartjs-2';

// chartjs-plugin-datalabels
export { default as ChartDataLabelsPlugin } from 'chartjs-plugin-datalabels';

// =============================================================================
// React Error Boundary
// =============================================================================

export { ErrorBoundary } from 'react-error-boundary';

// =============================================================================
// Classnames
// =============================================================================

export { default as classNames } from 'classnames';

// =============================================================================
// File-saver
// =============================================================================

export { saveAs } from 'file-saver';

// =============================================================================
// React Hot Toast
// =============================================================================

export { Toaster, ToastBar } from 'react-hot-toast';

// =============================================================================
// RC-Tooltip
// =============================================================================

export { default as Tooltip } from 'rc-tooltip';

// =============================================================================
// React Tag Autocomplete
// =============================================================================

export { default as ReactTags } from 'react-tag-autocomplete';

// =============================================================================
// Lvovich (Russian name declension)
// =============================================================================

// @ts-expect-error — lvovich has no @types package
export * as lvovich from 'lvovich';

// =============================================================================
// Internal utilities (re-exported for use by other deobfuscated modules)
// =============================================================================

/** Noop function — used as default callback in TanStack Query */
export function noop(): void {}

/** Server environment detection — true when window is undefined */
export const isServer: boolean =
  typeof window === 'undefined' || 'Deno' in globalThis;

/**
 * Utility: resolve a value that may be a function.
 * Used by TanStack Query for throwOnError resolution.
 */
export function shouldThrowError<T extends (...args: any[]) => boolean>(
  throwOnError: boolean | T,
  params: Parameters<T>,
): boolean {
  return typeof throwOnError === 'function'
    ? throwOnError(...params)
    : !!throwOnError;
}

/**
 * Chart.js hexParse utility — parses hex color strings to {r,g,b,a}.
 */
export function hexParse(str: string): { r: number; g: number; b: number; a: number } | undefined {
  const HEX_DIGITS: Record<string, number> = {
    0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9,
    A: 10, B: 11, C: 12, D: 13, E: 14, F: 15,
    a: 10, b: 11, c: 12, d: 13, e: 14, f: 15,
  };
  const len = str.length;
  let result: { r: number; g: number; b: number; a: number } | undefined;

  if (str[0] === '#') {
    if (len === 4 || len === 5) {
      result = {
        r: 255 & HEX_DIGITS[str[1]] * 17,
        g: 255 & HEX_DIGITS[str[2]] * 17,
        b: 255 & HEX_DIGITS[str[3]] * 17,
        a: len === 5 ? HEX_DIGITS[str[4]] * 17 : 255,
      };
    } else if (len === 7 || len === 9) {
      result = {
        r: (HEX_DIGITS[str[1]] << 4) | HEX_DIGITS[str[2]],
        g: (HEX_DIGITS[str[3]] << 4) | HEX_DIGITS[str[4]],
        b: (HEX_DIGITS[str[5]] << 4) | HEX_DIGITS[str[6]],
        a: len === 9 ? (HEX_DIGITS[str[7]] << 4) | HEX_DIGITS[str[8]] : 255,
      };
    }
  }
  return result;
}

/** redux-saga CANCEL_PROMISE symbol */
export const SAGA_CANCEL_PROMISE: unique symbol = Symbol.for(
  '@@redux-saga/CANCEL_PROMISE',
) as any;
