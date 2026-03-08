/**
 * Общие перечисления, вспомогательные утилиты и инструменты стемминга
 * русского текста, используемые в расширении EVIRMA 2.
 *
 * Оригинал: vmEs6V5t.js
 */

// Snowball-стеммер для обработки русского текста
// Оригинал был собран в C8LPD7Z6.js (библиотека snowball-stemmers)
// Используется npm-пакет 'snowball-stemmers' в качестве замены
import snowball from 'snowball-stemmers';

// ---------------------------------------------------------------------------
// Конфигурация хранилища
// ---------------------------------------------------------------------------

export const storageConfig = {
  incognitoPrefix: "incognito",
};

// ---------------------------------------------------------------------------
// Вспомогательные функции хранилища
// ---------------------------------------------------------------------------

/** Возвращает запрошенную область `chrome.storage` или выбрасывает исключение, если она отсутствует в манифесте. */
export function getStorageArea(area: string): chrome.storage.StorageArea {
  if ((chrome.storage as any)[area] !== undefined) {
    return (chrome.storage as any)[area];
  }
  throw new Error(
    `Check your storage permission in manifest.json: ${area} is not defined`,
  );
}

/** Возвращает `true`, если `date` находится в прошлом относительно `now`. */
export function isDateExpired(date: Date | null | undefined, now: Date = new Date()): boolean {
  return (date && date.valueOf() < now.valueOf()) || false;
}

// ---------------------------------------------------------------------------
// Перечисления
// ---------------------------------------------------------------------------

/** Области хранилища Chrome, используемые расширением. */
export enum StorageArea {
  Local = "local",
  Sync = "sync",
  Session = "session",
}

/** Уровни доступа контекста расширения Chrome (отражает `chrome.storage.AccessLevel`). */
export enum StorageAccessLevel {
  ExtensionPagesOnly = "TRUSTED_CONTEXTS",
  ExtensionPagesAndContentScripts = "TRUSTED_AND_UNTRUSTED_CONTEXTS",
}

/** Типы кампаний автоматической рекламы Wildberries. */
export enum AutoAdvertType {
  Auto = 8,
  SearchCatalog = 9,
}

/** Контекст среды выполнения, из которого отправлено / обрабатывается сообщение. */
export enum RuntimeContext {
  PopUp = 0,
  Background = 1,
  ContentScript = 2,
}

/** Типы сообщений, передаваемых между контекстами расширения через `chrome.runtime`. */
export enum ExtensionMessage {
  Ping = 0,
  Pong = 1,
  WbApiTokenModalShow = 2,
  WbMinusPhraseModalShow = 3,
  WbWarehouseAnalyzeModalShow = 4,
  SellerJobExecutionModalShow = 5,
  ExtensionUpdated = 6,
  Broadcast = 7,
  OpenTab = 8,
  CloseTab = 9,
  UserAuthModal = 10,
  UserInfo = 11,
  UserSignOut = 12,
}

// ---------------------------------------------------------------------------
// Стемминг русского текста
// ---------------------------------------------------------------------------

/** Распространённые русские стоп-слова, которые не должны подвергаться стеммингу. */
const RUSSIAN_STOP_WORDS: ReadonlySet<string> = new Set([
  "это", "как", "под", "так", "и", "в", "над", "к", "до", "не",
  "на", "но", "за", "то", "с", "ли", "а", "во", "от", "со",
  "для", "о", "же", "ну", "вы", "бы", "что", "кто", "он", "она",
]);

const russianStemmer = snowball.newStemmer("russian");

export interface StemmedWord {
  /** Исходное слово в том виде, в котором оно присутствовало во входных данных. */
  word: string;
  /** Стеммированная форма или `undefined` для стоп-слов / коротких токенов. */
  stem: string | undefined;
}

/**
 * Разбивает `text` по пробельным символам, приводит каждый токен к нижнему
 * регистру и возвращает исходное слово вместе с его русским стеммом (если применимо).
 */
export function parseAndStemWords(text: string): StemmedWord[] {
  return text.split(/\s+/gu).map((token) => {
    const lower = token.toLowerCase().trim();
    const stem =
      !RUSSIAN_STOP_WORDS.has(lower) && lower.length > 2
        ? russianStemmer.stem(lower)
        : undefined;
    return { word: token, stem };
  });
}
