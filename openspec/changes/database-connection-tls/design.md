# Design

## TLS

Шаг 1: `ssl: 'require'` шифрует соединение, но не проверяет цепочку сертификатов, как `sslmode=require` в libpq. Это защищает от пассивного перехвата, но не от активного MITM.

Шаг 2: все пять мест используют `ssl: { ca, rejectUnauthorized: true }`, где `ca` — корневой CA Supabase (Supabase Root 2021 CA, SHA-256 `80:70:25:AD:…:CA:FA`, до 2031-04-26). postgres.js передаёт объект в `tls.connect`, поэтому Node проверяет и цепочку, и имя хоста; сервер без такой цепочки отвергается. `ssl: { rejectUnauthorized: true }` без `ca` и `ssl: 'verify-full'` против dev через пулер падают с `SELF_SIGNED_CERT_IN_CHAIN`: CA Supabase нет в системном хранилище. Переключателя для отключения проверки нет: локальной разработки нет, всё проверяется на Preview.

### Хранение CA

- `certs/supabase-root-2021-ca.crt` — канонический файл, байтовая копия скачанного из Supabase Dashboard; происхождение и отпечаток — в `certs/README.md`.
- `src/shared/db/supabase-root-ca.ts` — тот же PEM строковой константой для приложения. Чтение файла через `fs` в рантайме не используется: приложение работает на Vercel serverless, где файл попадает в функцию только через трассировку бандлера, и это хрупко.
- `scripts/lib/db-ssl.mjs` читает файл относительно `import.meta.url` и экспортирует объект `ssl` для четырёх скриптов.
- `scripts/__tests__/db-tls.test.js` проверяет, что константа равна файлу, отпечаток SHA-256 совпадает с записанным, сертификат является CA, а в пяти файлах нет `ssl: 'require'`, `ssl: false` и `rejectUnauthorized: false`. Тест читает файлы как текст и не загружает ESM-драйвер.

Опция задаётся явно во всех пяти местах создания клиента. В postgres.js 4 (`src/index.js`, разбор опций) явная опция `ssl` в коде важнее и `sslmode`/`ssl` в query-строке URL, и `PGSSLMODE`; URL важнее только переменной окружения. Поэтому ни URL, ни окружение не могут выключить TLS в этих пяти местах.

## Вне рамок

- `drizzle.config.ts` (drizzle-kit: `db:push`, `db:studio`) принимает только URL и здесь не меняется. `db:push` выполняет только владелец, drizzle-kit не входит ни в приложение, ни в путь миграций. Известный пробел, в этом изменении не закрыт.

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

- `npm run db:migrate` против dev подключается по TLS и не находит неприменённых миграций; `select 1` с опциями приложения проходит. На шаге 2 то же проверено с проверкой цепочки.
- Негативная проверка координатора 2026-12-02 против dev, postgres.js 4.2.0: с CA Supabase и `rejectUnauthorized: true` `select 1` проходит; с `rejectUnauthorized: true` без CA и с `ssl: 'verify-full'` соединение отвергается с `SELF_SIGNED_CERT_IN_CHAIN`.
- Случай несовпадения имени хоста не прогонялся. Он опирается на стандартный `checkServerIdentity` Node, который опции не переопределяют: postgres.js передаёт объект `ssl` в `tls.connect` без изменений и задаёт `servername`. Тест `db-tls.test.js` запрещает `checkServerIdentity` в общем модуле скриптов и требует точные опции в `client.ts`.
- Смена CA Supabase или истечение срока (2031-04-26) обрывает все подключения, пока файл и константа не заменены вместе (порядок — в `certs/README.md`).
- Production проверяется только после merge, если владелец не разрешит проверку до merge.
- `db-migration-preflight.mjs` локально не проверен: с этой машины (WSL) он зависает до таймаута и на неизменённом `main` (postgres 3.4.8, `ssl: false`), а пробный набор из 7 запросов зависал на случайном запросе в каждом из трёх прогонов (v4 с TLS, v4 без TLS, v3 без TLS). Это существующее поведение сессий из нескольких запросов через пулер с этого хоста, не следствие обновления. Preflight проверяется прогоном workflow `DB Migration` владельцем.
