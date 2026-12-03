# Proposal

## Why

Многоосевое ревью 2026-12-01 нашло на дашборде показатели, которые расходятся с данными, раскладку, которую можно сломать, ошибки калькулятора, лишние записи при уходе из поля и мёртвый код. Решения владельца: чинить показатели, ресайз и перетаскивание, калькулятор и лишние записи; ресайз двигает пару соседних колонок и не даёт сделать колонку у́же 15%; мёртвый код удалить вместе с его тестами.

Изменение идёт тремя Pull Request; каждый добавляет свой spec delta в эту папку.

Раскладка (этот PR):

- `column-resize-breaks-total-width`: `resizeColumn` меняет ширину одной колонки, соседние не трогает, и сумма ширин уходит от 100%.
- `column-resize-allows-zero-width`: ширина зажата только в `0..100`, колонку можно сжать до нуля.
- `layout-move-ignores-drop-index`, `cross-column-drop-ignores-index`: при переносе в другую колонку `moveWidget` не получает индекс подсвеченного места и всегда ставит виджет в конец колонки.

Показатели, калькулятор и лишние записи (PR `task/t074-display-and-calculator`): `weekly-percent-capped-at-100`, `expense-log-total-ignores-scope`, `expense-log-empty-state-under-filter`, `analysis-stale-selected-name-groups`, `shared-effect-clears-invite`, `stacked-bars-inner-radius`, `refreshed-toast-on-pages-without-data`, `metadata-description-english`, `calculator-unary-minus-before-paren`, `calculator-zero-div-zero-label`, `calculator-exponent-result`, `bucket-unconditional-blur-writes`, `weekly-limit-blur-writes-unchanged`.

Мёртвый код (отдельный PR с merge владельцем): `dead-design-tokens`, `dead-responsive-container`, `dead-weekly-stats`, `widget-placeholder-dead-code`, `unused-auth-exports`, `jwt-name-claim-unused-unvalidated`.

## What Changes

- Перетаскивание разделителя меняет ширину только двух соседних колонок: левая получает то, что теряет правая, сумма ширин не меняется. Ресайз не сжимает колонку у́же 15%. Сохранённая раскладка с колонкой у́же 15% читается как есть и не переписывается.
- Виджет, брошенный на подсвеченное место другой колонки, встаёт на это место; зона в конце колонки ставит его последним. Перестановка внутри одной колонки остаётся прежней.
- PR показателей и калькулятора: процент недельного бюджета выше 100; итог дня в журнале по выбранному «Личные/Общие»; под фильтром без операций — сообщение о фильтре и его сброс, а не «Нет операций за этот день»; выбранная группа названий, которой больше нет, не опустошает детали анализа; ссылка-приглашение не пропадает при смене лимита общего бюджета; у сложенных столбцов графика скруглён только верхний сегмент; описание страницы на русском; калькулятор (`−(…)`, `0÷0`, результат вне диапазона показывается как «—»); уход из поля лимита, дохода или названия категории дохода без изменения ничего не сохраняет; уведомление «Данные обновлены» только при показанных данных.
- PR владельца: удаление мёртвого кода и его тестов; поведение приложения не меняется.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `dashboard-layout`: новые требования «Resize moves a pair of neighbouring columns» и «Dropping a widget places it at the highlighted position» (этот PR).
- `session-and-connectivity`: MODIFIED «Refresh stale data when the user returns to the tab» (уведомление только при показанных данных; PR показателей).
- `savings-calculator`: MODIFIED «Calculate with on-screen buttons and a caret» (минус перед скобкой и значением, результат вне диапазона) и «Name a division by zero» (`0÷0`).
- `weekly-budget`: MODIFIED «Show real weekly spending against the effective limit» (процент выше 100) и «Accept only a positive personal weekly limit for the user's week» (уход из поля без изменения ничего не сохраняет). Оба требования меняет и `fix-data-and-form-errors` (T-073), который архивируется раньше; блоки этой дельты взяты из его текста и сохраняют все его сценарии.
- `spending-analysis`: MODIFIED «Filter details by selectable name groups» (выбранная группа исчезла).

## Impact

Код PR раскладки: `src/features/layout-editor/model/queries.ts`, `src/widgets/dashboard-grid/ui/dashboard-grid.tsx` и их тесты. Код PR показателей и калькулятора: `weekly-budget.tsx`, `expense-log.tsx`, `analysis-category-details-dialog.tsx`, `daily-spending-chart.tsx`, `src/app/layout.tsx`, `app-freshness-controller.tsx`, `bucket-editor.tsx`, `src/shared/lib/math-eval.ts`, `src/features/calculator/lib/expression.ts`, `calculator-panel.tsx` и их тесты. Общий вычислитель `math-eval.ts` читает и поле суммы: `-(5)` там по-прежнему отклоняется как отрицательная сумма. Формат `layout_config.config` и схема базы не меняются, миграции нет. `ColumnResizer` по-прежнему сообщает смещение в процентах.

Риски: раскладку с колонкой у́же 15% ресайз не нормализует до первого перетаскивания этой пары. Проверка на Preview (ширина desktop): разделитель в обе крайние точки — ни одна колонка не у́же 15%, нет горизонтальной прокрутки; виджет, брошенный на второе место другой колонки, стоит вторым; в `layout_config.config` сумма ширин 100, порядок виджетов как на экране; затем прежняя раскладка восстанавливается.
