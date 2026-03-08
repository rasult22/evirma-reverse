/**
 * EVIRMA 2 — Фоновый сервисный воркер
 * Отвечает за: очистку хранилища, маршрутизацию сообщений, проксирование запросов, ограничение частоты, жизненный цикл вкладок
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

// ─── Очистка хранилища ──────────────────────────────────────────────

/** Получить все ключи из хранилища Chrome */
async function getStorageKeys(storage: chrome.storage.StorageArea): Promise<string[]> {
  if (typeof (storage as any).getKeys === 'function') {
    return (storage as any).getKeys();
  }
  const data = await storage.get();
  return Object.keys(data);
}

/** Ограничения частоты запросов по типам хранилища (мс между операциями) для соблюдения квот Chrome */
const CLEANUP_RATE_LIMITS: Record<string, number> = {
  [StorageArea.Sync]: (60 * 1000) / 120,
  [StorageArea.Local]: (60 * 1000) / 480,
};

/** Отслеживание активных процессов очистки для каждого типа хранилища */
const cleanupInProgress: Record<string, boolean> = {};

/** Создать функцию очистки для заданного типа хранилища, удаляющую устаревшие записи */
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

    // Ограничение частоты для соблюдения квот хранилища Chrome
    const rateLimit = CLEANUP_RATE_LIMITS[storageType];
    if (rateLimit) {
      await new Promise<boolean>(resolve => setTimeout(() => resolve(true), operationCount * rateLimit));
    }
    operationCount = 0;
  }

  cleanupInProgress[storageType] = false;
};

/** Удалить все ключи с заданным префиксом из указанного типа хранилища */
async function removeKeysByPrefix({ type, keyPrefix }: { type: string; keyPrefix: string }) {
  const storage = getStorageArea(type);
  const allKeys = await getStorageKeys(storage);
  const keysToRemove = allKeys.filter(key => key.startsWith(`${keyPrefix}/`));
  await storage.remove(keysToRemove);
}

const STORAGE_TYPES_TO_CLEAN = [StorageArea.Local, StorageArea.Sync];

/** Очистить хранилище с префиксом инкогнито, если не осталось окон инкогнито */
async function cleanupIncognitoStorage() {
  const windows = await chrome.windows.getAll();
  const hasIncognito = windows.find(({ incognito }) => incognito);
  if (hasIncognito) return;

  const tasks = STORAGE_TYPES_TO_CLEAN.map(type =>
    removeKeysByPrefix({ type, keyPrefix: storageConfig.incognitoPrefix })
  );
  await Promise.all(tasks);
}

/** Инициализировать управление хранилищем: доступ к сессии, периодическая очистка, очистка инкогнито */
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

// ─── Проксирование запросов ─────────────────────────────────────────

/** Максимальный размер одного фрагмента сообщения (62 МБ) */
const MAX_CHUNK_SIZE = 62 * 1024 * 1024;

/** Разбить массив на фрагменты заданного размера */
function splitIntoChunks<T>(array: T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += chunkSize) {
    chunks.push(array.slice(i, i + chunkSize));
  }
  return chunks;
}

/** Обработка fetch-запросов от контент-скриптов с проксированием через фоновый воркер */
function initRequestProxy() {
  requestAdapterBackgroundBridge.handle('request', async (params: any, { signal, sender }: any) => {
    const requestOptions = { ...params, signal };
    const response = await request(requestOptions, 'blob');

    // Преобразовать blob-ответ в base64 для передачи через сообщения
    if (response.data && response.data instanceof Blob) {
      response.data = await blobToDataUrl(response.data);
    }

    // Если ответ слишком большой, разбить на части и отправить по отдельности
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

/** Инициализировать передатчик моста ограничения частоты */
function initRateLimitTransmitter() {
  requestAdapterOriginTabBridge.transmitter();
}

// ─── Очередь с ограничением частоты ────────────────────────────────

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

/** Все активные очереди ограничения частоты, индексированные по имени очереди */
const rateLimitQueues = new Map<string, RateLimiter>();

/** Очистить элементы очереди, соответствующие заданным тегам */
const purgeQueuesByTags = (tags: any) => {
  rateLimitQueues.forEach(queue => {
    queue.purge(Array.isArray(tags) ? tags : [tags]);
  });
};

/** Повысить приоритет элементов очереди, соответствующих заданным тегам (с debounce) */
const catchUpQueues = debounce((tags: any) => {
  rateLimitQueues.forEach(queue => {
    queue.catchUp(Array.isArray(tags) ? tags : [tags]);
  });
}, 300);

/** Создать очередь с ограничением частоты на основе алгоритма токен-бакета */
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

// ─── Обработчик ограничения частоты ────────────────────────────────

interface CompareUrlOptions {
  compareUrl: (newUrl: string, oldUrl?: string) => boolean;
}

const defaultCompareOptions: CompareUrlOptions = {
  compareUrl: (newUrl, oldUrl) => newUrl === oldUrl,
};

/** Настроить обработчики сообщений ограничения частоты для контент-скриптов */
function initRateLimitHandlers({ compareUrl }: CompareUrlOptions = defaultCompareOptions) {
  // Обработка push-запросов ограничения частоты от контент-скриптов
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

  // Обработка запросов очистки ограничения частоты
  requestQueueBackgroundBridge.handle('purge', (params: any, { sender }: any) => {
    if (sender.tab?.id) purgeQueuesByTags(sender.tab.id);
  });

  // Отслеживание URL вкладок для интеллектуальной очистки
  const tabUrls = new Map<number, string>();

  // Очистить очереди при закрытии вкладки
  chrome.tabs.onRemoved.addListener(tabId => {
    purgeQueuesByTags(tabId);
    tabUrls.delete(tabId);
  });

  // Очистить очереди при переходе вкладки на другой URL
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'loading' && changeInfo.url) {
      if (compareUrl(changeInfo.url, tabUrls.get(tabId))) {
        purgeQueuesByTags(tabId);
      }
      tabUrls.set(tabId, changeInfo.url);
    }
  });

  // Повысить приоритет при активации вкладки
  chrome.tabs.onActivated.addListener(activeInfo => {
    catchUpQueues(activeInfo.tabId);
  });
}

// ─── Главная точка входа ────────────────────────────────────────────

/** Сформировать полный URL на лендинге evirma */
const buildEvirmaUrl = (path: string) =>
  new URL(path, APP_CONFIG.evirma.extensionLanding).toString();

/** Паттерн для сопоставления страниц редактирования кампаний на cmp.wildberries.ru */
const CMP_PATTERNS = {
  isCampaignEditPage: /^\/campaigns\/edit\/\d+$/,
};

function main() {
  console.log('фоновый скрипт загружен');

  // Установить URL страницы удаления
  chrome.runtime.setUninstallURL(buildEvirmaUrl('uninstall'));

  // Обработка установки/обновления расширения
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

  // Разрешить доступ к session storage из контент-скриптов
  chrome.storage.session.setAccessLevel({
    accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS',
  });

  // Обработка сообщений от контент-скриптов и popup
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

    // Транслировать сообщение во все вкладки WB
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

// ─── Инициализация всего ────────────────────────────────────────────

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

    // Не очищать при нахождении на той же странице редактирования кампании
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
