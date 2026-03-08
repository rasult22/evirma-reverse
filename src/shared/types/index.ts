/**
 * Общие определения типов для EVIRMA 2
 */

/** Конверт сообщения расширения Chrome */
export interface ExtensionMessageEnvelope<T = unknown> {
  source: number;
  action: number;
  data?: T;
}

/** Информация о вкладке для маршрутизации сообщений */
export interface TabInfo {
  tabId?: number;
  url?: string;
}

/** Обёртка значения хранилища с поддержкой срока истечения */
export interface StorageValue<T = unknown> {
  data: T;
  expiredAt?: string;
}

/** Ответ API с ошибкой */
export interface ApiError {
  message: string;
  code?: string | number;
  details?: unknown;
}

/** Базовая информация о товаре WB */
export interface WbProduct {
  id: number;
  name: string;
  brand?: string;
  supplierId?: number;
}

/** Информация о рекламной кампании WB */
export interface WbCampaign {
  id: number;
  name: string;
  type: number;
  status: number;
}
