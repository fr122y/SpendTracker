# Proposal

## Why

Многоосевое ревью 2026-12-01 нашло на дашборде показатели, которые расходятся с данными, раскладку, которую можно сломать, ошибки калькулятора, лишние записи при уходе из поля и мёртвый код. Решения владельца: чинить показатели, ресайз и перетаскивание, калькулятор и лишние записи; ресайз двигает пару соседних колонок и не даёт сделать колонку у́же 15%; мёртвый код удалить вместе с его тестами.

Изменение идёт тремя Pull Request; каждый добавляет свой spec delta в эту папку.

Раскладка (этот PR):

- `column-resize-breaks-total-width`: `resizeColumn` меняет ширину одной колонки, соседние не трогает, и сумма ширин уходит от 100%.
- `column-resize-allows-zero-width`: ширина зажата только в `0..100`, колонку можно сжать до нуля.
- `layout-move-ignores-drop-index`, `cross-column-drop-ignores-index`: при переносе в другую колонку `moveWidget` не получает индекс подсвеченного места и всегда ставит виджет в конец колонки.

Показатели, калькулятор и лишние записи (следующий PR): `weekly-percent-capped-at-100`, `expense-log-total-ignores-scope`, `expense-log-empty-state-under-filter`, `analysis-stale-selected-name-groups`, `shared-effect-clears-invite`, `stacked-bars-inner-radius`, `refreshed-toast-on-pages-without-data`, `metadata-description-english`, `calculator-unary-minus-before-paren`, `calculator-zero-div-zero-label`, `calculator-exponent-result`, `bucket-unconditional-blur-writes`, `weekly-limit-blur-writes-unchanged`.

Мёртвый код (отдельный PR с merge владельцем): `dead-design-tokens`, `dead-responsive-container`, `dead-weekly-stats`, `widget-placeholder-dead-code`, `unused-auth-exports`, `jwt-name-claim-unused-unvalidated`.

## What Changes

- Перетаскивание разделителя меняет ширину только двух соседних колонок: левая получает то, что теряет правая, сумма ширин не меняется. Ресайз не сжимает колонку у́же 15%. Сохранённая раскладка с колонкой у́же 15% читается как есть и не переписывается.
- Виджет, брошенный на подсвеченное место другой колонки, встаёт на это место; зона в конце колонки ставит его последним. Перестановка внутри одной колонки остаётся прежней.
- Следующий PR: процент недельного бюджета выше 100, итог журнала по выбранному «Личные/Общие», пустое состояние под фильтром, калькулятор (`−(…)`, `0÷0`, результат вне диапазона), уход из поля без изменения ничего не сохраняет, уведомление об обновлении только при показанных данных.
- PR владельца: удаление мёртвого кода и его тестов; поведение приложения не меняется.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `dashboard-layout`: новые требования «Resize moves a pair of neighbouring columns» и «Dropping a widget places it at the highlighted position» (этот PR).
- `session-and-connectivity`, `savings-calculator`, `weekly-budget`, `spending-analysis`: дельты добавит следующий PR.

## Impact

Код этого PR: `src/features/layout-editor/model/queries.ts`, `src/widgets/dashboard-grid/ui/dashboard-grid.tsx` и их тесты. Формат `layout_config.config` и схема базы не меняются, миграции нет. `ColumnResizer` по-прежнему сообщает смещение в процентах.

Риски: раскладку с колонкой у́же 15% ресайз не нормализует до первого перетаскивания этой пары. Проверка на Preview (ширина desktop): разделитель в обе крайние точки — ни одна колонка не у́же 15%, нет горизонтальной прокрутки; виджет, брошенный на второе место другой колонки, стоит вторым; в `layout_config.config` сумма ширин 100, порядок виджетов как на экране; затем прежняя раскладка восстанавливается.
