/**
 * Cookie management utilities for reading/writing browser cookies.
 *
 * Used primarily for interacting with Wildberries auth tokens, session data,
 * and other cookie-based state stored on wildberries.ru.
 *
 * This is a clean TypeScript re-implementation of the js-cookie library
 * (https://github.com/js-cookie/js-cookie) that was bundled with the
 * extension in minified form.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Standard cookie attribute options. */
export interface CookieAttributes {
  /**
   * The path the cookie is visible to.
   * Defaults to `"/"`.
   */
  path?: string;

  /**
   * The domain the cookie belongs to.
   * If omitted the browser defaults to the host of the current document.
   */
  domain?: string;

  /**
   * Expiration date or number of days from now.
   * - A `Date` object is used directly.
   * - A `number` is interpreted as days from now.
   * - If omitted the cookie becomes a session cookie.
   */
  expires?: number | Date | string;

  /**
   * Restrict cookie to HTTPS connections.
   */
  secure?: boolean;

  /**
   * SameSite attribute (`"Strict"`, `"Lax"`, or `"None"`).
   */
  sameSite?: "Strict" | "Lax" | "None" | string;

  /** Allow arbitrary vendor-specific attributes. */
  [key: string]: unknown;
}

/**
 * Converter pair used to encode cookie values when writing and decode them
 * when reading.
 */
export interface CookieConverter {
  read: (value: string, name: string) => string;
  write: (value: string, name: string) => string;
}

/** The public cookie API returned by `createCookieJar`. */
export interface CookieJar {
  /** Write a cookie. */
  set: (
    name: string,
    value: string,
    attributes?: CookieAttributes,
  ) => string | undefined;

  /** Read a single cookie by name, or all cookies when called without args. */
  get: {
    (name: string): string | undefined;
    (): Record<string, string>;
  };

  /** Remove a cookie (sets expiry in the past). */
  remove: (name: string, attributes?: CookieAttributes) => void;

  /** Return a new CookieJar with merged default attributes. */
  withAttributes: (attributes: CookieAttributes) => CookieJar;

  /** Return a new CookieJar with a merged converter. */
  withConverter: (converter: Partial<CookieConverter>) => CookieJar;

  /** The frozen default attributes for this jar. */
  readonly attributes: Readonly<CookieAttributes>;

  /** The frozen converter for this jar. */
  readonly converter: Readonly<CookieConverter>;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Shallow-merge properties from one or more source objects into the target.
 * Mutates and returns `target`.
 */
function assign<T extends Record<string, unknown>>(
  target: T,
  ...sources: Record<string, unknown>[]
): T {
  for (const source of sources) {
    for (const key in source) {
      target[key as keyof T] = source[key] as T[keyof T];
    }
  }
  return target;
}

// ---------------------------------------------------------------------------
// Default converter
// ---------------------------------------------------------------------------

/**
 * The default converter handles standard percent-encoding that browsers use
 * for cookie values.
 */
const defaultConverter: CookieConverter = {
  /**
   * Decode a raw cookie value string.
   * Strips surrounding double-quotes (if present) and percent-decodes the
   * value.
   */
  read(encodedValue: string): string {
    if (encodedValue[0] === '"') {
      encodedValue = encodedValue.slice(1, -1);
    }
    return encodedValue.replace(
      /(%[\dA-F]{2})+/gi,
      decodeURIComponent,
    );
  },

  /**
   * Encode a value for writing into `document.cookie`.
   * Percent-encodes the string but restores a specific set of characters
   * that are safe in cookie values so they stay human-readable.
   */
  write(value: string): string {
    return encodeURIComponent(value).replace(
      /%(2[346BF]|3[AC-F]|40|5[BDE]|60|7[BCD])/g,
      decodeURIComponent,
    );
  },
};

// ---------------------------------------------------------------------------
// Cookie jar factory
// ---------------------------------------------------------------------------

/** Milliseconds in one day. */
const MS_PER_DAY = 864e5;

/**
 * Create a CookieJar — an object with `set`, `get`, `remove`,
 * `withAttributes`, and `withConverter` methods that operate on
 * `document.cookie`.
 *
 * @param converter        - Encode/decode pair for cookie values.
 * @param defaultAttributes - Default attributes applied to every `set` call.
 * @returns A CookieJar instance.
 */
export function createCookieJar(
  converter: CookieConverter,
  defaultAttributes: CookieAttributes,
): CookieJar {
  /**
   * Write (set) a cookie.
   *
   * @param name       - Cookie name.
   * @param value      - Cookie value (will be encoded by the converter).
   * @param attributes - Optional per-call attributes merged over defaults.
   * @returns The full `document.cookie` assignment string, or `undefined`
   *          when `document` is unavailable (e.g. in a service worker).
   */
  function set(
    name: string,
    value: string,
    attributes?: CookieAttributes,
  ): string | undefined {
    if (typeof document === "undefined") {
      return undefined;
    }

    const mergedAttributes: CookieAttributes = assign(
      {},
      defaultAttributes,
      attributes ?? {},
    );

    // If expires is a number, convert to a Date (days from now).
    if (typeof mergedAttributes.expires === "number") {
      mergedAttributes.expires = new Date(
        Date.now() + mergedAttributes.expires * MS_PER_DAY,
      );
    }

    // Convert Date to UTC string for the cookie header.
    if (mergedAttributes.expires instanceof Date) {
      mergedAttributes.expires = mergedAttributes.expires.toUTCString();
    }

    // Encode the cookie name, restoring a handful of safe characters.
    const encodedName = encodeURIComponent(name)
      .replace(/%(2[346B]|5E|60|7C)/g, decodeURIComponent)
      .replace(/[()]/g, escape);

    // Build the attribute string ("; path=/; secure" etc.).
    let attributeString = "";
    for (const attrKey in mergedAttributes) {
      const attrValue = mergedAttributes[attrKey];
      if (!attrValue) {
        continue;
      }
      attributeString += "; " + attrKey;
      if (attrValue !== true) {
        // Truncate at the first semicolon to prevent attribute injection.
        attributeString += "=" + String(attrValue).split(";")[0];
      }
    }

    const cookieString =
      encodedName + "=" + converter.write(value, name) + attributeString;
    return (document.cookie = cookieString);
  }

  /**
   * Read cookies.
   *
   * @param name - If provided, returns only the value for that cookie name.
   *               If omitted, returns a `Record<string, string>` of all
   *               readable cookies.
   */
  function get(): Record<string, string>;
  function get(name: string): string | undefined;
  function get(
    name?: string,
  ): string | undefined | Record<string, string> {
    if (typeof document === "undefined" || (arguments.length && !name)) {
      return undefined;
    }

    const cookiePairs = document.cookie
      ? document.cookie.split("; ")
      : [];

    const jar: Record<string, string> = {};

    for (let i = 0; i < cookiePairs.length; i++) {
      const parts = cookiePairs[i].split("=");
      const rawValue = parts.slice(1).join("=");

      try {
        const decodedName = decodeURIComponent(parts[0]);
        jar[decodedName] = converter.read(rawValue, decodedName);

        // If we were looking for a specific cookie and found it, stop early.
        if (name === decodedName) {
          break;
        }
      } catch {
        // Skip cookies that fail to decode.
      }
    }

    return name ? jar[name] : jar;
  }

  /**
   * Remove a cookie by setting its expiry to the past.
   */
  function remove(name: string, attributes?: CookieAttributes): void {
    set(name, "", assign({}, attributes ?? {}, { expires: -1 }));
  }

  /**
   * Create a new CookieJar that inherits this jar's converter but uses
   * merged attributes.
   */
  function withAttributes(extraAttributes: CookieAttributes): CookieJar {
    return createCookieJar(
      converter,
      assign({}, defaultAttributes, extraAttributes),
    );
  }

  /**
   * Create a new CookieJar that inherits this jar's attributes but uses
   * a merged converter.
   */
  function withConverter(
    extraConverter: Partial<CookieConverter>,
  ): CookieJar {
    return createCookieJar(
      assign({}, converter, extraConverter) as CookieConverter,
      defaultAttributes,
    );
  }

  return Object.create(
    { set, get, remove, withAttributes, withConverter },
    {
      attributes: { value: Object.freeze(defaultAttributes) },
      converter: { value: Object.freeze(converter) },
    },
  ) as CookieJar;
}

// ---------------------------------------------------------------------------
// Default instance
// ---------------------------------------------------------------------------

/**
 * Pre-configured CookieJar using the default percent-encoding converter
 * and `path: "/"` so cookies are accessible across the entire site.
 *
 * This is the primary export used throughout the extension to read/write
 * Wildberries cookies (auth tokens, session identifiers, etc.).
 */
export const cookies: CookieJar = createCookieJar(defaultConverter, {
  path: "/",
});
