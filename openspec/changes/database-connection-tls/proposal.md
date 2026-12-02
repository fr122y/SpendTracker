# Proposal

## Why

Приложение и скрипты миграций и backfill подключаются к Postgres (Supabase) с `ssl: false`, то есть пароль и данные идут по сети открытым текстом (T-072). Комментарий в `src/shared/db/client.ts` объяснял это тем, что пулер Supavisor якобы не отвечает на TLS; это неверно. Эксперимент владельца 2026-12-01: пулер поддерживает TLS на портах 6543 и 5432, а зависание при любом TLS-параметре было ошибкой postgres.js 3.4.8 и 3.4.10; с 4.0.0 и 4.2.0 `ssl: 'require'` работает.

## What Changes

- `postgres` (postgres.js) обновляется с `^3.4.8` до `^4.2.0`.
- В `src/shared/db/client.ts` и в `scripts/db-migrate.mjs`, `scripts/db-migration-preflight.mjs`, `scripts/backfill-keyword-mappings.mjs`, `scripts/backfill-layout-config.mjs` `ssl: false` заменяется на `ssl: 'require'`.
- Неверный комментарий в `client.ts` заменяется фактическим: `prepare: false` нужен для transaction mode пулера, TLS обязателен, цепочка сертификатов пока не проверяется.

Вне рамок: проверка цепочки сертификатов (`ssl: true` или `ca` с CA Supabase) падает с `SELF_SIGNED_CERT_IN_CHAIN`, потому что Supabase подписывает своим CA; это отдельный следующий шаг.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `data-access`: подключение к базе только по TLS.

## Impact

Схема и данные не меняются. Мажорная версия postgres.js 4 меняет поведение драйвера (типы параметров решает сервер, ES module, Node 20+); оценка по каждому изменению — в `design.md`. Владелец проверяет Preview и после merge Production.
