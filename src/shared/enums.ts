/**
 * Shared enums, helpers, and Russian text stemming utilities
 * used across the EVIRMA 2 extension.
 *
 * Original: vmEs6V5t.js
 */

// Snowball stemmer for Russian text processing
// Original was bundled in C8LPD7Z6.js (snowball-stemmers library)
// Using 'snowball-stemmers' npm package as replacement
import snowball from 'snowball-stemmers';

// ---------------------------------------------------------------------------
// Storage configuration
// ---------------------------------------------------------------------------

export const storageConfig = {
  incognitoPrefix: "incognito",
};

// ---------------------------------------------------------------------------
// Storage helpers
// ---------------------------------------------------------------------------

/** Returns the requested `chrome.storage` area or throws if it is missing from the manifest. */
export function getStorageArea(area: string): chrome.storage.StorageArea {
  if ((chrome.storage as any)[area] !== undefined) {
    return (chrome.storage as any)[area];
  }
  throw new Error(
    `Check your storage permission in manifest.json: ${area} is not defined`,
  );
}

/** Returns `true` when `date` is in the past relative to `now`. */
export function isDateExpired(date: Date | null | undefined, now: Date = new Date()): boolean {
  return (date && date.valueOf() < now.valueOf()) || false;
}

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

/** Chrome storage areas used by the extension. */
export enum StorageArea {
  Local = "local",
  Sync = "sync",
  Session = "session",
}

/** Chrome extension context access levels (mirrors `chrome.storage.AccessLevel`). */
export enum StorageAccessLevel {
  ExtensionPagesOnly = "TRUSTED_CONTEXTS",
  ExtensionPagesAndContentScripts = "TRUSTED_AND_UNTRUSTED_CONTEXTS",
}

/** Wildberries auto-advertisement campaign types. */
export enum AutoAdvertType {
  Auto = 8,
  SearchCatalog = 9,
}

/** Runtime context that originated / handles a message. */
export enum RuntimeContext {
  PopUp = 0,
  Background = 1,
  ContentScript = 2,
}

/** Message types exchanged between extension contexts via `chrome.runtime`. */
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
// Russian text stemming
// ---------------------------------------------------------------------------

/** Common Russian stop-words that should not be stemmed. */
const RUSSIAN_STOP_WORDS: ReadonlySet<string> = new Set([
  "это", "как", "под", "так", "и", "в", "над", "к", "до", "не",
  "на", "но", "за", "то", "с", "ли", "а", "во", "от", "со",
  "для", "о", "же", "ну", "вы", "бы", "что", "кто", "он", "она",
]);

const russianStemmer = snowball.newStemmer("russian");

export interface StemmedWord {
  /** Original word as it appeared in the input. */
  word: string;
  /** Stemmed form, or `undefined` for stop-words / short tokens. */
  stem: string | undefined;
}

/**
 * Splits `text` on whitespace, lowercases each token, and returns the
 * original word together with its Russian stem (if applicable).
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
