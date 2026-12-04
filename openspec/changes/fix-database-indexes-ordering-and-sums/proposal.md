# Proposal

## Why

Многоосевое ревью 2026-12-01 (T-076) нашло в базе и в денежных суммах шесть проблем; пять из них подтверждаются текущим кодом:

- `missing-indexes-on-expense`: у `expense` нет индексов по `userId`, `sharedBudgetId` и `projectId`, у `project` и `allocation_bucket` — по `userId`. `getExpenses`, проверка «На руках» под блокировкой проекта, `getProjects` и список корзин распределения дохода читают таблицу целиком.
- `expenses-returned-without-order` и `expense-list-unstable-day-order`: `getExpenses` не задаёт `ORDER BY`, а журнал сортирует только по дате. Порядок операций одного дня — физический порядок строк, он меняется после любого `UPDATE`; новая оптимистичная запись встаёт в конец дня, а после ответа сервера может переместиться.
- `project-cash-check-float-sum`: «На руках» складывается из рублей с копейками как float. Сумма получает двоичную погрешность (0,3 − 0,1 = 0,19999…), и возврат ровно всего остатка отклоняется и сервером, и формой.
- `weekly-overbudget-float-noise`: недельные суммы складываются как float, и ровно потраченный лимит с копейками (0,1 + 0,2 при лимите 0,3) подсвечивается как перерасход 0 ₽.
- `delete-project-lock-order` уже исправлена: `deleteProject` первым запросом транзакции берёт `SELECT … FOR UPDATE` строки проекта, и тест `project-actions.test.ts` это проверяет. Изменений не требуется.

Решения владельца (T-068, 2026-12-04): в эту же работу входят внешний ключ `expense.projectId → project.id` с `ON DELETE RESTRICT`, ограничение на `operationType` и удаление таблиц `account`, `session`, `verificationToken`, оставшихся после удаления входа через Google. Миграция данные не чистит: при расходах без проекта она падает и откатывается.

## What Changes

- Миграция `0022_expense_indexes.sql`: индексы `expense ("userId", "date")`, `expense ("sharedBudgetId")`, `expense ("projectId")`, `project ("userId")`, `allocation_bucket ("userId")`.
- Миграция `0023_expense_project_fk_and_operation_type.sql`: внешний ключ `expense.projectId → project.id ON DELETE RESTRICT` и `CHECK` на `operationType` со значениями `expense`, `project_withdrawal`, `project_return`, `pocket_transfer`. Перед добавлением блок `DO` считает нарушающие строки и при ненулевом числе прерывает миграцию с этим числом.
- Миграция `0024_drop_oauth_tables.sql`: `DROP TABLE IF EXISTS` для `account`, `session`, `verificationToken`; их определения удаляются из `src/shared/db/schema.ts`.
- `schema.ts` повторяет все три миграции: `index()`, `references()` и `check()`.
- `getExpenses` возвращает строки по `date desc, createdAt desc, id asc` и отдаёт `createdAt`; журнал сортирует так же, запись без `createdAt` (ещё не сохранённая) считается самой новой своего дня.
- «На руках» проекта на сервере (`assertProjectCashCovers`, `getProjectCashBalance`) и на клиенте (`getProjectCashOnHand`) считается в целых копейках через `rublesToKopecks`.
- Недельные суммы (`getWeeklyBudgetCoverage`, `getSharedWeeklyBudgetCoverage`, `getWeeklyBudgetSummary`) округляются до копеек через `roundToKopecks`. Первое движение источника пополнения в пределах дня определяется по `createdAt`, а не по позиции в списке: порядок списка теперь «новые сверху».

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `projects`: «Keep project returns within cash on hand» — «На руках» считается точно до копейки; возврат ровно всего остатка с копейками проходит.
- `weekly-budget`: «Show real weekly spending against the effective limit» — суммы точны до копейки; ровно потраченный лимит не показывает «Сверх бюджета».
- `expense-editing`: новое требование о порядке операций одного дня в журнале.

## Impact

Код: `drizzle/0022`–`0024`, `src/shared/db/schema.ts`, `src/shared/api/expense-actions.ts`, `src/shared/api/project-helpers.ts`, `src/shared/lib/finance-selectors.ts`, `src/shared/lib/index.ts`, `src/shared/types/index.ts`, `src/entities/expense/ui/expense-list.tsx` и их тесты.

Зависимости: другой PR меняет строку импорта `AdapterAccountType` в `schema.ts`; здесь импорт удаляется вместе с таблицами, конфликт решается при rebase.

Риски: миграции применяет владелец, сначала к базе разработки, затем к боевой. 0023 откатится, если в базе есть расход с несуществующим проектом или неизвестным `operationType`; запросы предварительной проверки — в PR. 0024 необратимо удаляет строки трёх таблиц. Новый код работает и на старой схеме: он не зависит ни от индексов, ни от ограничений, а таблицы удаляются только из определения схемы.
