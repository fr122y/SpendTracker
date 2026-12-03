# Tasks

## 1. Диалоги

- [x] 1.1 Unit: `useFocusTrap` — Tab на последнем элементе переводит на первый, Shift+Tab на первом — на последний, при закрытии фокус возвращается на запомненный элемент, если тот в документе, иначе на контейнер ловушки ниже; `paused` оставляет Tab браузеру.
- [x] 1.2 `src/shared/lib/hooks/use-focus-trap.ts`; диалог деталей «Анализа» переходит на хук с `paused: editingExpenseId !== null` и `returnFocusRef: triggerRef`.
- [x] 1.3 Редактор операции: Tab и Shift+Tab ходят по кругу, после закрытия фокус на кнопке строки; тесты в `ExpenseEditDialog.test.tsx`.
- [x] 1.4 `ConfirmDialog`: Tab по кругу, фокус возвращается на открывшую кнопку, во время подтверждения фокус в диалоге; тесты в `confirm-dialog.test.tsx`.

## 2. Поля и выбор цвета

- [x] 2.1 `Input` и `Select`: `aria-invalid` и `aria-describedby` на ошибку, `role="alert"` у ошибки `Select`; тесты.
- [x] 2.2 `ProgressBar`: имя из подписи или `aria-label`, `aria-valuenow` не выше максимума, `aria-valuetext` с долей в процентах при превышении; ожидание в `progress-bar.test.tsx` переписано, тесты добавлены.
- [x] 2.3 Выбор цвета категории: перемещаемый `tabIndex` и стрелки по кругу, Home и End; тесты в `category-color-picker.test.tsx`.

## 3. Календарь, шапка, недельный бюджет

- [x] 3.1 Календарь: `aria-pressed`, `aria-current="date"`, имя дня соседнего месяца с месяцем; группа фильтров `role="group"` и `aria-pressed`; имена дней текущего месяца прежние.
- [x] 3.2 Кнопка месяца в шапке: «Выбрать месяц, <дата>»; тесты `dashboard-header.test.tsx` по регулярному выражению.
- [x] 3.3 Полоса недельного бюджета: имя и `aria-valuetext`.

## 4. Фильтры и график

- [x] 4.1 «Анализ», журнал, график по дням: `role="group"` и `aria-pressed` у фильтров; тесты.
- [x] 4.2 График по дням: одна остановка Tab, стрелки с подсказкой, Enter выбирает день; запасной вариант не понадобился.

## 5. Спецификации

- [x] 5.1 Spec delta: `expense-editing`, `dashboard-layout`, `form-submission`, `payday-calendar`, `spending-analysis` (ADDED), `categories` «Category color» (MODIFIED).

## 6. Проверка

- [x] 6.1 Узкие `npx jest` по срезам, `npm run validate` и `npm run spec:check` проходят.
- [x] 6.2 Preview только с клавиатуры: редактор операции и подтверждение удаления держат Tab внутри, Esc возвращает фокус на кнопку; стрелки двигают выбор цвета; ошибка поля зачитывается как описание. Записей в базу нет.
