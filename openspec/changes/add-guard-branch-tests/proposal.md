# Proposal

## Why

Многоосевое ревью 2026-12-01 нашло защитные ветки без тестов: откаты оптимистичных обновлений, удаление проекта, архивирование кошелька, перенос расхода между кошельком, категорией и проектом, ветки заголовка секрета вебхука, действия раскладки, дубль общей категории. Три теста держат в моках копии рабочих функций и проверяют копию, а не код. Тест локальной недели не может упасть на машине в UTC. Проверки e2e на горизонтальную прокрутку идут до того, как раскладка перестроилась после смены размера окна. Часть пробелов уже закрыли тесты T-071, T-073, T-074 и T-075; они не дублируются.

## What Changes

- Тесты на защитные ветки в `src/shared/api/__tests__/`, `src/entities/expense/__tests__/`, `src/entities/pocket/__tests__/`, `src/features/auth/__tests__/`, `src/shared/lib/__tests__/`, `src/app/api/webhooks/resend/__tests__/`, `src/widgets/dashboard-grid/__tests__/`, `src/features/add-expense/__tests__/`, `src/features/manage-categories/__tests__/` и новый `src/entities/category/__tests__/category-helpers.test.ts`. Каждый новый тест падает, если сломать защищаемую ветку.
- Моки `weekly-budget.test.tsx`, `analysis-dashboard.test.tsx` и `CategoryManager.test.tsx` используют настоящие функции через `jest.requireActual` вместо копий.
- Тест локальной недели в `finance-selectors.test.ts` не зависит от часового пояса машины: чтения UTC у `Date` и `toISOString` подменяются так, чтобы вернуть предыдущий день.
- E2E `no-horizontal-scroll.spec.ts`, `responsive-layout.spec.ts`, `viewport-resize.spec.ts` и `e2e/utils/viewport-helpers.ts` ждут перестройки раскладки через `expect.poll`, а не фиксированную паузу. Спецификации e2e не добавляются и не удаляются.
- Ни один тест не удаляется и не пропускается, число тестов в существующих файлах не уменьшается.

Правка владельца отдельным Pull Request: один worker и chromium для локального запуска e2e в `playwright.config.ts` и скрипте `test:e2e` в `package.json` (находка `e2e-parallel-shared-account`).

Вне рамок: код приложения, удаление тестов, которые не могут упасть или дублируют другие (список показывается владельцу), тесты мёртвых помощников `getWeeklyStats` и `getWeeklyPersonalStats`, схема базы данных, зависимости.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. Меняются только тесты, тестовые помощники и e2e, поведение приложения не меняется, поэтому изменение объявлено с `skip_specs: true` без spec delta.

## Impact

Затрагиваются тесты в `src/**/__tests__/` и файлы `e2e/`. Код приложения, `jest.config.mjs`, `src/test/setup.ts`, `.github/e2e-specs.txt`, схема базы данных, зависимости и секреты не меняются; `playwright.config.ts` и `package.json` меняет владелец.
