# Proposal

## Why

Многоосевое ревью 2026-12-01 нашло места, где интерфейс не работает с клавиатуры или не сообщает состояние вспомогательным технологиям (T-075): Tab уходит из модального диалога и фокус не возвращается на кнопку, которая его открыла; ошибка поля не связана с полем; выбранные фильтры, дни календаря, полосы прогресса и график не называют своё состояние; выбор цвета категории не управляется стрелками. Решения владельца: чинить сейчас отдельной задачей, а не переносить в T-055; кнопки дней календаря сохраняют имена из спецификации `payday-calendar`, добавляется только состояние; график по дням — одна остановка Tab, стрелки ходят по столбцам, Enter выбирает день.

Находки (11):

- Диалоги: `edit-dialog-no-focus-trap`, `confirm-dialog-no-focus-trap-restore`.
- Поля: `input-error-not-associated`, `select-error-silent`.
- Состояние и имена: `calendar-day-buttons-a11y`, `date-button-label-hides-date`, `filter-groups-no-role-pressed`, `budget-progressbar-no-name`, `progressbar-no-name-value-over-max`, `color-picker-radio-keyboard`, `chart-bars-not-keyboard`.

## What Changes

- Общий хук `useFocusTrap` в `src/shared/lib/hooks/`: Tab и Shift+Tab ходят по кругу внутри контейнера, при закрытии фокус возвращается на элемент, который был в фокусе до открытия, если он ещё в документе. Его используют редактор операции, `ConfirmDialog` и диалог деталей категории «Анализа» (встроенная там ловушка заменяется хуком, редактор поверх диалога по-прежнему владеет Tab и Escape). Пока подтверждение выполняется, фокус остаётся в диалоге, а не падает на `body`.
- `Input` и `Select`: при ошибке поле получает `aria-invalid="true"` и `aria-describedby` на текст ошибки, свой `aria-describedby` вызывающего кода сохраняется. Ошибка `Select` получает `role="alert"`, как у `Input`.
- Календарь: выбранный день — `aria-pressed="true"`, сегодняшний — `aria-current="date"`, день соседнего месяца назван числом и месяцем («30 ноября»). Имена дней текущего месяца прежние («30, Зарплата и аванс»).
- Кнопка месяца в шапке называет показанную дату: «Выбрать месяц, <дата>».
- Группы фильтров (календарь, «Анализ», журнал, график по дням) — `role="group"`, выбранная кнопка — `aria-pressed="true"`.
- Полосы прогресса: полоса недельного бюджета получает имя, `ProgressBar` принимает имя из подписи или `aria-label`; `aria-valuenow` не превышает `aria-valuemax`, превышение передаётся в `aria-valuetext` (у недельного бюджета суммой, у `ProgressBar` по умолчанию долей в процентах). Полоса бюджета проекта (`project-card.tsx`) в это изменение не входит.
- Выбор цвета категории: одна остановка Tab на выбранном цвете, стрелки переводят выбор на соседний цвет по кругу.
- График по дням: одна остановка Tab, стрелки переводят подсказку по столбцам, Enter выбирает день, как щелчок по столбцу.

Без новой зависимости. Месячный выбор и калькулятор остаются в T-055.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `expense-editing`: ADDED «Keep keyboard focus inside the edit dialog».
- `dashboard-layout`: ADDED «Confirm dialogs keep focus and return it to the opener».
- `form-submission`: ADDED «Associate field errors with their field».
- `categories`: MODIFIED «Category color» — сценарий выбора стрелками.
- `payday-calendar`: ADDED «Expose day state to assistive technology».
- `spending-analysis`: ADDED «Navigate the daily chart with a keyboard».

`date-button-label-hides-date`, `filter-groups-no-role-pressed`, `budget-progressbar-no-name` и `progressbar-no-name-value-over-max` меняют только доступные имена и атрибуты состояния без нового наблюдаемого правила продукта; spec delta для них нет, их закрепляют unit-тесты.

## Impact

- Новый `src/shared/lib/hooks/use-focus-trap.ts`; `src/shared/ui/confirm-dialog.tsx`, `input.tsx`, `select.tsx`, `progress-bar.tsx`; `src/features/edit-expense`, `src/features/manage-categories/ui/category-color-picker.tsx`; виджеты `analysis`, `calendar`, `dashboard-header`, `weekly-budget`, `expense-log`, `dynamics-chart`; их тесты.
- Схема базы, Server Actions и зависимости не меняются, миграции нет.
- Ловушка фокуса в `ConfirmDialog` действует на все подтверждения приложения. Новые имена кнопки месяца и дней соседнего месяца могут задеть e2e-локаторы: Playwright сравнивает имя по подстроке, тесты Jest с точным именем переписываются на регулярное выражение без потери проверок.
