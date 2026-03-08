/**
 * Глобальные константы приложения: брендинг, URL-адреса Wildberries, ссылки
 * сервиса EVIRMA, Telegram-каналы и шаблоны маршрутов для исходящих переходов.
 *
 * Оригинал: BKLOnF_E.js
 */

// ---------------------------------------------------------------------------
// Флаги сборки
// ---------------------------------------------------------------------------

const IS_DEV = false;

// ---------------------------------------------------------------------------
// Конфигурация приложения
// ---------------------------------------------------------------------------

export interface TelegramChannel {
  name: string;
  baseUrl: string;
  postUrl: (postId: string | number) => string;
}

export interface WildberriesConfig {
  name: string;
  marketPlaceBaseUrl: string;
  sellerServiceBaseUrl: string;
  sellerAuthBaseUrl: string;
  cmpServiceBaseUrl: string;
  hostname: string;
}

export interface EvirmaConfig {
  site: string;
  bot: string;
  supportGroup: string;
  extensionLanding: string;
  extensionUpdateInstruction: string;
  channels: {
    maxProWB: TelegramChannel;
  };
}

export interface OutRouteTemplates {
  /** Страница поиска — заменить `:search` на строку запроса. */
  marketPlaceSearch: string;
  /** Страница детальной информации о товаре — заменить `:id` на артикул WB. */
  marketPlaceProduct: string;
  /** Открывает модальное окно API-токена CMP в кабинете продавца. */
  cmpOpenApiModal: string;
}

export interface AppConfig {
  appName: string;
  appNamePublic: string;
  release: string;
  isDev: boolean;
  locale: string;
  wb: WildberriesConfig;
  evirma: EvirmaConfig;
  outRoute: OutRouteTemplates;
}

export const APP_CONFIG: AppConfig = {
  appName: "evirma",
  appNamePublic: "EVIRMA",
  release: "2.28.4",
  isDev: IS_DEV,
  locale: "ru-RU",

  wb: {
    name: "WILDBERRIES",
    marketPlaceBaseUrl: "https://www.wildberries.ru",
    sellerServiceBaseUrl: "https://seller.wildberries.ru",
    sellerAuthBaseUrl: "https://seller-auth.wildberries.ru",
    cmpServiceBaseUrl: "https://cmp.wildberries.ru",
    hostname: "wildberries.ru",
  },

  evirma: {
    site: "https://evirma.ru",
    bot: "https://t.me/EvirmaBot?start",
    supportGroup: "https://t.me/evirma_support_group",
    extensionLanding: "https://chrome.evirma.ru",
    extensionUpdateInstruction: "https://chrome.evirma.ru/update#chrome",
    channels: {
      maxProWB: {
        name: "@MaxProWB",
        baseUrl: "https://t.me/maxprowb",
        postUrl: (postId: string | number) => `https://t.me/maxprowb/${postId}`,
      },
    },
  },

  outRoute: {
    marketPlaceSearch: "/catalog/0/search.aspx?search=:search",
    marketPlaceProduct: "/catalog/:id/detail.aspx",
    cmpOpenApiModal: "/campaigns/list/all?showApiTokenModal=true",
  },
};
