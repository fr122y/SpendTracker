# Tasks

## 1. Изменение

- [x] 1.1 Обновить `postgres` до `^4.2.0`; проверить breaking changes 4.x против использования в репозитории.
- [x] 1.2 Заменить `ssl: false` на `ssl: 'require'` в `src/shared/db/client.ts` и четырёх скриптах; исправить комментарий в `client.ts`.

## 2. Проверка

- [x] 2.1 `npm run spec:check` и `npm run validate`.
- [x] 2.2 `npm run db:migrate` против базы разработки подключается по TLS и не находит неприменённых миграций; `select 1` с опциями приложения проходит.
- [ ] 2.3 Владелец: preflight (`db-migration-preflight.mjs`) проходит по TLS в прогоне workflow `DB Migration`. Локально не проверен: с WSL-хоста сессии из нескольких запросов через пулер зависают и на `main` до обновления (см. `design.md`).

## 3. Владелец

- [ ] 3.0 Владелец: e2e в CI на Pull Request проходят против базы разработки по TLS.
- [ ] 3.1 Владелец: Preview-деплой PR открывается, вход и запись расхода работают.
- [ ] 3.2 Владелец, после merge: Production работает, вход и запись расхода проходят, в логах нет ошибок подключения к базе.

## 4. Шаг 2: проверка цепочки сертификатов

- [x] 4.1 Тест `scripts/__tests__/db-tls.test.js` (написан до реализации, падал): константа равна файлу CA, отпечаток SHA-256, сертификат — CA, нет `ssl: 'require'`, `ssl: false`, `rejectUnauthorized: false` в пяти файлах.
- [x] 4.2 `certs/supabase-root-2021-ca.crt` и `certs/README.md`; константа `src/shared/db/supabase-root-ca.ts`; `client.ts` использует `{ ca, rejectUnauthorized: true }`.
- [x] 4.3 `scripts/lib/db-ssl.mjs`; четыре скрипта импортируют его вместо `ssl: 'require'`.
- [x] 4.4 `npm run spec:check`, `npm run validate`; `npm run db:migrate` против dev с проверкой цепочки не находит неприменённых миграций; `select 1` с опциями приложения проходит.
- [ ] 4.5 Владелец: e2e в CI на Pull Request проходят против базы разработки с проверкой цепочки.
- [ ] 4.6 Владелец: Preview-деплой PR открывается, вход и запись расхода работают.
- [ ] 4.7 Владелец, после merge: прогон workflow `DB Migration` с `preflight_only` проходит.
- [ ] 4.8 Владелец, после merge: Production работает, вход и запись расхода проходят, в логах нет ошибок подключения к базе.
