/**
 * Утилиты управления cookie для чтения и записи браузерных cookie.
 *
 * Используется преимущественно для работы с токенами авторизации Wildberries,
 * данными сессии и другим состоянием на основе cookie, хранящимся на wildberries.ru.
 *
 * Представляет собой чистую TypeScript-реализацию библиотеки js-cookie
 * (https://github.com/js-cookie/js-cookie), которая была включена в расширение
 * в минифицированном виде.
 */

// ---------------------------------------------------------------------------
// Типы
// ---------------------------------------------------------------------------

/** Стандартные параметры атрибутов cookie. */
export interface CookieAttributes {
  /**
   * Путь, в рамках которого cookie доступен.
   * По умолчанию `"/"`.
   */
  path?: string;

  /**
   * Домен, которому принадлежит cookie.
   * Если не указан, браузер использует хост текущего документа.
   */
  domain?: string;

  /**
   * Дата истечения срока или количество дней от текущего момента.
   * - Объект `Date` используется напрямую.
   * - Число `number` интерпретируется как количество дней от текущего момента.
   * - Если не указано, cookie становится сессионным.
   */
  expires?: number | Date | string;

  /**
   * Ограничивает cookie только HTTPS-соединениями.
   */
  secure?: boolean;

  /**
   * Атрибут SameSite (`"Strict"`, `"Lax"` или `"None"`).
   */
  sameSite?: "Strict" | "Lax" | "None" | string;

  /** Допускает произвольные вендор-специфичные атрибуты. */
  [key: string]: unknown;
}

/**
 * Пара конвертеров для кодирования значений cookie при записи и декодирования при чтении.
 */
export interface CookieConverter {
  read: (value: string, name: string) => string;
  write: (value: string, name: string) => string;
}

/** Публичный API для работы с cookie, возвращаемый функцией `createCookieJar`. */
export interface CookieJar {
  /** Записать cookie. */
  set: (
    name: string,
    value: string,
    attributes?: CookieAttributes,
  ) => string | undefined;

  /** Прочитать один cookie по имени или все cookie при вызове без аргументов. */
  get: {
    (name: string): string | undefined;
    (): Record<string, string>;
  };

  /** Удалить cookie (устанавливает срок истечения в прошлом). */
  remove: (name: string, attributes?: CookieAttributes) => void;

  /** Вернуть новый CookieJar с объединёнными атрибутами по умолчанию. */
  withAttributes: (attributes: CookieAttributes) => CookieJar;

  /** Вернуть новый CookieJar с объединённым конвертером. */
  withConverter: (converter: Partial<CookieConverter>) => CookieJar;

  /** Замороженные атрибуты по умолчанию для данного jar. */
  readonly attributes: Readonly<CookieAttributes>;

  /** Замороженный конвертер для данного jar. */
  readonly converter: Readonly<CookieConverter>;
}

// ---------------------------------------------------------------------------
// Вспомогательные функции
// ---------------------------------------------------------------------------

/**
 * Поверхностно объединяет свойства одного или нескольких источников в целевой объект.
 * Мутирует и возвращает `target`.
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
// Конвертер по умолчанию
// ---------------------------------------------------------------------------

/**
 * Конвертер по умолчанию обрабатывает стандартное процентное кодирование,
 * которое браузеры используют для значений cookie.
 */
const defaultConverter: CookieConverter = {
  /**
   * Декодирует строку с необработанным значением cookie.
   * Удаляет обрамляющие двойные кавычки (если есть) и выполняет
   * процентное декодирование значения.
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
   * Кодирует значение для записи в `document.cookie`.
   * Выполняет процентное кодирование строки, но восстанавливает определённый
   * набор символов, безопасных в значениях cookie, чтобы они оставались
   * читаемыми для человека.
   */
  write(value: string): string {
    return encodeURIComponent(value).replace(
      /%(2[346BF]|3[AC-F]|40|5[BDE]|60|7[BCD])/g,
      decodeURIComponent,
    );
  },
};

// ---------------------------------------------------------------------------
// Фабрика cookie jar
// ---------------------------------------------------------------------------

/** Количество миллисекунд в одних сутках. */
const MS_PER_DAY = 864e5;

/**
 * Создаёт CookieJar — объект с методами `set`, `get`, `remove`,
 * `withAttributes` и `withConverter`, работающими с `document.cookie`.
 *
 * @param converter        - Пара encode/decode для значений cookie.
 * @param defaultAttributes - Атрибуты по умолчанию, применяемые при каждом вызове `set`.
 * @returns Экземпляр CookieJar.
 */
export function createCookieJar(
  converter: CookieConverter,
  defaultAttributes: CookieAttributes,
): CookieJar {
  /**
   * Записывает (устанавливает) cookie.
   *
   * @param name       - Имя cookie.
   * @param value      - Значение cookie (будет закодировано конвертером).
   * @param attributes - Необязательные атрибуты для данного вызова, объединяемые с defaults.
   * @returns Полная строка присваивания `document.cookie` или `undefined`,
   *          если `document` недоступен (например, в service worker).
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

    // Если expires — число, конвертируем в Date (дней от текущего момента).
    if (typeof mergedAttributes.expires === "number") {
      mergedAttributes.expires = new Date(
        Date.now() + mergedAttributes.expires * MS_PER_DAY,
      );
    }

    // Конвертируем Date в UTC-строку для заголовка cookie.
    if (mergedAttributes.expires instanceof Date) {
      mergedAttributes.expires = mergedAttributes.expires.toUTCString();
    }

    // Кодируем имя cookie, восстанавливая несколько безопасных символов.
    const encodedName = encodeURIComponent(name)
      .replace(/%(2[346B]|5E|60|7C)/g, decodeURIComponent)
      .replace(/[()]/g, escape);

    // Формируем строку атрибутов ("; path=/; secure" и т.д.).
    let attributeString = "";
    for (const attrKey in mergedAttributes) {
      const attrValue = mergedAttributes[attrKey];
      if (!attrValue) {
        continue;
      }
      attributeString += "; " + attrKey;
      if (attrValue !== true) {
        // Обрезаем по первой точке с запятой для предотвращения инъекции атрибутов.
        attributeString += "=" + String(attrValue).split(";")[0];
      }
    }

    const cookieString =
      encodedName + "=" + converter.write(value, name) + attributeString;
    return (document.cookie = cookieString);
  }

  /**
   * Читает cookie.
   *
   * @param name - Если указан, возвращает только значение cookie с данным именем.
   *               Если опущен, возвращает `Record<string, string>` всех доступных cookie.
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

        // Если искали конкретный cookie и нашли его, прерываем перебор досрочно.
        if (name === decodedName) {
          break;
        }
      } catch {
        // Пропускаем cookie, которые не удалось декодировать.
      }
    }

    return name ? jar[name] : jar;
  }

  /**
   * Удаляет cookie, устанавливая срок его истечения в прошлое.
   */
  function remove(name: string, attributes?: CookieAttributes): void {
    set(name, "", assign({}, attributes ?? {}, { expires: -1 }));
  }

  /**
   * Создаёт новый CookieJar, наследующий конвертер данного jar, но использующий
   * объединённые атрибуты.
   */
  function withAttributes(extraAttributes: CookieAttributes): CookieJar {
    return createCookieJar(
      converter,
      assign({}, defaultAttributes, extraAttributes),
    );
  }

  /**
   * Создаёт новый CookieJar, наследующий атрибуты данного jar, но использующий
   * объединённый конвертер.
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
// Экземпляр по умолчанию
// ---------------------------------------------------------------------------

/**
 * Преднастроенный CookieJar, использующий конвертер процентного кодирования
 * по умолчанию и `path: "/"`, чтобы cookie были доступны на всём сайте.
 *
 * Является основным экспортом, используемым в расширении для чтения и записи
 * cookie Wildberries (токены авторизации, идентификаторы сессии и т.д.).
 */
export const cookies: CookieJar = createCookieJar(defaultConverter, {
  path: "/",
});
