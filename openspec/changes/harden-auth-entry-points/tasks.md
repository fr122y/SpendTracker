# Tasks

## 1. Адрес возврата и middleware

- [x] 1.1 Unit: `getSafeCallbackUrl` для `/\evil.com`, `/\t/evil.com`, `//evil.com`, `https://evil.com`, `null`, `/`, `/account?x=1` и своего fallback.
- [x] 1.2 `getSafeCallbackUrl` разбирает адрес через `new URL`, сравнивает origin и отклоняет путь, который после нормализации начинается с `//` (`/..//evil.com`).
- [x] 1.3 Unit: matcher middleware не захватывает `api/cron`, `icon.svg`, `apple-icon.png`, `api/auth`, захватывает `/account` и `/login`.
- [x] 1.4 Matcher middleware исключает `api/cron`, `icon.svg`, `apple-icon.png`.
- [x] 1.5 Unit: маршрут cron отвечает 401 на неверный секрет и на незаданный `CRON_SECRET`.

## 2. Проверки доступа

- [x] 2.1 Новый server-only модуль `src/shared/api/shared-budget-access.ts` с хелперами членства, `assertCanUseSharedBudget`, `assertCanManageSharedBudgetExpense`, `getSharedCategoryForExpense`.
- [x] 2.2 Экспорты удалены из файлов `'use server'`, импорты потребителей и моки тестов переведены на новый модуль.
- [x] 2.3 Сторожевой тест: экспорт из файла `'use server'` не принимает параметр с идентификатором пользователя.

## 3. Белый список настроек

- [x] 3.1 Unit: лишние поля (`id`, `userId`) не попадают в `.set()` ни в транзакции, ни напрямую.
- [x] 3.2 `updateSettings` записывает только `salary`, `salaryDay`, `advanceDay`.

## 4. Формы

- [x] 4.1 Unit: отклонённый запрос в формах входа, регистрации, запроса и сброса пароля, имени и пароля на /account показывает ошибку сети и включает кнопку.
- [x] 4.2 `try/catch/finally` в этих формах; после успешного входа кнопка не включается до перехода.
- [x] 4.3 Формы на /account при отклонённом запросе сначала проверяют сессию: истёкшая сессия показывает «Сессия истекла», а не ошибку сети.
- [x] 4.4 Формы входа и регистрации перед `signIn` проверяют доступность сервера: `next-auth` при сбое сети не бросает ошибку, а уводит вкладку на страницу ошибки.

## 5. Тесты входа

- [x] 5.1 Условия захвата токена в `resetPassword` и `verifyEmail` (`usedAt IS NULL`).
- [x] 5.2 Новый запрос сброса помечает старые токены использованными до вставки нового.
- [x] 5.3 Тесты действий аккаунта различают `auth` и `authFresh`; смена пароля без свежей сессии отклоняется.
- [x] 5.4 `authorize` провайдера Credentials: нормализация email, пустой пароль, неверный и верный пароль.

## 6. Проверка

- [x] 6.1 `npm run spec:check` и `npm run validate`.
- [ ] 6.2 E2E в CI зелёные.
- [ ] 6.3 Ручная проверка на Preview: вход с `callbackUrl=/\evil.com` остаётся на сайте, `/login?callbackUrl=%2Faccount` возвращает на /account, иконки открываются без входа.
