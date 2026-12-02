# Proposal

## Why

Приложение и скрипты миграций и backfill подключаются к Postgres (Supabase) с `ssl: false`, то есть пароль и данные идут по сети открытым текстом (T-072). Комментарий в `src/shared/db/client.ts` объяснял это тем, что пулер Supavisor якобы не отвечает на TLS; это неверно. Эксперимент владельца 2026-12-01: пулер поддерживает TLS на портах 6543 и 5432, а зависание при любом TLS-параметре было ошибкой postgres.js 3.4.8 и 3.4.10; с 4.0.0 и 4.2.0 `ssl: 'require'` работает.

## What Changes

- `postgres` (postgres.js) обновляется с `^3.4.8` до `^4.2.0`.
- В `src/shared/db/client.ts` и в `scripts/db-migrate.mjs`, `scripts/db-migration-preflight.mjs`, `scripts/backfill-keyword-mappings.mjs`, `scripts/backfill-layout-config.mjs` `ssl: false` заменяется на `ssl: 'require'`.
- Неверный комментарий в `client.ts` заменяется фактическим: `prepare: false` нужен для transaction mode пулера, TLS обязателен.
- Шаг 2: `ssl: 'require'` во всех пяти местах заменяется полной проверкой `{ ca, rejectUnauthorized: true }`: цепочка сертификата сервера и имя хоста проверяются против закреплённого корневого CA Supabase (Supabase Root 2021 CA). Без своего CA проверка падает с `SELF_SIGNED_CERT_IN_CHAIN`, потому что Supabase подписывает своим CA, поэтому сертификат хранится в репозитории: `certs/supabase-root-2021-ca.crt`, константа `src/shared/db/supabase-root-ca.ts` для приложения, общий модуль `scripts/lib/db-ssl.mjs` для скриптов. Переключателя для отключения проверки нет.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `data-access`: подключение к базе только по TLS с проверкой цепочки и имени хоста против закреплённого CA Supabase.

## Impact

Схема и данные не меняются. Мажорная версия postgres.js 4 меняет поведение драйвера (типы параметров решает сервер, ES module, Node 20+); оценка по каждому изменению — в `design.md`. Смена или истечение CA Supabase (2031-04-26) обрывает все подключения до замены файла и константы. Владелец проверяет Preview и после merge Production.
