# Proposal

## Why

Ревью входа и точек доступа нашло дефекты, подтверждённые в коде:

- `getSafeCallbackUrl` проверяет только `startsWith('/')` и `!startsWith('//')`. Браузер читает `/\evil.com` и путь с табуляцией как `//evil.com`, поэтому после входа можно уйти на чужой сайт (open redirect).
- Matcher middleware не исключает `api/cron` и иконки приложения: ежедневный cron получает 307 на /login и не выполняется, `icon.svg` и `apple-icon.png` недоступны без входа.
- `assertCanUseSharedBudget`, `assertCanManageSharedBudgetExpense` и `getSharedCategoryForExpense` экспортируются из файлов `'use server'` и принимают `userId` от клиента, то есть вызываются как Server Actions с чужим id. `getSharedCategoryForExpense` при этом возвращает данные чужой категории.
- `updateSettings` передаёт в `.set()` все поля от клиента, кроме нескольких известных (mass assignment).
- Формы входа, регистрации, сброса пароля и аккаунта не обрабатывают отклонённый запрос: кнопка остаётся заблокированной, сообщения нет.
- Тесты не закрепляют защиту токенов сброса, отзыв старых токенов при новом запросе, различие `auth` и `authFresh`, `authorize` провайдера Credentials, ветки `CRON_SECRET` и matcher middleware.

## What Changes

- `callbackUrl` разбирается так, как это делает браузер (WHATWG URL), и принимается только если остаётся на том же сайте; `/\evil.com`, URL с табуляцией, `//evil.com` и абсолютные чужие URL заменяются путём по умолчанию. Обычные пути вроде `/account?x=1` возвращаются без изменений.
- Middleware не проверяет сессию для `api/cron` (маршрут сам проверяет `CRON_SECRET`) и для `icon.svg`, `apple-icon.png`.
- Проверки доступа (`assertCanUseSharedBudget`, `assertCanManageSharedBudgetExpense`, `getSharedCategoryForExpense` и приватные хелперы членства) переезжают в обычный server-only модуль без `'use server'`; вызвать их как Server Action больше нельзя.
- `updateSettings` записывает только `salary`, `salaryDay`, `advanceDay`.
- Формы входа, регистрации, сброса пароля и аккаунта при отклонённом запросе показывают сообщение об ошибке сети и снова включают кнопку отправки (`try/finally`).
- Новые тесты: защита токенов сброса, отзыв старых токенов при новом запросе, `auth` и `authFresh` в тестах действий аккаунта, `authorize` провайдера Credentials, ветки секрета cron, matcher middleware.

Требования в spec delta добавлены только для наблюдаемого поведения: безопасный `callbackUrl` и ошибка сети в формах. Исключения middleware, перенос проверок доступа, белый список полей настроек и новые тесты не меняют поведение, описанное в спецификациях, поэтому текста требований для них нет.

Вне рамок: баннер подтверждения email и кнопка приглашения в общий бюджет (тоже без обработки отклонённого запроса), провайдер Google.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `account`: безопасный адрес возврата после входа; формы входа и аккаунта переживают сбой сети.

## Impact

Код: `src/shared/lib/auth-redirect.ts`, `src/middleware.ts`, новый `src/shared/api/shared-budget-access.ts`, `src/shared/api/shared-budget-actions.ts`, `shared-category-actions.ts`, `shared-keyword-actions.ts`, `expense-actions.ts`, `expense-delete.ts`, `settings-actions.ts`, `src/features/auth/ui/*-form.tsx`, `src/app/account/account-forms.tsx` и их тесты. Схема базы не меняется.

Риски: требования «Leave the login page out of history after sign-in» и `/login?callbackUrl=%2Faccount` должны продолжить работать — обычные относительные пути возвращаются без изменений. После переноса проверок доступа моки в тестах переводятся на новый путь модуля.
