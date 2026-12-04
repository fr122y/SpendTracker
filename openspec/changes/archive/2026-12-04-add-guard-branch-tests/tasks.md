# Tasks

## 1. Тесты защитных веток и моки

- [x] 1.1 Сверить каждый пробел с текущим `main`; пробел, который уже ловит существующий тест, отметить как закрытый с именем теста и не дублировать.
- [x] 1.2 Тесты действий: `project-actions`, `pocket-actions`, `expense-actions.shared`, `expense-actions.project`, `layout-actions`.
- [x] 1.3 Тесты сущностей, регистрации и почты: откаты в `queries.optimistic` расхода и кошелька, `store`, `register-action`, `account-email-webhooks`. Ответ 500 маршрута вебхука Resend уже закрыт PR #155: `route.test.ts`, «answers 500 and logs when processing fails unexpectedly»; дубль не пишется.
- [x] 1.4 Тесты фич и сетки: `dashboard-grid` (сброс на своё место и в конечную зону колонки), `CategoryManager`, новый `category-helpers.test.ts`. Ветка `ExpenseForm` с исчезнувшей предложенной категорией уже закрыта PR #153: `ExpenseForm.test.tsx`, «asks for a category when the suggested one was deleted»; дубль не пишется. Сброс из другой колонки и перестановка внутри колонки закрыты PR #152.
- [x] 1.5 Переписать моки `weekly-budget`, `analysis-dashboard` и `CategoryManager` на настоящие функции; сделать тест локальной недели в `finance-selectors` независимым от часового пояса.
- [x] 1.6 Для каждого нового теста сломать защищаемую ветку локально, увидеть падение и вернуть код; `git diff` по коду приложения пуст.

## 2. E2E: ожидание перестройки раскладки

- [x] 2.1 В `e2e/utils/viewport-helpers.ts`, `no-horizontal-scroll.spec.ts`, `responsive-layout.spec.ts`, `viewport-resize.spec.ts` ждать перестройки через `expect.poll` перед проверкой горизонтальной прокрутки, без добавления и удаления спецификаций.
- [x] 2.2 Проверить `npx tsc --noEmit` и eslint локально; e2e проверяет job `e2e` в CI.

## 3. Проверки

- [x] 3.1 Выполнить `npm run validate` и `npm run spec:check`; число тестов в каждом существующем файле не уменьшилось.

## 4. Правки владельца

- [ ] 4.1 Один worker и chromium для локального e2e в `playwright.config.ts` и скрипте `test:e2e` в `package.json`; правка `e2e/README.md`. Не сделано в этом change: `playwright.config.ts` защищён, правку вносит владелец отдельным PR.
