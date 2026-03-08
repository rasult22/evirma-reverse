# Система обмена сообщениями (Bridge)

## Файлы

- `src/shared/bridge/command-bridge.ts` (1004 строки) — RPC-мост через Chrome Runtime
- `src/shared/bridge/event-emitter.ts` — Pub/Sub через CustomEvent
- `src/shared/bridge/fetch-interceptor.ts` — Перехват window.fetch

---

## command-bridge.ts — RPC-мост

### Проблема
Chrome расширение состоит из нескольких изолированных контекстов (background, content scripts, popup), которым нужно вызывать функции друг у друга. Стандартный `chrome.runtime.sendMessage` не поддерживает типизацию, abort-сигналы и автоматическую сериализацию ошибок.

### Решение
Типизированная RPC-абстракция с двумя вариантами:

#### CommandBridge (прямой)
Прямой двусторонний обмен между любыми двумя контекстами через `chrome.runtime`:

```
exec(command, args, options)  — Отправить команду и ждать ответ
post(command, args, options)  — Отправить команду без ожидания (fire-and-forget)
handle(command, handler)      — Зарегистрировать обработчик команды
```

#### OriginTabBridge (трёхступенчатый)
Трёхступенчатая ретрансляция для связи между контент-скриптами разных вкладок:

```
Content Script A ──exec("toBackground")──> Background
Background ──exec("toContent/cmd")──> Content Script B
Content Script B ──response──> Background ──response──> Content Script A
```

Background автоматически находит нужную вкладку по `origin` URL, создаёт новую если нужно, и ожидает готовности контент-скрипта (polling каждые 500мс, таймаут 15 сек).

### Ключевые механизмы

#### Сериализация ошибок
Ошибки не могут быть переданы через `chrome.runtime.sendMessage` напрямую. Мост сериализует `Error` (включая всю цепочку `.cause`) в plain-объект `SerializedError` и восстанавливает на принимающей стороне.

#### Abort-сигналы
- Каждый запрос получает уникальный `signalId`
- При отмене AbortSignal отправляется сообщение `MessageType.Abort` с этим ID
- Принимающая сторона создаёт локальный `AbortController` и прерывает обработку

#### Tab-scoped сигналы (только background)
- Background создаёт AbortController для каждой вкладки
- При закрытии вкладки (`onRemoved`) — все запросы этой вкладки отменяются
- При навигации (`onUpdated`, status=loading) — все запросы отменяются

#### Автоматический retry
Для OriginTabBridge используется до 5 попыток повторной отправки при ошибках канала (`isChannelCloseError`, `isContextLostError`).

### Предсозданные экземпляры

| Экземпляр | Назначение |
|-----------|------------|
| `requestAdapterBackgroundBridge` | HTTP-запросы от CS → background |
| `requestAdapterOriginTabBridge` | HTTP-запросы CS → CS через background |
| `requestQueueBackgroundBridge` | Очередь rate limit |

---

## event-emitter.ts — Pub/Sub через CustomEvent

### Проблема
Скрипты в MAIN world и isolated world не могут обмениваться данными напрямую (разные JS-контексты). Единственный общий объект — `document`.

### Решение
`createEventEmitter(channelName)` — создаёт pub/sub систему на основе `document.dispatchEvent(new CustomEvent(...))`:

```typescript
// MAIN world:
emitter.emit("intercepted-request", { url: "..." });

// Isolated world:
emitter.addListener("intercepted-request", (data) => { ... });
```

Все сообщения передаются через один DOM-событие с UUID-каналом: `"2ee19d60-0d5f-4713-a6d9-d01abe0ee673"`. Внутри `detail` содержится `{ name, payload }`.

### localStorage Interceptor
`installLocalStorageInterceptor()` — monkey-патчит `localStorage.setItem`, чтобы каждая запись эмитировала событие `InterceptedSetItem` с ключом и значением. Это позволяет isolated-world контент-скрипту реагировать на изменения storage, сделанные хост-страницей.

---

## fetch-interceptor.ts — Перехват window.fetch

### Проблема
Расширению нужно наблюдать за всеми HTTP-запросами, которые делает страница WB, и в некоторых случаях модифицировать их (например, менять параметры поиска).

### Решение
`installFetchInterceptor()` — заменяет `window.fetch` на версию с middleware-конвейером:

```
[preHandlers] → [userMiddleware] → [postHandlers]
     │                                    │
     ├── emitRequestMiddleware      ├── defaultFetchMiddleware
     │   (эмитирует событие          │   (выполняет реальный fetch)
     │    InterceptedRequest)        │
     │                               └── emitResponseMiddleware
     │                                   (эмитирует событие
     │                                    InterceptedRequestResponse)
```

#### Middleware API
Каждый middleware получает `{ url, init }` и контекст `{ originalFetch, response, setResponse }`:
- Может модифицировать URL и заголовки
- Может установить свой response через `setResponse`
- Может вернуть `false` для прерывания конвейера

#### Добавление middleware
```typescript
const interceptor = installFetchInterceptor();
interceptor.addHandlers([searchRequestMiddleware]);
```

Пользовательские middleware вставляются между pre- и post-хендлерами.
