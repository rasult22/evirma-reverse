# API-клиенты и бизнес-логика

## Файлы

- `src/shared/api/client.ts` — HTTP/Fetch клиент
- `src/shared/api/evirma.ts` — API клиент EVIRMA
- `src/shared/api/wildberries.ts` — API клиент Wildberries
- `src/shared/api/business-logic.ts` — Бизнес-логика обработки данных
- `src/shared/api/response-parser.ts` — Парсинг ответов API

---

## client.ts — HTTP-клиент

### Назначение
Обёртка над нативным `fetch` API с типизированной обработкой запросов/ответов, поддержкой abort-сигналов, параметризованных URL и структурированных классов ошибок.

### Ключевые компоненты

#### ParameterizedPath
Шаблон URL с подстановкой параметров (`:param`). Параметры заменяются в порядке убывания длины ключа, чтобы `:productId` заменился раньше `:product`.

```typescript
const url = resolveParameterizedPath({
  path: "/api/v1/products/:id",
  params: { id: "42" }
});
// => "/api/v1/products/42"
```

#### Иерархия ошибок

| Класс | Описание |
|-------|----------|
| `RequestError` | Базовая ошибка запроса |
| `RequestAbortError` | Запрос прерван через AbortSignal |
| `RequestNetworkError` | Сетевая ошибка (DNS, TCP) |
| `RequestOfflineError` | Нет подключения к интернету |
| `RequestSecurityError` | Нарушение CORS/CSP |
| `RequestSecurityRedirectError` | Непрозрачный редирект |
| `RequestTimeoutError` | Превышение таймаута |

#### CORS-диагностика
При ошибке `"Failed to fetch"` в режиме CORS, клиент делает повторный запрос в режиме `no-cors` для определения типа ошибки (security vs network).

#### Парсинг ответов
Трёхуровневая стратегия:
1. Явно указанный `responseType` → прямой парсинг
2. Ошибка парсинга → автодетекция по `Content-Type`
3. Без `responseType` → автодетекция по `Content-Type`

---

## evirma.ts — API EVIRMA

### Назначение
Взаимодействие с бэкендом evirma.ru: аутентификация, информация о пользователе, кластерный поиск ключевых слов.

### Аутентификация

Двухэтапная через Telegram:
1. `POST /v1/auth/ext/url` — получение ссылки для авторизации в Telegram
2. Polling `GET /v1/auth/ext/check/:token` — проверка подтверждения (каждые 3 сек, макс. 30 мин)
3. `GET /v1/auth/ext/userinfo` — получение профиля и токена
4. `POST /v1/auth/ext/logout` — выход

### Хранение токенов
- Access token хранится в `chrome.storage.local` с префиксом `request/evirma-api`
- JWT декодируется для извлечения `userId`
- WB user data (`userId`, `supplierId`) читаются из localStorage/cookies на cmp.wildberries.ru

### Кластерный поиск
`GET /v1/cluster/search?query=...` — возвращает кластеризованные данные по частоте ключевых слов, количеству товаров, конверсионным метрикам.

### Обнаружение конкурентов
HEAD-запросы к ассетам 3 конкурирующих расширений для определения их наличия у пользователя.

---

## wildberries.ts — API Wildberries

### Назначение
Эндпоинты WB рекламного кабинета и CDN.

### Группы API

| Группа | Базовый URL | Описание |
|--------|-------------|----------|
| `evirmaDataApi` | evirma.ru/api | Отправка статистики CTR и метаданных ключевых слов |
| `wbCmpPlusApi` | CMP proxy | Управление фиксированными фразами (rate limit: 1/2с) |
| `wbCmpFullStatApi` | CMP proxy | Полная статистика кампании (ArrayBuffer, кэш 10 мин) |
| `wbCmpAdvertPresetApi` | CMP proxy | Исключение ключевых слов, пагинированный список |
| `wbAdvertKeywordsStatsApi` | advert-api.wb.ru | Статистика по ключевым словам (rate limit: 4/с) |
| `wbAdvertStatWordsApi` | advert-api.wb.ru | Список ключевых слов кампании |
| `wbAdvertAutoApi` | advert-api.wb.ru | Управление исключениями авто-кампаний |
| `wbAdvertSearchApi` | advert-api.wb.ru | Управление ключевыми словами поисковых кампаний |
| `wbCdnApi` | cdn.wbbasket.ru | Главное меню и маршруты медиа CDN |
| `evirmaApiTokenApi` | evirma.ru/api | Проверка/сохранение API токена поставщика |
| `evirmaAuthSyncApi` | evirma.ru/api | Синхронизация данных продавцов с бэкендом |
| `wbSupplierPortalApi` | seller.wb.ru | JSON-RPC для данных поставщика |

### Парсинг JWT токена
`parseToken(raw)` — декодирует JWT, извлекает `exp`, `scopes`, определяет протухание.

### Маскировка данных
- `maskEmail("john@example.com")` → `"j***n@example.com"`
- `maskPhone("+79991234567")` → `"+799***4567"`

---

## business-logic.ts — Бизнес-логика

### Назначение
Классификация ключевых слов, агрегация статистики, расчёт метрик, утилиты для работы с датами.

### Типы ключевых слов

| Тип | Описание |
|-----|----------|
| `common` | Обычное ключевое слово |
| `excluded` | Минус-фраза (исключённое) |
| `fixed` | Фиксированная фраза (plus) |

### Парсеры ключевых слов

Три адаптера для разных форматов API WB:

1. **`parseKeywordsFromCmpOld`** — формат CMP stat-words (keywords/pluse/excluded)
2. **`parseKeywordsFromApiV1`** — WB Advertising API v1 (аналогичная структура)
3. **`parseKeywordsFromApiV2`** — WB Advertising API v2 (clusters/excluded)

### Расчёт метрик

```
CTR = (clicks / views) × 100
CPC = sum / clicks
CPM = (sum × 1000) / views
```

### Агрегация статистики

`aggregateSheetRows(sheet, extractIdentity, groupKey)` — универсальная агрегация строк Excel-таблицы:
- Группирует по ключу (keyword или catalogId)
- Суммирует views, clicks, sum
- Строит посуточную разбивку
- Вычисляет CTR/CPC/CPM для каждого дня и итого

### Парсинг CMP fullstat
`parseFullStatFromCmp(data, xlsxRead, sheetToJson)` — парсит бинарный Excel-дамп с двумя листами:
- "Статистика по ключевым словам"
- "Статистика по каталогу"

### Разбивка дат
`splitDateRange(range, chunkDays, dayjs)` — разбивает диапазон дат на поддиапазоны (макс. 7 дней), для пагинации запросов к WB API.

### Сбор CTR-данных
`collectKeywordCtrData(stats, articleNmId, advertId, lastSendDate, now)` — определяет какие комбинации keyword/day нужно отправить на бэкенд evirma:
- Только ключевые слова с `views >= 100`
- Только дни в окне `[lastSendDate, now]`
- Итоговая строка по каждому ключевому слову

### Мутация типов ключевых слов
- `applyKeywordTypeChange` — меняет тип ключевых слов, ревертит несовпадающие в "common"
- `applyKeywordTypeChangeExistingOnly` — меняет тип только существующих ключевых слов

---

## response-parser.ts — Парсинг ответов

### Назначение
Утилиты парсинга тела `Response` с поддержкой:
- Явного формата (`arrayBuffer`, `blob`, `json`, `formData`, `stream`, `text`)
- Автодетекции по `Content-Type`
- Безопасного fallback при ошибке парсинга

Используется `response.clone()` для каждой попытки чтения, чтобы не потреблять исходный Response.
