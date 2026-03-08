# UI-компоненты и аналитика

## Файлы

- `src/components/ui/core.ts` — Базовые UI-компоненты и Chrome Storage
- `src/components/ui/index.ts` — Карта реэкспортов библиотек
- `src/components/ui/D59klTH8.exportmap.ts` — Маппинг обфусцированных экспортов
- `src/components/ErrorBoundary.tsx` — Обработка ошибок и доменные данные
- `src/components/chartSetup.ts` — Регистрация Chart.js
- `src/components/dayjsSetup.ts` — Настройка dayjs + русская локаль
- `src/components/querySetup.ts` — Экспорт TanStack Query
- `src/components/storeSetup.ts` — Экспорт Redux/Saga/Reselect
- `src/components/toastSetup.ts` — Экспорт react-hot-toast
- `src/components/tooltipAndTags.ts` — Экспорт rc-tooltip + react-tag-autocomplete
- `src/components/lvovich.ts` — Склонение русских имён
- `src/components/zustandStore.ts` — Экспорт Zustand

---

## core.ts — Базовые компоненты

### Chrome Storage Wrapper

`createChromeStorage<T>(options)` — типизированная обёртка над `chrome.storage`:

**Возможности:**
- Префикс ключей (`keyPrefix`)
- Сериализация/десериализация
- Автоматическое истечение (`expiredAt`: `"+10m"`, `"+6h"`, `"+24h"`)
- Разделение инкогнито (префикс `incognito/`)
- Слушатели изменений
- Обёртка ошибок (`StorageError`, `StorageContextLostError`)

**Форматы `expiredAt`:**
- `"+10s"` — 10 секунд
- `"+5m"` — 5 минут
- `"+6h"` — 6 часов
- `"+1d"` — 1 день

### Session ID / Client ID

- **Session ID** — UUID, обновляется каждые 30 минут бездействия. Хранится в `chrome.storage.local`.
- **Client ID** — постоянный UUID для идентификации устройства. Не разделяется между инкогнито и обычным режимом.

### Flex

Компонент-обёртка для flexbox-лейаутов:

```typescript
<Flex type="horizontal" gap="m" align="center" wrap={true}>
  {children}
</Flex>
```

**Gap-система:** xs(4px), s(8px), m(12px), l(16px), xl(20px), 2xl(24px), 3xl(28px), 4xl(32px)

### Icon

40 иконок через CSS `mask-image`. Каждая иконка — inline SVG data URI.

```typescript
<Icon name="rocket" rotate={90} />
// Или через именованный подкомпонент:
<Icon.Rocket />
```

**Доступные иконки:**
android, apple, arrow, calculator, calendar, check, chevron, circleCheck, circleClose, circleInfoFill, clock, cloud, connectorOff, copy, cross, crown, desktop, download, feedback, link, location, message, play, plus, profile, questionCircle, rocket, ruble, sale, settings, signIn, signOut, star, stopCircle, target, telegram, trash, warehouseCart, warning

### Logo

Компонент логотипа EVIRMA:
- `LogoSvg` — SVG "V"-логотип с градиентом (4 цветовых варианта: dev, prod, white, black)
- `LogoTitle` — текст "EVIRMA"
- `LogoWithVersion` — текст + бейдж версии
- `Logo` — SVG + текст + опционально версия

### Spinner

Анимированный SVG-круг с CSS-анимацией. Задержка анимации рассчитывается от момента монтирования для синхронизации нескольких спиннеров.

### Button

7 визуальных вариантов: default, purple, grey, blue, white, transparent, link
4 размера: default, small, middle, small-grid
Поддержка loading-состояния (автоматически отображает Spinner).

### AlertMessage

4 типа: default, warning, error, success
Опциональные: логотип, заголовок, сообщение, кнопка закрытия, кнопки действий.

### Google Analytics

Отправка событий через Measurement Protocol (GA4):
- **Measurement ID:** `G-9FCF3JCFL2`
- **Методы:** pageView, click, advClick, advView, noTgClick, custom
- Анонимизация URL (замена чисел на `__id__`)
- Привязка к session_id и client_id

---

## ErrorBoundary.tsx — Обработка ошибок

### useKeywordList
React Query хук для загрузки данных ключевых слов из Evirma API (`POST /v1/keyword/list`). Кэширование: `staleTime: Infinity`, `gcTime: 1 час`.

### usePromotionCreatives
Загрузка рекламных промо-панелей WB. Кэш: 24 часа.

### transformProduct / transformProductDetail
Трансформация сырых данных товара WB в структурированные объекты с дополнительными метриками (deliveryTime, position, warehouse name, sizes).

### VersionUpdateBanner
Баннер обновления: проверяет наличие новой версии расширения каждые 30 минут. При наличии показывает "Вышла версия X.X.X с исправлениями" + кнопку "Обновить вручную".

### ErrorFallback
Компонент для отображения ошибок:
- `UnauthorizedError` / `AuthRequiredError` / сетевые ошибки → инструкция перейти на seller.wildberries.ru
- Остальные ошибки → стандартный fallback

---

## Деобфускационная архитектура

### D59klTH8.exportmap.ts
Таблица обратного маппинга: обфусцированный однобуквенный ключ экспорта → внутренняя переменная → читаемое имя → npm-пакет.

### ui/index.ts
Карта реэкспортов всех библиотек из одного файла (React, ReactDOM, Router, Redux, Query, Zustand, dayjs, Chart.js, FileSaver, toast, tooltip и утилиты).

### Setup-файлы
Каждый setup-файл соответствует деобфусцированному чанку оригинального бандла и реэкспортирует нужные модули с читаемыми именами.
