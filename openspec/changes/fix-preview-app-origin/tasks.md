# Tasks

## 1. Реализация

- [x] 1.1 Помощник `getAppOrigin` в `src/shared/lib/app-origin.ts`: `APP_ORIGIN`, на Preview `VERCEL_BRANCH_URL` и `VERCEL_URL`, localhost вне production, ошибка в production.
- [x] 1.2 `shared-budget-invite-actions.ts` и `auth-actions.ts` вызывают помощник вместо своих копий.
- [x] 1.3 Unit-тесты: `APP_ORIGIN` побеждает на Preview; Preview с `VERCEL_BRANCH_URL`; Preview только с `VERCEL_URL`; production без `APP_ORIGIN` бросает при заданном `VERCEL_URL`; localhost вне production.
- [x] 1.4 Обновить `README.md` и `docs/context/ACCOUNT_EMAIL_PRODUCTION_CHECKLIST.md`.

## 2. Проверки

- [x] 2.1 `npm run validate` и `npm run spec:check`.
- [ ] 2.2 Ручная проверка на Preview после деплоя: ссылка-приглашение создаётся и ведёт на хост ветки.
