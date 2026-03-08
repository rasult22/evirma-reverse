/**
 * Error Boundary and domain-specific data modules.
 * Deobfuscated from BnOOFOkj.js
 *
 * This module exports:
 * - Keyword API and query hooks
 * - Promotion/creative panel data
 * - Product model transformation
 * - Search metadata hooks
 * - Plugin version check (update banner)
 * - Supplier list configuration
 * - ErrorFallback component for WB auth/session errors
 */

import React from 'react';
import classNames from 'classnames';
import { useQuery, useMutation, useSuspenseQuery } from '../shared/query/reactQueryHooks';
import {
  authenticatedRequest,
  parseKeywordData,
  queryClient,
  publicRequest,
  parseSizesFromWarehouses,
  searchApi,
  createModelName,
  promotionPanelDefaults,
  isNetworkError,
  sendQueryError,
  UnauthorizedError,
  AuthRequiredError,
} from '../shared/api/client';
import { Icon, Button, Flex, AlertMessage } from '../components/ui/core';
import { createEntityPath } from '../shared/marketplace/searchSettings';
import { appConfig } from '../shared/utils/constants';
import { DefaultErrorFallback } from '../shared/api/client'; // `K` from DB-IGGvy.js
import { useStore } from '../shared/utils/helpers'; // zustand create mapped from D59klTH8.js `g`

// ---------------------------------------------------------------------------
// Keyword API
// ---------------------------------------------------------------------------

const KEYWORD_BASE_URL = '/v1/keyword';

interface KeywordListRequest {
  keywords: string[];
  an?: boolean;
}

function fetchKeywordList(params: KeywordListRequest) {
  return authenticatedRequest({
    method: 'POST',
    url: `${KEYWORD_BASE_URL}/list`,
    data: params,
    authenticate: { withAccessToken: true, withUserData: true },
  });
}

const keywordApi = { getList: fetchKeywordList };

// ---------------------------------------------------------------------------
// Keyword data parsing
// ---------------------------------------------------------------------------

interface KeywordResponse {
  keywords: Record<string, any>;
}

function parseKeywordResponse(
  response: KeywordResponse,
  keys?: string[]
): Record<string, any> {
  return (keys || Object.keys(response.keywords)).reduce(
    (result: Record<string, any>, key: string) => {
      result[key] = key in response.keywords ? parseKeywordData(response.keywords[key]) : null;
      return result;
    },
    {}
  );
}

// ---------------------------------------------------------------------------
// Keyword model query keys
// ---------------------------------------------------------------------------

const keywordModelName = createModelName;

const keywordQueryKey = (...parts: string[]) => [keywordModelName.modelName, ...parts];

// Memoized selector factory: only picks specified keyword keys from the result
const selectorCache = new WeakMap<string[], (data: Record<string, any>) => Record<string, any>>();

function createKeywordSelector(keywords: string[]) {
  if (selectorCache.has(keywords)) return selectorCache.get(keywords)!;

  const selector = (data: Record<string, any>) => {
    const result: Record<string, any> = {};
    keywords.forEach((key) => {
      if (data[key]) result[key] = data[key];
    });
    return result;
  };

  selectorCache.set(keywords, selector);
  return selector;
}

// ---------------------------------------------------------------------------
// useKeywordList — React Query hook for keyword data
// ---------------------------------------------------------------------------

interface UseKeywordListParams {
  keywords: string[];
  trusted?: boolean;
}

export function useKeywordList({ keywords, trusted }: UseKeywordListParams) {
  const queryKey = keywordQueryKey('list');

  return useQuery({
    queryKey,
    queryFn: async () => {
      const cached = queryClient.getQueryData<Record<string, any>>(queryKey) || {};
      const missing = keywords.filter((kw) => !(kw in cached));

      if (missing.length === 0) return cached;

      const response = await keywordApi.getList({ keywords: missing, an: trusted });
      const parsed = parseKeywordResponse(response, missing);
      return { ...cached, ...parsed };
    },
    select: createKeywordSelector(keywords),
    staleTime: Infinity,
    gcTime: 3600 * 1000,
    retry: false,
  });
}

// ---------------------------------------------------------------------------
// useKeywordListMutation — mutation to fetch and cache keywords
// ---------------------------------------------------------------------------

export function useKeywordListMutation() {
  const queryKey = keywordQueryKey('list');

  return useMutation({
    mutationKey: queryKey,
    mutationFn: async ({ keywords, trusted }: { keywords: string[]; trusted?: boolean }) => {
      if (keywords.length === 0) return {};

      const cached = queryClient.getQueryData<Record<string, any>>(queryKey) || {};
      const missing = keywords.filter((kw) => !(kw in cached));

      if (missing.length === 0) return {};

      const response = await keywordApi.getList({ keywords: missing, an: trusted });
      return parseKeywordResponse(response, missing);
    },
    onSuccess: (data: Record<string, any>) => {
      const existing = queryClient.getQueryData<Record<string, any>>(queryKey) || {};
      queryClient.setQueryData(queryKey, { ...existing, ...data });
    },
    retry: false,
  });
}

// ---------------------------------------------------------------------------
// Promotion Creatives (Ad Panels)
// ---------------------------------------------------------------------------

const PROMOTIONS_DATA_URL = '/vol0/data';

function fetchPromotionCreatives() {
  return publicRequest({
    method: 'GET',
    url: `${PROMOTIONS_DATA_URL}/promotion-creatives.json`,
    queue: { limit: 1, period: 1000 },
    cache: { expiredAt: '+24h' },
  });
}

const promotionApi = { get: fetchPromotionCreatives };

interface PromotionPanel {
  id: string;
  group?: string;
  [key: string]: any;
}

interface PromotionCreativesResponse {
  panels?: PromotionPanel[];
  redPrices?: string[];
}

function parsePromotionCreatives(response?: PromotionCreativesResponse): Record<string, PromotionPanel> {
  const panelMap = (response?.panels ?? []).reduce(
    (map: Record<string, PromotionPanel>, panel) => {
      if (!map[panel.id]) map[panel.id] = panel;
      return map;
    },
    {}
  );

  return (response?.redPrices ?? []).reduce(
    (map: Record<string, PromotionPanel>, priceId) => {
      if (!map[priceId]) {
        map[priceId] = {
          ...promotionPanelDefaults.redPricePanel,
          group: promotionPanelDefaults.redPricePanel.id,
          id: priceId,
        };
      }
      return map;
    },
    panelMap
  );
}

const promotionQueryKey = (...parts: string[]) => [promotionPanelDefaults.modelName, ...parts];

/** Hook to fetch promotion creative panels. */
export function usePromotionCreatives() {
  return useQuery({
    queryKey: promotionQueryKey(),
    queryFn: async () => {
      const data = await promotionApi.get();
      return parsePromotionCreatives(data);
    },
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
}

// ---------------------------------------------------------------------------
// Product Model
// ---------------------------------------------------------------------------

interface RawProduct {
  id: number;
  brand: string;
  name: string;
  time1: number;
  time2: number;
  logs?: any;
  isNew?: boolean;
  panelPromoId?: string;
  supplierId: number;
  feedbacks: number;
  reviewRating: number;
  wh: number;
  sizes: any[];
  pics: number;
  root: number;
  subjectId?: number;
  colors?: { name: string }[];
  totalQuantity?: number;
}

interface ProductPosition {
  isAdvert: boolean;
  index: number;
}

interface Product {
  id: number;
  brand: string;
  name: string;
  deliveryTime: number;
  position: ProductPosition;
  isNew: boolean;
  promotionId?: string;
  supplierId: number;
  feedbacks: number;
  rating: number;
  warehouseId: number;
  sizes: any[];
  pics: number;
  root: number;
}

export function transformProduct({
  product,
  index,
}: {
  product: RawProduct;
  index: number;
}): Product {
  const position: ProductPosition = {
    isAdvert: !!product.logs,
    index,
  };

  return {
    id: product.id,
    brand: product.brand,
    name: product.name,
    deliveryTime: product.time1 + product.time2,
    position,
    isNew: !!product.isNew,
    promotionId: product.panelPromoId,
    supplierId: product.supplierId,
    feedbacks: product.feedbacks,
    rating: product.reviewRating,
    warehouseId: product.wh,
    sizes: product.sizes,
    pics: product.pics,
    root: product.root,
  };
}

// ---------------------------------------------------------------------------
// Advert / Rocket Icon
// ---------------------------------------------------------------------------

const advertIconStyles = { icon: 'hIuURf3' };

interface AdvertIconProps {
  value?: boolean;
}

/** Shows a rocket icon if the product is an advertisement. */
export const AdvertIcon: React.FC<AdvertIconProps> = ({ value }) => {
  if (!value) return null;
  return React.createElement(
    'span',
    { className: advertIconStyles.icon },
    React.createElement(Icon, { name: 'rocket' })
  );
};

// ---------------------------------------------------------------------------
// Product Detail Model
// ---------------------------------------------------------------------------

const detailEntityPath = createEntityPath('detail');

export const productDetailConfig = {
  modelName: detailEntityPath(),
  defaultDestination: -364001,
};

interface WarehouseMap {
  [id: number]: string;
}

interface SubjectMap {
  [id: number]: string;
}

interface ProductDetailOptions {
  warehouseMap?: WarehouseMap;
  subjectMap?: SubjectMap;
}

export function transformProductDetail(
  rawProduct: RawProduct,
  { warehouseMap, subjectMap }: ProductDetailOptions = {}
) {
  const baseProduct = transformProduct({ product: rawProduct, index: 0 });
  const sizeData = parseSizesFromWarehouses(rawProduct.sizes, warehouseMap);

  return {
    id: baseProduct.id,
    brand: baseProduct.brand,
    name: baseProduct.name,
    deliveryTime: baseProduct.deliveryTime,
    isNew: baseProduct.isNew,
    promotionId: baseProduct.promotionId,
    supplierId: baseProduct.supplierId,
    warehouseId: baseProduct.warehouseId,
    warehouse: warehouseMap?.[rawProduct.wh],
    subjectId: rawProduct.subjectId,
    subject: subjectMap?.[rawProduct.subjectId!],
    colors: rawProduct.colors?.map(({ name }) => name) ?? [],
    feedbacks: rawProduct.feedbacks,
    rating: rawProduct.reviewRating,
    totalQuantity: rawProduct.totalQuantity,
    root: baseProduct.root,
    ...sizeData,
  };
}

// ---------------------------------------------------------------------------
// Product Detail Query
// ---------------------------------------------------------------------------

const productDetailQueryKey = (...parts: any[]) => [productDetailConfig.modelName, ...parts];

interface ProductSearchParams {
  nms: number[];
  [key: string]: any;
}

export function useProductDetailList(params: ProductSearchParams) {
  return useQuery({
    queryKey: productDetailQueryKey('list', params),
    queryFn: async () => (await searchApi.search(params)).products,
    staleTime: 600 * 1000,
    gcTime: 600 * 1000,
    enabled: params.nms.length > 0,
  });
}

// ---------------------------------------------------------------------------
// Blue Button (styled variant)
// ---------------------------------------------------------------------------

const blueButtonStyles = { button: 'Ba3EFFC' };

interface BlueButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  className?: string;
}

const BlueButton: React.FC<BlueButtonProps> = ({ className, ...rest }) => {
  return React.createElement(Button, {
    className: classNames(className, blueButtonStyles.button),
    ...rest,
  });
};

// ---------------------------------------------------------------------------
// Plugin Latest Version
// ---------------------------------------------------------------------------

const pluginVersionModelName = createEntityPath('plugin-latest-version');
const pluginVersionConfig = { modelName: pluginVersionModelName() };

const PLUGIN_INFO_URL = '/v1/info';

function fetchPluginVersion() {
  return authenticatedRequest({
    method: 'GET',
    url: `${PLUGIN_INFO_URL}/plugin-version`,
    cache: { expiredAt: '+30m' },
    authenticate: { withAccessToken: true, withUserData: true },
  });
}

const pluginVersionApi = { get: fetchPluginVersion };
const pluginVersionQueryKey = (...parts: string[]) => [pluginVersionConfig.modelName, ...parts];

function usePluginLatestVersion() {
  const queryKey = pluginVersionQueryKey();
  return useQuery({
    queryKey,
    queryFn: async () => await pluginVersionApi.get(),
    staleTime: 1800 * 1000,
    gcTime: 1800 * 1000,
  });
}

/** Returns the latest version string if it differs from the current release, else undefined. */
function useNewVersionAvailable(): string | undefined {
  const result = useSuspenseQuery(usePluginLatestVersion());
  if (result.data.version !== appConfig.release) {
    return result.data.version;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Version Update Banner
// ---------------------------------------------------------------------------

const versionBannerStyles = {
  wrapper: 'PYxWmm0',
  version: 'DHIYg3r',
};

/** Shows an update banner when a new plugin version is available. */
export const VersionUpdateBanner: React.FC = () => {
  const newVersion = useNewVersionAvailable();

  const handleUpdateClick = React.useCallback(
    (event: React.MouseEvent) => {
      event.stopPropagation();
      window.open(appConfig.evirma.extensionUpdateInstruction);
    },
    []
  );

  if (!newVersion) return null;

  return React.createElement(
    Flex,
    { className: versionBannerStyles.wrapper, align: 'center', gap: 'l' as any },
    React.createElement(
      'p',
      null,
      'Вышла версия',
      React.createElement('span', { className: versionBannerStyles.version }, ` ${newVersion} `),
      'с исправлениями'
    ),
    React.createElement(
      BlueButton,
      { type: 'blue' as any, size: 'small' as any, onClick: handleUpdateClick },
      'Обновить вручную'
    )
  );
};

// ---------------------------------------------------------------------------
// Search Metadata
// ---------------------------------------------------------------------------

const searchMetadataModelName = createEntityPath('search-metadata');
const searchMetadataConfig = { modelName: searchMetadataModelName() };

const searchMetadataQueryKey = (...parts: any[]) => [searchMetadataConfig.modelName, ...parts];

interface SearchMetadataEntry {
  keyword: string;
  metadata: any;
  productCount: number;
}

function mapSearchMetadata({
  query,
  response,
}: {
  query: string;
  response: { metadata: any; total: number };
}): SearchMetadataEntry {
  return {
    keyword: query,
    metadata: response.metadata,
    productCount: response.total,
  };
}

interface UseSearchMetadataParams {
  queries: string[];
  query?: string;
  page?: number;
  limit?: number;
  [key: string]: any;
}

export function useSearchMetadata(params: UseSearchMetadataParams) {
  const { queries } = params;
  const queryKey = searchMetadataQueryKey(queries);

  return useQuery({
    queryKey,
    queryFn: async (context: any) => {
      try {
        return await Promise.all(
          queries.map((query) => {
            const singleKey = searchMetadataQueryKey('query', query);
            const cached = context.client.getQueryData(singleKey);
            if (cached) return cached;

            return context.client.fetchQuery({
              queryKey: singleKey,
              queryFn: async () => {
                const response = await searchApi.search({
                  ...params,
                  query,
                  page: 1,
                  limit: 100,
                });
                return mapSearchMetadata({ query, response });
              },
              gcTime: 3600 * 1000,
              staleTime: 3600 * 1000,
            });
          })
        );
      } catch (error) {
        sendQueryError({ queryKey, error });
        return [];
      }
    },
  });
}

// ---------------------------------------------------------------------------
// Modal store (Zustand)
// ---------------------------------------------------------------------------

interface ModalState {
  showModal: boolean;
  setShowModal: (value: boolean) => void;
}

export const useModalStore = useStore<ModalState>((set) => ({
  showModal: false,
  setShowModal: (value: boolean) => set({ showModal: value }),
}));

// ---------------------------------------------------------------------------
// Supplier List Config
// ---------------------------------------------------------------------------

const supplierListModelName = createEntityPath('supplier-list');

export const supplierListConfig = {
  modelName: supplierListModelName(),
  viewOptions: {
    grid: supplierListModelName('grid')(),
  },
};

// ---------------------------------------------------------------------------
// Error Fallback Component
// ---------------------------------------------------------------------------

const errorFallbackStyles = { list: 'lRUCrEE' };

interface ErrorFallbackProps {
  error?: Error | null;
  resetErrorBoundary?: () => void;
  [key: string]: any;
}

/**
 * Custom error fallback for WB auth/session errors.
 *
 * If the error is a network/auth/unauthorized error, shows instructions
 * to navigate to seller.wildberries.ru and retry.
 * Otherwise, delegates to the default error fallback.
 */
export const ErrorFallback: React.FC<ErrorFallbackProps> = ({
  error,
  resetErrorBoundary,
  ...rest
}) => {
  if (!error) return null;

  // Handle WB authentication / session errors
  if (error instanceof UnauthorizedError || error instanceof AuthRequiredError || isNetworkError(error)) {
    return React.createElement(AlertMessage, {
      type: 'warning',
      title: 'Для получения данных необходимо:',
      buttons: React.createElement(
        Button,
        { onClick: resetErrorBoundary, size: 'small' },
        'Попробовать снова'
      ),
      message: React.createElement(
        'div',
        null,
        React.createElement(
          'ol',
          { className: errorFallbackStyles.list },
          React.createElement(
            'li',
            null,
            'перейти на ',
            React.createElement(
              Button,
              {
                onClick: () => window.open(appConfig.wb.sellerServiceBaseUrl, '_blank', 'noreferrer'),
                size: 'middle',
                type: 'link',
              },
              'seller.wildberries.ru'
            )
          ),
          React.createElement('li', null, 'вернуться на текущую страницу и повторить запрос')
        )
      ),
    });
  }

  // Default error fallback for other errors
  return React.createElement(DefaultErrorFallback, {
    error,
    resetErrorBoundary,
    ...rest,
  });
};
