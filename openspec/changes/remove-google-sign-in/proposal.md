# Proposal

## Why

Вход через Google подключён в коде, но не используется: ключи Google для приложения не создавались, аккаунтов, созданных через Google, нет, и владелец не планирует этот способ входа. Решение владельца — удалить его полностью, а не прятать.

Мёртвый путь входа несёт дефекты, найденные ревью:

- `google-signup-seed-swallowed`: событие Auth.js `createUser` заполняет настройки и категории нового Google-пользователя вне транзакции регистрации; Auth.js глотает ошибку, и пользователь остаётся без строк `user_settings`, `layout_config` и категорий.
- `auth-credentials-and-google-link-untested`: callback `signIn`, запрещающий привязку Google к аккаунту с паролем, не покрыт тестами. Половина про `authorize` провайдера Credentials уже покрыта тестами; половина про привязку исчезает вместе с callback.

## What Changes

- Конфигурация Auth.js остаётся с одним провайдером Credentials и JWT-сессиями: удаляются провайдер Google, `DrizzleAdapter`, callback `signIn` и событие `createUser`. Единственный путь создания пользователя — регистрация, которая заполняет данные по умолчанию в своей транзакции.
- Профиль аккаунта больше не читает таблицу `account`; поля `provider` и `hasPassword` остаются.
- Страница /login больше не показывает кнопку «Войти через Google» и разделитель «или»; сообщения для ошибок `UseCredentialsSignIn` и `OAuthAccountNotLinked` удаляются: первую выдавал удалённый callback, вторую Auth.js выдаёт только при связывании OAuth-аккаунтов через адаптер.
- README больше не упоминает Google OAuth, Drizzle adapter и переменные `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`.
- Тесты Google переписываются в тесты удаления; ни один тестовый файл не удаляется, число тестов в файлах не уменьшается.

Вне рамок этого PR (отдельный PR с merge владельцем): компонент `sign-in-button.tsx` и его тестовый файл, экспорт в `src/features/auth/index.ts`, зависимость `@auth/drizzle-adapter`. Таблицы `account`, `session`, `verificationToken` остаются без миграции.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `account`: требование «Change the password» больше не называет вход через Google источником аккаунта без пароля.

## Impact

Код: `src/shared/auth/index.ts`, `src/shared/auth/config.ts`, `src/shared/auth/account-profile.ts`, `src/features/auth/ui/auth-tabs.tsx` и их тесты, `README.md`. Схема базы не меняется.

Риски: регистрация и вход по паролю должны работать как раньше; новый пользователь получает настройки, раскладку и категории из транзакции регистрации. Проверка на Preview: на /login нет кнопки Google, вход и регистрация проходят, /account показывает «Email и пароль» и форму смены пароля.
