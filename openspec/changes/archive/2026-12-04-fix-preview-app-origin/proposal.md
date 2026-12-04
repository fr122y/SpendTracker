# Proposal

## Why

На Vercel Preview действие «ссылка-приглашение» в общий бюджет отвечает 500: `APP_ORIGIN` там не задан, а у каждого Preview свой хост, поэтому постоянное значение задать нельзя. `getInviteOrigin` в `shared-budget-invite-actions.ts` и `getAppOrigin` в `auth-actions.ts` бросают ошибку, когда `APP_ORIGIN` нет и `NODE_ENV` равен `production`, а на Preview он тоже `production`.

## What Changes

- Один серверный помощник `getAppOrigin(purpose)` в `src/shared/lib/app-origin.ts` (`import 'server-only'`, вне barrel `@/shared/lib`) вместо двух копий. Порядок: `APP_ORIGIN`, если задан; только при `VERCEL_ENV === 'preview'` — системные переменные Vercel `VERCEL_BRANCH_URL`, затем `VERCEL_URL` с префиксом `https://`; вне production — `http://localhost:3000`; иначе ошибка.
- Production не меняется: при `VERCEL_ENV=production` без `APP_ORIGIN` ссылка не строится и действие бросает ошибку, даже если `VERCEL_URL` задан.
- Origin не выводится из заголовков запроса.
- Unit-тесты помощника; `README.md` и `docs/context/ACCOUNT_EMAIL_PRODUCTION_CHECKLIST.md` описывают новое правило.

Вне рамок: настройки переменных в Vercel, ручная проверка ссылки на Preview (после деплоя Preview), схема базы данных, зависимости.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. Требования к приглашениям и письмам не меняются, меняется только выбор origin по окружению развёртывания, поэтому изменение объявлено с `skip_specs: true` без spec delta.

## Impact

`src/shared/lib/app-origin.ts`, `src/shared/api/shared-budget-invite-actions.ts`, `src/shared/api/auth-actions.ts`, тесты в `src/shared/lib/__tests__/`, `README.md`, `docs/context/ACCOUNT_EMAIL_PRODUCTION_CHECKLIST.md`.
