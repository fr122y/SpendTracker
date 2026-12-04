# Tasks

## 1. Сервер входа

- [x] 1.1 Удалить провайдер Google, `DrizzleAdapter`, callback `signIn` и событие `createUser` из `src/shared/auth/index.ts` и `src/shared/auth/config.ts`; `unstable_update` остаётся.
- [x] 1.2 `account-profile.ts` не читает таблицу `account`; поля `provider` и `hasPassword` остаются.
- [x] 1.3 Тест профиля Google переписан как «аккаунт без пароля»; строки `jest.mock('next-auth/providers/google')` убраны из тестов сессий и `authorize`.

## 2. Страница входа

- [x] 2.1 Unit: `AuthTabs` не показывает кнопку Google и разделитель «или» ни на вкладке входа, ни на вкладке регистрации (тест переписан, число тестов прежнее).
- [x] 2.2 `AuthTabs` не рендерит `SignInButton` и не знает ошибки `UseCredentialsSignIn` и `OAuthAccountNotLinked`.

## 3. Документация и спецификация

- [x] 3.1 README: из стека, возможностей и переменных окружения убраны Google OAuth, Drizzle adapter, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`.
- [x] 3.2 Spec delta `account`: «Change the password» без упоминания входа через Google.

## 4. Проверка

- [x] 4.1 `npm run validate` и `npm run spec:check` проходят.
- [x] 4.2 Preview: на /login нет кнопки Google; вход по паролю; регистрация нового аккаунта открывает дашборд с категориями; /account показывает «Email и пароль» и форму смены пароля. Отправка формы регистрации вручную не проверялась (в приложении нет удаления аккаунта); её покрывает e2e в CI.
- [x] 4.3 Отдельный PR владельца: удалить `sign-in-button.tsx` и его тест, экспорт в `src/features/auth/index.ts`. Зависимость `@auth/drizzle-adapter` остаётся: вместе с ней ставится `@auth/core`, из которого проект импортирует типы (`session-revocation.ts`, `types.ts`, `schema.ts`).
