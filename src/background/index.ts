/**
 * EVIRMA 2 — Background Service Worker
 * Handles: storage cleanup, message routing, request proxying, rate limiting, tab lifecycle
 */
import { APP_CONFIG } from '@/shared/utils/constants';
import { debounce } from '@/shared/utils/helpers';
import { StorageArea, isDateExpired, getStorageArea, storageConfig, ExtensionMessage, RuntimeContext } from '@/shared/enums';
import {
  requestAdapterBackgroundBridge,
  requestAdapterOriginTabBridge,
  requestQueueBackgroundBridge,
  getOriginTabBridge,
} from '@/shared/bridge/command-bridge';
import { request, blobToDataUrl, RESPONSE_TYPE_CHUNKED } from '@/shared/api/client';

// ─── Storage Cleanup ────────────────────────────────────────────────

/** Get all keys from a chrome storage area */
async function getStorageKeys(storage: chrome.storage.StorageArea): Promise<string[]> {
  if (typeof (storage as any).getKeys === 'function') {
    return (storage as any).getKeys();
  }
  const data = await storage.get();
  return Object.keys(data);
}

/** Rate limits per storage type (ms between operations) to stay within Chrome quotas */
const CLEANUP_RATE_LIMITS: Record<string, number> = {
  [StorageArea.Sync]: (60 * 1000) / 120,
  [StorageArea.Local]: (60 * 1000) / 480,
};

/** Track whether cleanup is already running for each storage type */
const cleanupInProgress: Record<string, boolean> = {};

/** Create a cleanup function for a given storage type that removes expired entries */
const createStorageCleaner = (storageType: string) => async () => {
  if (cleanupInProgress[storageType]) return;
  cleanupInProgress[storageType] = true;

  const now = new Date();
  const keys = await getStorageKeys(chrome.storage[storageType as keyof typeof chrome.storage] as chrome.storage.StorageArea);
  let operationCount = 0;

  for (const key of keys) {
    const storage = chrome.storage[storageType as keyof typeof chrome.storage] as chrome.storage.StorageArea;
    const data = await storage.get(key);
    operationCount += 1;

    const value = data[key];
    const expiredAt = value?.expiredAt ? new Date(value.expiredAt) : undefined;

    if (isDateExpired(expiredAt, now)) {
      await storage.remove(key);
      operationCount += 1;
    }

    // Throttle to stay within Chrome storage quotas
    const rateLimit = CLEANUP_RATE_LIMITS[storageType];
    if (rateLimit) {
      await new Promise<boolean>(resolve => setTimeout(() => resolve(true), operationCount * rateLimit));
    }
    operationCount = 0;
  }

  cleanupInProgress[storageType] = false;
};

/** Remove all keys with a given prefix from a storage type */
async function removeKeysByPrefix({ type, keyPrefix }: { type: string; keyPrefix: string }) {
  const storage = getStorageArea(type);
  const allKeys = await getStorageKeys(storage);
  const keysToRemove = allKeys.filter(key => key.startsWith(`${keyPrefix}/`));
  await storage.remove(keysToRemove);
}

const STORAGE_TYPES_TO_CLEAN = [StorageArea.Local, StorageArea.Sync];

/** Clean up incognito-prefixed storage when no incognito windows remain */
async function cleanupIncognitoStorage() {
  const windows = await chrome.windows.getAll();
  const hasIncognito = windows.find(({ incognito }) => incognito);
  if (hasIncognito) return;

  const tasks = STORAGE_TYPES_TO_CLEAN.map(type =>
    removeKeysByPrefix({ type, keyPrefix: storageConfig.incognitoPrefix })
  );
  await Promise.all(tasks);
}

/** Initialize storage management: session access, periodic cleanup, incognito cleanup */
function initStorageManagement() {
  chrome.storage.session.setAccessLevel({
    accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' as any,
  }).finally();

  const storageType = StorageArea.Local;
  const debouncedCleaner = debounce(createStorageCleaner(storageType), 5000);
  debouncedCleaner();
  chrome.storage[storageType].onChanged.addListener(debouncedCleaner);
  chrome.windows.onRemoved.addListener(cleanupIncognitoStorage);
}

// ─── Request Proxying ───────────────────────────────────────────────

/** Max size for a single message chunk (62MB) */
const MAX_CHUNK_SIZE = 62 * 1024 * 1024;

/** Split an array into chunks of a given size */
function splitIntoChunks<T>(array: T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += chunkSize) {
    chunks.push(array.slice(i, i + chunkSize));
  }
  return chunks;
}

/** Handle fetch requests from content scripts, proxying them through the background */
function initRequestProxy() {
  requestAdapterBackgroundBridge.handle('request', async (params: any, { signal, sender }: any) => {
    const requestOptions = { ...params, signal };
    const response = await request(requestOptions, 'blob');

    // Convert blob response to base64 for messaging
    if (response.data && response.data instanceof Blob) {
      response.data = await blobToDataUrl(response.data);
    }

    // If response is too large, split into chunks and send separately
    if (response.data.length > MAX_CHUNK_SIZE && sender.tab?.id) {
      const chunkId = globalThis.crypto.randomUUID();
      const chunks = splitIntoChunks(response.data, MAX_CHUNK_SIZE);

      await Promise.all(
        chunks.map((chunk, index) => {
          if (!sender.tab?.id) throw new Error('tabId is empty');
          return requestAdapterBackgroundBridge.exec('receiveResponseChunk', {
            id: chunkId,
            index,
            total: chunks.length,
            chunk,
          }, { toTabId: sender.tab.id });
        })
      );

      response.data = `${RESPONSE_TYPE_CHUNKED}:${chunkId}`;
    }

    return response;
  });
}

/** Initialize rate limit bridge transmitter */
function initRateLimitTransmitter() {
  requestAdapterOriginTabBridge.transmitter();
}

// ─── Rate Limiting Queue ────────────────────────────────────────────

interface QueueItem<T = any> {
  fn: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (error: any) => void;
  tags?: any[];
  isPriority?: boolean;
}

interface RateLimiterConfig {
  limit: number;
  period: number;
  burst?: number;
  interval?: number;
}

interface RateLimiter {
  run: <T>(fn: () => Promise<T>, tags?: any[]) => Promise<T>;
  purge: (tags: any[]) => void;
  catchUp: (tags: any[]) => void;
}

/** All active rate limiter queues, keyed by queue name */
const rateLimitQueues = new Map<string, RateLimiter>();

/** Purge queue items matching given tags */
const purgeQueuesByTags = (tags: any) => {
  rateLimitQueues.forEach(queue => {
    queue.purge(Array.isArray(tags) ? tags : [tags]);
  });
};

/** Bump priority of queue items matching given tags (debounced) */
const catchUpQueues = debounce((tags: any) => {
  rateLimitQueues.forEach(queue => {
    queue.catchUp(Array.isArray(tags) ? tags : [tags]);
  });
}, 300);

/** Create a rate-limited queue with token bucket algorithm */
function createRateLimiter(config: RateLimiterConfig): RateLimiter {
  const { limit, period, burst = 1, interval = period / limit } = config;

  let tokens = burst;
  const maxTokens = burst;
  let lastRefill = Date.now();
  let queue: QueueItem[] = [];
  let isProcessing = false;

  const refillTokens = () => {
    const now = Date.now();
    const elapsed = now - lastRefill;
    if (elapsed >= interval) {
      const newTokens = Math.floor(elapsed / interval);
      tokens = Math.min(maxTokens, tokens + newTokens);
      lastRefill = now;
    }
  };

  const tryConsume = (): boolean => {
    refillTokens();
    if (tokens > 0) {
      tokens--;
      return true;
    }
    return false;
  };

  const getWaitTime = (): number => {
    refillTokens();
    if (tokens > 0) return 0;
    const elapsed = Date.now() - lastRefill;
    return interval - elapsed;
  };

  const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

  const processQueue = async () => {
    if (isProcessing) return;
    isProcessing = true;

    while (queue.length > 0) {
      if (tryConsume()) {
        const item = queue.shift();
        if (!item) continue;
        try {
          const result = await item.fn();
          item.resolve(result);
        } catch (error) {
          item.reject(error);
        }
      } else {
        const waitTime = getWaitTime();
        await sleep(waitTime);
      }
    }

    isProcessing = false;
  };

  const run = <T>(fn: () => Promise<T>, tags?: any[]): Promise<T> =>
    new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject, tags } as QueueItem);
      processQueue().catch(reject);
    });

  const hasMatchingTags = (itemTags: any[], searchTags: any[]): boolean => {
    const searchSet = new Set(searchTags);
    return itemTags.some(tag => searchSet.has(tag));
  };

  const purge = (tags: any[]) => {
    queue = queue.filter(item => {
      if (item.tags && hasMatchingTags(tags, item.tags)) {
        item.reject(new Error('Queue was purged'));
        return false;
      }
      return true;
    });
  };

  const catchUp = (tags: any[]) => {
    queue = queue
      .map(item => ({
        ...item,
        isPriority: item.tags ? hasMatchingTags(tags, item.tags) : false,
      }))
      .sort((a, b) => Number(b.isPriority) - Number(a.isPriority));
  };

  return { run, purge, catchUp };
}

// ─── Rate Limit Handler ─────────────────────────────────────────────

interface CompareUrlOptions {
  compareUrl: (newUrl: string, oldUrl?: string) => boolean;
}

const defaultCompareOptions: CompareUrlOptions = {
  compareUrl: (newUrl, oldUrl) => newUrl === oldUrl,
};

/** Set up rate limiting message handlers for content scripts */
function initRateLimitHandlers({ compareUrl }: CompareUrlOptions = defaultCompareOptions) {
  // Handle rate limit push requests from content scripts
  requestQueueBackgroundBridge.handle('push', async (params: any, { sender, signal }: any) => {
    let limiter = rateLimitQueues.get(params.key);
    if (!limiter) {
      limiter = createRateLimiter({
        limit: params.limit,
        burst: params.burst,
        interval: params.interval,
        period: params.period,
      });
      rateLimitQueues.set(params.key, limiter);
    }

    const tags: any[] = [];
    if (signal) tags.push(signal);
    if (sender.tab?.id) tags.push(sender.tab.id);

    return limiter.run(async () => true, tags);
  });

  // Handle rate limit purge requests
  requestQueueBackgroundBridge.handle('purge', (params: any, { sender }: any) => {
    if (sender.tab?.id) purgeQueuesByTags(sender.tab.id);
  });

  // Track tab URLs for smart purging
  const tabUrls = new Map<number, string>();

  // Purge queues when a tab is closed
  chrome.tabs.onRemoved.addListener(tabId => {
    purgeQueuesByTags(tabId);
    tabUrls.delete(tabId);
  });

  // Purge queues when a tab navigates to a different URL
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'loading' && changeInfo.url) {
      if (compareUrl(changeInfo.url, tabUrls.get(tabId))) {
        purgeQueuesByTags(tabId);
      }
      tabUrls.set(tabId, changeInfo.url);
    }
  });

  // Bump priority when a tab is activated
  chrome.tabs.onActivated.addListener(activeInfo => {
    catchUpQueues(activeInfo.tabId);
  });
}

// ─── Main Entry Point ───────────────────────────────────────────────

/** Build a full URL on the evirma landing page */
const buildEvirmaUrl = (path: string) =>
  new URL(path, APP_CONFIG.evirma.extensionLanding).toString();

/** Pattern to match campaign edit pages on cmp.wildberries.ru */
const CMP_PATTERNS = {
  isCampaignEditPage: /^\/campaigns\/edit\/\d+$/,
};

function main() {
  console.log('background script loaded');

  // Set uninstall URL
  chrome.runtime.setUninstallURL(buildEvirmaUrl('uninstall'));

  // Handle extension install/update
  chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    switch (reason) {
      case chrome.runtime.OnInstalledReason.INSTALL: {
        const url = buildEvirmaUrl('install');
        await chrome.tabs.create({ url, active: true });
        break;
      }
      case chrome.runtime.OnInstalledReason.UPDATE: {
        const version = chrome.runtime.getManifest().version;
        const url = buildEvirmaUrl(`release_${version.replace(/\D+/g, '_')}`);
        const response = await fetch(url, { method: 'HEAD' });
        if (!response.ok) return;
        await chrome.tabs.create({ url, active: true });
        break;
      }
    }
  });

  // Allow session storage access from content scripts
  chrome.storage.session.setAccessLevel({
    accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS',
  });

  // Handle messages from content scripts and popup
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === ExtensionMessage.Ping && message.source === RuntimeContext.ContentScript) {
      sendResponse({ source: RuntimeContext.Background, action: ExtensionMessage.Pong });
      return true;
    }

    if (message.action === ExtensionMessage.OpenTab && message.source === RuntimeContext.ContentScript) {
      const { data } = message;
      if (!data) return false;
      (async () => {
        const tab = await chrome.tabs.create({ url: data.url, active: false });
        sendResponse({ source: RuntimeContext.Background, action: ExtensionMessage.Pong, data: { tabId: tab.id } });
      })();
      return true;
    }

    if (message.action === ExtensionMessage.CloseTab && message.source === RuntimeContext.ContentScript) {
      const { data } = message;
      if (data) {
        (async () => await chrome.tabs.remove(data.tabId))();
      }
      return false;
    }

    // Broadcast message to all WB tabs
    if (message.action === ExtensionMessage.Broadcast && message.source === RuntimeContext.ContentScript) {
      (async () => {
        const tabs = await chrome.tabs.query({
          url: ['https://*.wildberries.ru/*', 'https://wildberries.ru/*'],
        });
        await Promise.all(
          tabs.map(tab => {
            if (tab.id) return chrome.tabs.sendMessage(tab.id, message);
          })
        );
      })();
      return false;
    }

    return false;
  });
}

// ─── Initialize Everything ──────────────────────────────────────────

main();
initStorageManagement();
getOriginTabBridge().transmitter();
initRequestProxy();
initRateLimitTransmitter();

initRateLimitHandlers({
  compareUrl: (newUrl, oldUrl) => {
    if (!oldUrl) return false;
    const newUrlObj = new URL(newUrl);
    const oldUrlObj = new URL(oldUrl);

    // Don't purge when staying on the same campaign edit page
    if (
      oldUrlObj.origin === newUrlObj.origin &&
      oldUrlObj.origin === APP_CONFIG.wb.cmpServiceBaseUrl &&
      CMP_PATTERNS.isCampaignEditPage.test(oldUrlObj.pathname) &&
      oldUrlObj.pathname === newUrlObj.pathname
    ) {
      return false;
    }

    return newUrl !== oldUrl;
  },
});
