/**
 * Shared type definitions for EVIRMA 2
 */

/** Chrome extension message envelope */
export interface ExtensionMessageEnvelope<T = unknown> {
  source: number;
  action: number;
  data?: T;
}

/** Tab info for message routing */
export interface TabInfo {
  tabId?: number;
  url?: string;
}

/** Storage value wrapper with expiration */
export interface StorageValue<T = unknown> {
  data: T;
  expiredAt?: string;
}

/** API error response */
export interface ApiError {
  message: string;
  code?: string | number;
  details?: unknown;
}

/** WB product basic info */
export interface WbProduct {
  id: number;
  name: string;
  brand?: string;
  supplierId?: number;
}

/** WB campaign info */
export interface WbCampaign {
  id: number;
  name: string;
  type: number;
  status: number;
}
