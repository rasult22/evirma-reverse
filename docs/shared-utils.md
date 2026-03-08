# Утилиты, константы, перечисления

## Файлы

- `src/shared/enums.ts` — Перечисления и стемминг русского текста
- `src/shared/utils/constants.ts` — Конфигурация приложения и URL
- `src/shared/utils/helpers.ts` — Утилитарные функции (аналог lodash)
- `src/shared/types/index.ts` — Общие типы данных
- `src/shared/marketplace/searchSettings.ts` — Настройки поиска на WB
- `src/shared/storage/cookies.ts` — Управление cookies

---

## enums.ts — Перечисления и стемминг

### Перечисления

| Enum | Описание |
|------|----------|
| `StorageArea` | Типы хранилищ Chrome: Local, Sync, Session |
| `StorageAccessLevel` | Уровни доступа к хранилищу |
| `AutoAdvertType` | Типы авто-рекламы WB: Auto(8), SearchCatalog(9) |
| `RuntimeContext` | Контексты расширения: PopUp(0), Background(1), ContentScript(2) |
| `ExtensionMessage` | Типы сообщений: Ping, Pong, OpenTab, CloseTab, Broadcast и др. |

### Стемминг
`parseAndStemWords(text)` — разбивает текст на слова, приводит к нижнему регистру и применяет русский стеммер Snowball. Стоп-слова (30 штук: "это", "как", "под", "так" и др.) и короткие слова (< 3 символов) не стеммируются.

### Вспомогательные функции
- `getStorageArea(area)` — возвращает `chrome.storage[area]` или бросает ошибку
- `isDateExpired(date, now)` — проверяет, истекла ли дата

---

## constants.ts — Конфигурация

Главный конфиг `APP_CONFIG`:

```typescript
{
  appName: "evirma",
  appNamePublic: "EVIRMA",
  release: "2.28.4",
  locale: "ru-RU",

  wb: {
    marketPlaceBaseUrl: "https://www.wildberries.ru",
    sellerServiceBaseUrl: "https://seller.wildberries.ru",
    cmpServiceBaseUrl: "https://cmp.wildberries.ru",
    // ...
  },

  evirma: {
    site: "https://evirma.ru",
    bot: "https://t.me/EvirmaBot?start",
    extensionLanding: "https://chrome.evirma.ru",
    // ...
  },

  outRoute: {
    marketPlaceSearch: "/catalog/0/search.aspx?search=:search",
    marketPlaceProduct: "/catalog/:id/detail.aspx",
    cmpOpenApiModal: "/campaigns/list/all?showApiTokenModal=true",
  }
}
```

---

## helpers.ts — Утилитарные функции

Реимплементация основных функций lodash, используемых в расширении:

| Функция | Аналог lodash | Описание |
|---------|---------------|----------|
| `chunk(array, size)` | `_.chunk` | Разбить массив на группы |
| `difference(array, ...excluded)` | `_.difference` | Значения из array, отсутствующие в excluded |
| `debounce(func, wait, options)` | `_.debounce` | Отложенный вызов с leading/trailing/maxWait |
| `intersection(...arrays)` | `_.intersection` | Общие значения всех массивов |
| `cloneDeep(value)` | `_.cloneDeep` | Глубокое клонирование (через structuredClone) |
| `groupBy(collection, iteratee)` | `_.groupBy` | Группировка по ключу |
| `get(object, path, default)` | `_.get` | Получение значения по пути |
| `set(object, path, value)` | `_.set` | Установка значения по пути (защита от prototype pollution) |
| `uniq(array)` | `_.uniq` | Уникальные значения |
| `uniqBy(array, iteratee)` | `_.uniqBy` | Уникальные значения по ключу |
| `flatMap(collection, iteratee)` | `_.flatMap` | Map + flatten |
| `orderBy(collection, iteratees, orders)` | `_.orderBy` | Сортировка |
| `sum(array)` | `_.sum` | Сумма чисел |
| `mean(array)` | `_.mean` | Среднее арифметическое |

Все функции экспортируются как с полными именами, так и с однобуквенными алиасами (`a`, `b`, `c`...) для совместимости с обфусцированным кодом.

---

## types/index.ts — Общие типы

| Тип | Описание |
|-----|----------|
| `ExtensionMessageEnvelope<T>` | Обёртка сообщения расширения (source, action, data) |
| `TabInfo` | Информация о вкладке (tabId, url) |
| `StorageValue<T>` | Обёртка значения хранилища с expiration |
| `ApiError` | Ответ об ошибке API |
| `WbProduct` | Базовая информация о товаре WB |
| `WbCampaign` | Информация о рекламной кампании WB |

---

## searchSettings.ts — Настройки поиска

### Назначение
Управление параметрами перехвата поисковых запросов WB.

### Настройки

| Параметр | Тип | По умолчанию | Описание |
|----------|-----|-------------|----------|
| `appType` | `AppType` | Web(1) | Тип приложения (Web/Android/iOS) |
| `withAuth` | `boolean` | true | Включить авторизацию |
| `withAbTesting` | `boolean` | false | Включить A/B тестирование |
| `withPersonalization` | `boolean` | false | Включить персонализацию |

### AppType enum
- `ALL = 0` — Все платформы
- `Web = 1` — Веб-версия
- `Android = 32` — Android
- `IOS = 64` — iOS

### Перехватчик поиска
`interceptSearchRequest` — middleware для fetch interceptor, который модифицирует запросы к `/common/v18/search`:
1. Устанавливает `appType` в query params
2. Удаляет `authorization` header если `withAuth=false`
3. Удаляет `x-userdata` и `uclusters` если персонализация отключена
4. Удаляет split-параметры A/B тестирования если отключено

---

## cookies.ts — Управление cookies

### Назначение
Чистая TypeScript-реимплементация библиотеки js-cookie для чтения/записи cookies на wildberries.ru.

### API

```typescript
const cookies = createCookieJar(converter, defaultAttributes);

cookies.set(name, value, { expires: 7, path: "/" });
cookies.get(name);      // один cookie
cookies.get();           // все cookies
cookies.remove(name);

// Создание производных jar с изменёнными настройками:
const secureCookies = cookies.withAttributes({ secure: true });
const customCookies = cookies.withConverter({ read: ..., write: ... });
```

### Converter
Пара функций encode/decode для значений cookies:
- `read(value)` — декодирует percent-encoding, удаляет кавычки
- `write(value)` — percent-кодирует, но сохраняет безопасные символы читаемыми

### Защита от инъекций
Значение атрибутов обрезается по первой точке с запятой (`;`) для предотвращения инъекции атрибутов cookies.
