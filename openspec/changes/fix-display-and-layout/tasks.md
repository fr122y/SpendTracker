# Tasks

## 1. Раскладка: ресайз пары колонок

- [x] 1.1 Unit: смещение разделителя меняет ширину только колонки и следующей за ней, сумма ширин прежняя; ни одна колонка пары не становится у́же 15%; колонка, уже у́же 15%, не сжимается дальше. Три теста зажима в `layout-store.test.ts` переписаны, число тестов прежнее.
- [x] 1.2 `resizeColumn(columnId, deltaPercent)` применяет смещение к паре через чистую функцию с `MIN_COLUMN_WIDTH = 15`; `dashboard-grid.tsx` передаёт смещение без пересчёта ширины.

## 2. Раскладка: перенос на подсвеченное место

- [x] 2.1 Unit: перенос в другую колонку на подсвеченный виджет ставит перенесённый виджет на его индекс; зона в конце колонки ставит его последним; перестановка внутри колонки не меняется.
- [x] 2.2 `moveWidget(widgetId, fromColumnId, toColumnId, toIndex?)` вставляет по индексу; `handleDrop` передаёт `toIndex`.

## 3. Спецификация раскладки

- [x] 3.1 Spec delta `dashboard-layout`: ADDED «Resize moves a pair of neighbouring columns» и «Dropping a widget places it at the highlighted position».

## 4. Проверка раскладки

- [x] 4.1 `npx jest src/features/layout-editor src/widgets/dashboard-grid`, `npm run validate` и `npm run spec:check` проходят.
- [ ] 4.2 Preview (desktop): разделитель в обе крайние точки — ни одна колонка не у́же 15%, нет горизонтальной прокрутки; виджет, брошенный на второе место другой колонки, стоит вторым. `layout_config.config`: сумма ширин 100, ни одной ширины меньше 15, порядок как на экране. Прежняя раскладка восстановлена.

## 5. Показатели, калькулятор и лишние записи (следующий PR)

- [ ] 5.1 Задачи и spec delta добавит PR `task/t074-display-and-calculator`: `session-and-connectivity`, `savings-calculator`, `weekly-budget`, `spending-analysis`.

## 6. Мёртвый код (PR владельца)

- [ ] 6.1 Задачи добавит PR `task/t074-remove-dead-code`; spec delta нет, поведение не меняется.
