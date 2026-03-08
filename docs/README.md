# EVIRMA 2 — Документация расширения

## Что это

EVIRMA 2 — расширение для Google Chrome (Manifest V3), которое добавляет продвинутую аналитику, управление ключевыми словами, отслеживание позиций и инструменты оптимизации рекламных кампаний на маркетплейсе Wildberries.

**Версия:** 2.28.4
**Технологический стек:** React 18, TypeScript 5.5, Vite 5, Redux Toolkit, TanStack Query v5, AG Grid, Chart.js

---

## Архитектура

```
┌─────────────────────────────────────────────────────────────┐
│                     Chrome Extension                         │
├─────────────┬────────────────────┬──────────────────────────┤
│   Popup     │   Background       │   Content Scripts         │
│   (React)   │   (Service Worker) │   (3 домена WB)           │
│             │                    │                            │
│ - Анализ    │ - Очистка хранилища│ seller.wildberries.ru     │
│   складов   │ - Прокси запросов  │ cmp.wildberries.ru        │
│ - Подбор    │ - Rate limiting    │ www.wildberries.ru        │
│   ключей    │ - Маршрутизация    │                            │
│ - API ключ  │   сообщений       │ Каждый домен:              │
│             │ - Жизненный цикл   │  ├─ index.ts (isolated)   │
│             │   расширения       │  └─ main-world.ts (MAIN)  │
└─────────────┴────────────────────┴──────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│                     Shared Layer                             │
├─────────────┬──────────────┬─────────────┬─────────────────┤
│   API       │   Bridge     │   Utils     │   Components     │
│             │              │             │                   │
│ - client.ts │ - command-   │ - constants │ - UI (Flex, Icon,│
│ - evirma.ts │   bridge.ts  │ - helpers   │   Button, Alert) │
│ - wb.ts     │ - event-     │ - enums     │ - ErrorBoundary  │
│ - business- │   emitter.ts │ - cookies   │ - chartSetup     │
│   logic.ts  │ - fetch-     │ - types     │ - Analytics      │
│             │   interceptor│             │                   │
└─────────────┴──────────────┴─────────────┴─────────────────┘
```

---

## Принцип работы

### 1. Двухмировая архитектура контент-скриптов

Каждый контент-скрипт состоит из двух файлов:

- **`main-world.ts`** — выполняется в контексте страницы (MAIN world). Имеет доступ к `window.fetch`, `localStorage` и другим API страницы. Устанавливает перехватчики (interceptors).

- **`index.ts`** — выполняется в изолированном мире (isolated world). Имеет доступ к Chrome API (`chrome.runtime`, `chrome.storage`). Содержит React UI, который инжектируется в DOM страницы.

Связь между мирами осуществляется через `CustomEvent` на `document` с уникальным UUID-каналом: `"2ee19d60-0d5f-4713-a6d9-d01abe0ee673"`.

### 2. Система обмена сообщениями (Bridge)

Расширение использует многоуровневую систему обмена сообщениями:

```
Content Script A ──> Background ──> Content Script B
     (exec)      chrome.runtime      (handle)
                  .sendMessage
```

- **CommandBridge** — прямой RPC между двумя контекстами через `chrome.runtime`
- **OriginTabBridge** — трёхступенчатая ретрансляция через background для связи между контент-скриптами разных вкладок
- **Поддержка AbortSignal** — запросы могут быть отменены удалённо

### 3. Перехват сетевых запросов

Расширение monkey-патчит `window.fetch` для:
- Наблюдения за API-вызовами WB (эмитирует события для каждого запроса/ответа)
- Модификации поисковых запросов (appType, авторизация, A/B тесты)
- Сбора статистики по ключевым словам

### 4. Rate Limiting

Background service worker реализует алгоритм Token Bucket для ограничения частоты запросов к API WB:
- CMP fullstat: 1 запрос/сек
- Keyword stats: 4 запроса/сек (burst 4)
- Set-plus: 1 запрос/2 сек

### 5. Chunked Response Protocol

Ответы больше 62MB разбиваются на части с маркером `RESPONSE_TYPE_CHUNKED` и собираются на стороне контент-скрипта.

---

## Модули документации

| Файл | Описание |
|------|----------|
| [background.md](./background.md) | Background Service Worker |
| [content-seller.md](./content-seller.md) | Контент-скрипт для seller.wildberries.ru |
| [content-cmp.md](./content-cmp.md) | Контент-скрипт для cmp.wildberries.ru |
| [content-www.md](./content-www.md) | Контент-скрипт для www.wildberries.ru |
| [shared-api.md](./shared-api.md) | API-клиенты и бизнес-логика |
| [shared-bridge.md](./shared-bridge.md) | Система обмена сообщениями |
| [shared-utils.md](./shared-utils.md) | Утилиты, константы, перечисления |
| [components.md](./components.md) | UI-компоненты и аналитика |
| [popup.md](./popup.md) | Popup расширения |

---

## Технологический стек

| Категория | Технология | Назначение |
|-----------|-----------|------------|
| **Сборка** | Vite 5 + @crxjs/vite-plugin | Сборка расширения Chrome MV3 |
| **UI** | React 18 + TypeScript | Интерфейс, инжектируемый в страницы WB |
| **State** | Redux Toolkit + Redux-Saga | Сложные асинхронные потоки |
| **Server state** | TanStack Query v5 | Кэширование серверных данных |
| **UI state** | Zustand | Лёгкое состояние UI |
| **Таблицы** | AG Grid Community v32 | Таблицы данных |
| **Графики** | Chart.js v4 + react-chartjs-2 | Визуализация данных |
| **Даты** | dayjs + 7 плагинов | Работа с датами, русская локаль |
| **Роутинг** | react-router-dom v5 | Навигация внутри контент-скриптов |
| **Excel** | SheetJS (xlsx v0.18.5) | Экспорт/импорт Excel файлов |
| **NLP** | Snowball stemmer (русский) | Стемминг ключевых слов |
| **Cookies** | Реимплементация js-cookie | Чтение/запись cookies WB |

---

## Ключевые паттерны

### DOM Observer Pattern
Используется `MutationObserver` для ожидания рендеринга React-компонентов WB, после чего в DOM инжектируются React-поддеревья EVIRMA через порталы.

### Мемоизация через WeakMap
Результаты поиска, данные сегментации, статистика по ключевым словам кэшируются в `WeakMap` для избежания повторных вычислений при ре-рендерах React.

### Aggregator Pattern
Объекты с методами `process(item)` + `result()` для построения гистограмм сегментации (бренды, цвета, ценовые диапазоны, рейтинги и т.д.).

### Incognito Storage Split
Ключи Chrome Storage с префиксом ID вкладки инкогнито для изоляции данных инкогнито-сессий. Очистка при закрытии всех инкогнито-окон.

---

## Внешние сервисы

- **evirma.ru** — бэкенд расширения (аутентификация, кластерный поиск, правила ошибок, синхронизация данных)
- **advert-api.wildberries.ru** — API рекламного кабинета WB
- **cmp.wildberries.ru** — платформа управления кампаниями WB
- **seller.wildberries.ru** — портал продавца WB
- **Google Analytics (GA4)** — аналитика использования расширения (ID: G-9FCF3JCFL2)
- **Telegram Bot** — аутентификация через Telegram (@EvirmaBot)
