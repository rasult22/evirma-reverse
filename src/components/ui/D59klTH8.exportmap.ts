/**
 * D59klTH8.js Export Map
 * ======================
 * Maps EVERY obfuscated export key to its deobfuscated name.
 *
 * Usage: When another module imports { X as Y } from "./D59klTH8.js",
 *        look up key X below to find the real library export.
 *
 * Format: exportKey -> internalVar -> readableName (package)
 */

export const D59klTH8_EXPORT_MAP = {
  // --- React Core ---
  r:   { internal: 'L',   name: 'React',                   package: 'react' },
  R:   { internal: 'ae',  name: 'ReactDefault',            package: 'react (default interop)' },
  a:   { internal: 'Ex',  name: 'ReactDOM_Internal',       package: 'react-dom' },
  b:   { internal: 'uy',  name: 'ReactDOM',                package: 'react-dom (default interop)' },
  e:   { internal: 'Sz',  name: 'ReactDOMClient',          package: 'react-dom/client' },
  j:   { internal: 'TF',  name: 'jsxRuntime',              package: 'react/jsx-runtime' },

  // --- Classnames ---
  f:   { internal: 'Gi',  name: 'classNames',              package: 'classnames' },

  // --- React Router v5 ---
  E:   { internal: 'fz',  name: 'Route',                   package: 'react-router-dom' },
  S:   { internal: 'dz',  name: 'Switch',                  package: 'react-router-dom' },
  l:   { internal: 'uz',  name: 'MemoryRouter',            package: 'react-router-dom' },
  B:   { internal: 'cz',  name: 'generatePath',            package: 'react-router-dom' },
  u:   { internal: 'hz',  name: 'useHistory',              package: 'react-router-dom' },
  af:  { internal: 'pz',  name: 'useLocation',             package: 'react-router-dom' },
  F:   { internal: 'gz',  name: 'useParams',               package: 'react-router-dom' },
  O:   { internal: 'RF',  name: 'pathToRegexp',            package: 'path-to-regexp' },

  // --- Redux Toolkit / Redux ---
  L:   { internal: 'Ho',  name: 'createAction',            package: '@reduxjs/toolkit' },
  h:   { internal: 'QF',  name: 'createSlice',             package: '@reduxjs/toolkit' },
  a1:  { internal: 'XF',  name: 'combineSlices',           package: '@reduxjs/toolkit' },
  a3:  { internal: 'GF',  name: 'configureStore',          package: '@reduxjs/toolkit' },
  a5:  { internal: 'KF',  name: 'bindActionCreators',      package: 'redux' },
  s:   { internal: 'DF',  name: 'shouldThrowError',        package: '(internal utility)' },

  // --- React-Redux ---
  a0:  { internal: 'FF',  name: 'useSelector',             package: 'react-redux' },
  a4:  { internal: 'jF',  name: 'useDispatch',             package: 'react-redux' },
  a9:  { internal: 'zF',  name: 'ReduxProvider',           package: 'react-redux' },

  // --- Reselect ---
  k:   { internal: 'WM',  name: 'createSelector',          package: 'reselect' },

  // --- Redux-Saga ---
  A:   { internal: 'oz',  name: 'eventChannel',            package: 'redux-saga' },
  a2:  { internal: 'az',  name: 'createSagaMiddleware',    package: 'redux-saga' },
  J:   { internal: 'Kx',  name: 'SAGA_CANCEL_PROMISE',     package: 'redux-saga (symbol)' },
  w:   { internal: 'Ja',  name: 'take',                    package: 'redux-saga/effects' },
  p:   { internal: 'ZF',  name: 'put',                     package: 'redux-saga/effects' },
  o:   { internal: 'Wc',  name: 'call',                    package: 'redux-saga/effects' },
  z:   { internal: 'Gs',  name: 'fork',                    package: 'redux-saga/effects' },
  m:   { internal: 'ez',  name: 'select',                  package: 'redux-saga/effects' },
  q:   { internal: 'JF',  name: 'all',                     package: 'redux-saga/effects' },
  C:   { internal: 'Qk',  name: 'race',                    package: 'redux-saga/effects' },
  a8:  { internal: 'w_',  name: 'delay',                   package: 'redux-saga/effects' },
  v:   { internal: 'tz',  name: 'takeEvery',               package: 'redux-saga/effects' },
  a7:  { internal: 'nz',  name: 'takeLatest',              package: 'redux-saga/effects' },
  y:   { internal: 'rz',  name: 'takeLeading',             package: 'redux-saga/effects' },
  t:   { internal: 'sz',  name: 'debounce',                package: 'redux-saga/effects' },
  K:   { internal: 'iz',  name: 'retry',                   package: 'redux-saga/effects' },

  // --- TanStack Query v5 ---
  $:   { internal: 'NF',  name: 'QueryClient',             package: '@tanstack/react-query' },
  Z:   { internal: 'HE',  name: 'QueryCache',              package: '@tanstack/react-query' },
  _:   { internal: 'BE',  name: 'MutationCache',           package: '@tanstack/react-query' },
  c:   { internal: 'vt',  name: 'notifyManager',           package: '@tanstack/query-core' },
  d:   { internal: 'NE',  name: 'QueryObserver',           package: '@tanstack/query-core' },
  M:   { internal: 'AF',  name: 'MutationObserver',        package: '@tanstack/query-core' },
  Q:   { internal: 'IF',  name: 'QueriesObserver',         package: '@tanstack/query-core' },
  n:   { internal: 'Kn',  name: 'noop',                    package: '(internal utility)' },
  i:   { internal: 'Bo',  name: 'isServer',                package: '(internal utility)' },

  // --- Zustand ---
  g:   { internal: 'qF',  name: 'zustandCreate',           package: 'zustand' },

  // --- Day.js + Plugins ---
  x:   { internal: '$F',  name: 'dayjs',                   package: 'dayjs' },
  D:   { internal: 'wz',  name: 'dayjsCustomParseFormat',  package: 'dayjs/plugin/customParseFormat' },
  N:   { internal: 'Ez',  name: 'dayjsMinMax',             package: 'dayjs/plugin/minMax' },
  I:   { internal: 'Mz',  name: 'dayjsWeekOfYear',         package: 'dayjs/plugin/weekOfYear' },
  U:   { internal: 'BF',  name: 'dayjsIsBetween',          package: 'dayjs/plugin/isBetween' },
  V:   { internal: 'WF',  name: 'dayjsIsSameOrBefore',     package: 'dayjs/plugin/isSameOrBefore' },
  T:   { internal: 'HF',  name: 'dayjsAdvancedFormat',     package: 'dayjs/plugin/advancedFormat' },
  P:   { internal: 'VF',  name: 'dayjsUtc',                package: 'dayjs/plugin/utc' },

  // --- Chart.js ---
  ab:  { internal: 'fg',  name: 'Chart',                   package: 'chart.js' },
  ac:  { internal: 'yz',  name: 'ChartDataLabelsPlugin',   package: 'chartjs-plugin-datalabels' },
  ad:  { internal: 'bz',  name: 'ChartComponent',          package: 'react-chartjs-2' },
  aa:  { internal: 'RT',  name: 'hexParse',                package: 'chart.js (internal color util)' },

  // --- File-saver ---
  H:   { internal: 'Cz',  name: 'fileSaver',               package: 'file-saver' },

  // --- React Hot Toast ---
  Y:   { internal: 'mM',  name: 'ToastBar',                package: 'react-hot-toast' },

  // --- RC-Tooltip ---
  a6:  { internal: 'lz',  name: 'Tooltip',                 package: 'rc-tooltip' },

  // --- React Tag Autocomplete ---
  ae:  { internal: '_z',  name: 'ReactTags',               package: 'react-tag-autocomplete' },

  // --- Lvovich (Russian declension) ---
  G:   { internal: 'xz',  name: 'lvovich',                 package: 'lvovich' },

  // --- React Error Boundary ---
  W:   { internal: 'UF',  name: 'ErrorBoundary',           package: 'react-error-boundary' },

  // --- React Hot Toast (Toaster container) ---
  X:   { internal: 'YF',  name: 'Toaster',                 package: 'react-hot-toast' },
} as const;

/**
 * Reverse map: given an internal variable name, get the export key
 * and human-readable name.
 */
export type ExportKey = keyof typeof D59klTH8_EXPORT_MAP;
