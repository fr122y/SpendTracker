# Design

## Два слоя

1. Data API отключён владельцем в настройках Supabase (dev и production), вне этого репозитория; это изменение его не проверяет и не обеспечивает. Это первый слой: запросы через PostgREST не доходят до базы.
2. RLS без политик и отозванные права — второй слой на случай, если Data API включат: `anon` и `authenticated` не получают ни прав, ни строк.

## Почему приложение продолжает работать

Приложение и runner миграций подключаются по `DATABASE_URL` как `postgres`. Эта роль владеет всеми таблицами `public` и имеет `BYPASSRLS`, поэтому RLS без политик её не ограничивает. По этой причине не используется `FORCE ROW LEVEL SECURITY`: он распространил бы RLS на владельца и закрыл бы приложению все строки.

## Миграция

- `DO`-блок перебирает `pg_class` с `relkind IN ('r', 'p')` в схеме `public` и выполняет `ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY` через `format`. Список таблиц не зашит, поэтому миграция не зависит от числа и имён таблиц в окружении; `__drizzle_migrations` тоже получает RLS.
- `REVOKE ALL ON ALL TABLES/SEQUENCES IN SCHEMA public FROM anon, authenticated`.
- `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES/SEQUENCES/FUNCTIONS FROM anon, authenticated`. Права по умолчанию от `supabase_admin` остаются: `postgres` не может их менять. Новые таблицы создаёт `postgres`, поэтому к ним применяются только его права по умолчанию.
- Роли `anon` и `authenticated` в REVOKE не проверяются на существование: миграции применяются только к Supabase (в CI нет сервиса Postgres).
- Все операторы идемпотентны. Runner отправляет файл одним simple query, то есть одной неявной транзакцией вместе со строкой журнала; `DO`-блок и эти операторы допустимы в транзакции и в transaction mode пулера.

## Защита от новых таблиц

`scripts/__tests__/migrations-rls.test.js` без базы проверяет каждую миграцию с номером больше `0021`: для каждого `CREATE TABLE "x"` в том же файле должен быть `ALTER TABLE "x" ENABLE ROW LEVEL SECURITY`. Сопоставление проверяется на встроенных примерах (проходящем и падающем), чтобы тест не мог молча ничего не находить. Тест также проверяет содержимое самой `0021`.
