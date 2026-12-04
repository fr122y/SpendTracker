# Tasks

## 1. Миграции и схема

- [x] 1.1 `drizzle/0022_expense_indexes.sql`: индексы `expense ("userId", "date")`, `expense ("sharedBudgetId")`, `expense ("projectId")`, `project ("userId")`, `allocation_bucket ("userId")`; `IF NOT EXISTS`, без `CONCURRENTLY`.
- [x] 1.2 `drizzle/0023_expense_project_fk_and_operation_type.sql`: `DO`-блоки с подсчётом сирот и неизвестных `operationType`, затем внешний ключ `ON DELETE RESTRICT` и `CHECK`; данные не чистятся.
- [x] 1.3 `drizzle/0024_drop_oauth_tables.sql`: `DROP TABLE IF EXISTS` для `account`, `session`, `verificationToken`, без `CASCADE`.
- [x] 1.4 `src/shared/db/schema.ts` повторяет миграции: `index()`, `references()` с `onDelete: 'restrict'`, `check()`; определения трёх таблиц и импорт `AdapterAccountType` удалены.
- [x] 1.5 `deleteProject` удаляет операции проекта до проекта в одной транзакции после `FOR UPDATE` (уже так; тест `project-actions.test.ts` есть).

## 2. Порядок журнала

- [x] 2.1 `getExpenses` сортирует по `date desc, createdAt desc, id asc` и возвращает `createdAt`; тест в `expense-actions.shared.test.ts`.
- [x] 2.2 `compareOperationsNewestFirst` в `shared/lib`; `ExpenseList` сортирует им, запись без `createdAt` сверху своего дня; тест в `ExpenseList.test.tsx`.
- [x] 2.3 Первое движение источника пополнения недели определяется по дате и `createdAt`, не по позиции; тест на оба порядка списка.

## 3. Суммы

- [x] 3.1 `assertProjectCashCovers` и `getProjectCashBalance` считают в копейках; тесты 0,3 − 0,1 и возврат на копейку больше.
- [x] 3.2 `getProjectCashOnHand` считает в копейках; тест 0,7 + 0,1 и 0,3 − 0,1 − 0,2.
- [x] 3.3 Недельные суммы округлены `roundToKopecks`; тест 0,1 + 0,2 при лимите 0,3 без перерасхода.

## 4. Проверка

- [x] 4.1 Каждый новый тест падает на сломанном коде и проходит на исправленном.
- [x] 4.2 `npm run validate` и `npm run spec:check` проходят.
- [x] 4.3 Миграции 0022–0024 применены к базе разработки (`npm run db:migrate`, оркестратор), затем проверка на Preview по списку из PR.
- [ ] 4.4 Владелец выполняет запросы предварительной проверки на боевой базе и применяет миграции через `DB Migration`.
