# Design

## TLS

`ssl: 'require'` шифрует соединение, но не проверяет цепочку сертификатов, как `sslmode=require` в libpq. Это защищает от пассивного перехвата, но не от активного MITM. Проверка цепочки (`ssl: { ca }` с корневым CA Supabase) — следующий шаг.

Опция задаётся явно во всех пяти местах создания клиента; URL и `PGSSLMODE` её не переопределяют: в postgres.js 4 опция `ssl` и URL важнее `PGSSLMODE`.

## Breaking changes postgres.js 4 и их влияние

- Типы параметров решает сервер (`infer: false`): Drizzle передаёт даты колонок `timestamp` строкой ISO через `mapToDriverValue`, а единственный сырой `sql` с датой (`rate-limit.ts`) передаёт строку с приведением `::timestamptz`. Supabase работает в UTC. Влияния нет.
- Только ES module, Node.js 20+: репозиторий требует Node >= 20.19, все импорты `import postgres from 'postgres'`.
- `sql.array()` удалён: не используется.
- Транзакции (rollback на COMMIT, released connection, unsafe `begin`, ошибка построения запроса прерывает транзакцию): runner миграций отправляет файл одним simple query без своего `BEGIN`/`COMMIT`, Drizzle использует `sql.begin`; поведение ужесточилось только для ошибочных сценариев.
- Домены читаются как базовый тип, `infinity`-timestamps, повтор при `53300`, ошибки `target_session_attrs` и неизвестной аутентификации, логирование ошибок `sql.subscribe`, типы TypeScript как ES module: не используются или безвредны.
- `PGSSLMODE` теперь читается: опция `ssl` задана явно и имеет приоритет.

## Jest

postgres.js 4 — только ES module, а Jest в репозитории не трансформирует `node_modules`. Два набора, которые доходили до драйвера, его не открывают: `rate-limit.test.ts` (импортирует `drizzle-orm/postgres-js` для рендеринга SQL) мокает модуль `postgres`, `pocket-helpers.test.ts` мокает `@/shared/db`, как остальные наборы. Альтернатива — трансформировать `postgres` в конфигурации Jest; это отдельный PR владельца.

## Проверка и риски

- `npm run db:migrate` против dev подключается по TLS и не находит неприменённых миграций; `select 1` с опциями приложения проходит.
- `db-migration-preflight.mjs` локально не проверен: с этой машины (WSL) он зависает до таймаута и на неизменённом `main` (postgres 3.4.8, `ssl: false`), а пробный набор из 7 запросов зависал на случайном запросе в каждом из трёх прогонов (v4 с TLS, v4 без TLS, v3 без TLS). Это существующее поведение сессий из нескольких запросов через пулер с этого хоста, не следствие обновления. Preflight проверяется прогоном workflow `DB Migration` владельцем.
