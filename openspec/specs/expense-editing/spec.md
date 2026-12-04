# expense-editing Specification

## Purpose

Редактор операции в журнале и в деталях категории аналитики позволяет исправить сумму, описание, категорию и дату расхода целиком, а удаление называет запись и даёт её вернуть.

## Requirements

### Requirement: Edit an operation in full

The journal MUST let a user open an editor for an operation that changes its amount, description, category, and date, including a date in another day or month. Saving MUST send one update with only the changed fields and MUST use the existing server validation: the amount is parsed like other amount fields, rounded to kopecks, and bounded. The description MUST NOT be empty. Changing the category MUST store the category name and emoji and MUST NOT create or change keyword rules.

#### Scenario: Change every field at once

- **GIVEN** a personal expense «Обед», 500 ₽, category «Еда», dated 31.01.2026
- **WHEN** the user changes the description, the amount to `300+50,5`, the category to «Такси», and the date to 01.02.2026, and saves
- **THEN** one update stores «Такси домой», 350,5 ₽, «Такси» with its emoji, and 2026-02-01
- **AND** no keyword rule is created

#### Scenario: Save is unavailable without a valid change

- **GIVEN** the editor is open
- **WHEN** nothing has changed, or the amount is zero, negative, or not a number
- **THEN** the save action is disabled

### Requirement: Keep both periods current after a move

After an edit, every view derived from operations MUST reflect it without a page reload: the journal, daily and monthly totals, analysis, and the weekly budget of both the original and the new period. When the operation belongs to a pocket, pocket budgets MUST refresh too.

#### Scenario: Move an expense to the next month

- **GIVEN** an expense dated 31.01.2026
- **WHEN** the user moves it to 01.02.2026
- **THEN** January no longer counts it and February does
- **AND** the operation list is refetched from the server

### Requirement: Respect existing operation guards in the editor

The editor MUST NOT offer a change the server rejects. A shared-budget expense MUST keep its category, shown disabled with a hint. A pocket transfer MUST keep its category and MAY drop to an amount of 0 but not below. A project withdrawal or return MUST keep its amount and category; only its description and date change. An operation of an archived pocket MUST open read-only with the hint «Карман в архиве — восстановите, чтобы изменить», and the journal MUST NOT show its edit action.

#### Scenario: Shared expense category is locked

- **GIVEN** an expense of a shared budget
- **WHEN** the user opens the editor
- **THEN** the category field is disabled with the hint «Категорию общего расхода нельзя изменить здесь»
- **AND** saving another amount sends no category or emoji

#### Scenario: Archived pocket operation is read-only

- **GIVEN** a purchase from an archived pocket
- **WHEN** the editor opens for it
- **THEN** every field and the save action are disabled and the archive hint is shown

### Requirement: Name the record and allow undo on delete

A delete confirmation MUST name the record by description, amount, and date. In the journal, a confirmed delete MUST hide the record at once and show the toast «Расход удалён» with the action «Отменить» for about 5 seconds. The toast MUST be the only timer of the delete: the server delete MUST run when the toast disappears and MUST NOT run while the toast is on screen; while the pointer rests on the toast, the toast and «Отменить» MUST both stay available. «Отменить» MUST bring the record back whenever it is shown. Closing the toast with its close button MUST delete the record at once. A waiting delete MUST be committed immediately and its toast removed when the page is hidden, the journal unmounts, or the tab is closed. A waiting delete MUST always reach the server, including when the user reloads or closes the tab during the window: it MUST be sent by a request that survives page unload, and a delete not confirmed by the server MUST be sent again on the next app load and the record MUST stay hidden until then. A delete that the server refuses during such a send MUST bring the record back: with the same message as a refused delete in the journal while the page is still open, and with the general message that the change was not saved when the refusal is found on the next app load. Where undo is not offered, the confirmation MUST keep its warning that the delete cannot be undone.

#### Scenario: Undo a delete

- **GIVEN** the user confirmed deleting «Обед»
- **WHEN** the user activates «Отменить» while the toast is shown
- **THEN** the record reappears and no server delete happens

#### Scenario: Delete commits after the window

- **GIVEN** the user confirmed deleting «Обед»
- **WHEN** about 5 seconds pass without undo and the toast disappears
- **THEN** the record is deleted on the server

#### Scenario: Hover holds the undo

- **GIVEN** the user confirmed deleting «Обед»
- **WHEN** the user keeps the pointer on the toast for 10 seconds and then activates «Отменить»
- **THEN** the record reappears and no server delete happens

#### Scenario: Another tab loads while the undo is held

- **GIVEN** the user confirmed deleting «Обед» and keeps the pointer on the toast past 5 seconds
- **WHEN** the app loads in another tab of the same browser and then the user activates «Отменить»
- **THEN** the record reappears and no server delete happens

#### Scenario: Close button deletes at once

- **GIVEN** the user confirmed deleting «Обед»
- **WHEN** the user closes the toast with its close button
- **THEN** the record is deleted on the server at once

#### Scenario: Leave the page during the window

- **GIVEN** a delete is waiting while its toast is shown
- **WHEN** the page is hidden or the journal unmounts
- **THEN** the delete is committed immediately
- **AND** the toast is removed

#### Scenario: Reload during the window

- **GIVEN** the user confirmed deleting «Обед»
- **WHEN** the user reloads the page within 2 seconds
- **THEN** after the reload «Обед» is not in the journal and is deleted on the server

#### Scenario: Flush only the user's own expenses

- **WHEN** the flush request names an expense of another user, a temporary id, or an id that no longer exists
- **THEN** that id is skipped without an error and the request can be repeated safely

#### Scenario: Flush skips a guarded delete

- **GIVEN** a delete of a project withdrawal is waiting and deleting it would make the project cash negative
- **WHEN** the page is hidden and the server skips that id in the flush
- **THEN** the record reappears in the journal
- **AND** the user sees the same refusal message as for that delete in the journal

### Requirement: Limit the operation description length

An operation description MUST NOT exceed 200 characters, counted as JavaScript string length after trimming. Every description field MUST stop input at the limit and explain it. The server MUST reject a new or changed description over the limit with the message «Комментарий не длиннее 200 символов». A stored description over the limit MUST stay unchanged and MUST NOT block edits of other fields; once the user changes it, it MUST be shortened before saving.

#### Scenario: Reject a 201-character description

- **WHEN** a client sends a new operation with a 201-character description
- **THEN** the server rejects it with «Комментарий не длиннее 200 символов»
- **AND** nothing is stored

#### Scenario: Edit another field of a legacy long operation

- **GIVEN** a stored operation with a 500-character description
- **WHEN** the user changes only its date and saves
- **THEN** the date is saved and the description is unchanged

### Requirement: Keep long text inside a journal row

A journal row MUST keep its amount and its edit and delete actions visible at any viewport width from 375 px. A long description or category name MUST be truncated on one line with the full text available as the element title and in the editor. The daily total MUST NOT wrap. The page MUST NOT scroll horizontally.

#### Scenario: Long text on a phone

- **GIVEN** an operation with a 200-character description in a category named with 90 characters without spaces
- **WHEN** the journal is shown at 375 px
- **THEN** the amount and the delete action are inside the viewport
- **AND** the page has no horizontal scroll

### Requirement: Deferred deletes belong to the user who made them

A waiting delete stored in the browser MUST belong to the user who confirmed it. A page load by another user MUST NOT send it and MUST NOT erase it; it MUST be sent when its owner next loads the app in that browser. Another user's stored delete MUST be dropped 30 days after it fell due. A stored delete without an owner (old format) MUST be dropped without being sent.

#### Scenario: Another user loads the app

- **GIVEN** user A closed the tab while a delete was waiting and it was not confirmed by the server
- **WHEN** user B signs in on the same browser
- **THEN** the delete is not sent and stays stored
- **AND** when A signs in again the delete is sent and the record stays hidden until then

#### Scenario: Stored delete without an owner

- **GIVEN** a stored delete in the old format without an owner
- **WHEN** any user loads the app
- **THEN** the delete is not sent
- **AND** it is removed from storage

#### Scenario: Another user's delete past its maximum age

- **GIVEN** a stored delete of user A fell due more than 30 days ago
- **WHEN** user B loads the app on the same browser
- **THEN** the delete is removed from storage without being sent

### Requirement: Keep keyboard focus inside the edit dialog

While the operation editor is open, Tab and Shift+Tab MUST move focus only between the editor's controls, wrapping from the last control to the first and from the first to the last. When the editor closes by saving, cancelling, or Escape, focus MUST return to the control that opened it if that control is still on the page. An editor opened from the analysis category details MUST own Tab and Escape while it is open; after it closes, focus MUST return into the details dialog and stay inside it: on the row that opened the editor if that row is still shown, otherwise on the details dialog itself.

#### Scenario: Tab wraps inside the editor

- **GIVEN** the editor is open from a journal row
- **WHEN** the user presses Tab on the last control of the editor
- **THEN** focus moves to the first control of the editor
- **AND** Shift+Tab on the first control moves focus to the last control

#### Scenario: Closing returns focus to the row

- **GIVEN** the editor was opened from a journal row
- **WHEN** the user presses Escape
- **THEN** the editor closes and focus is on that journal row's button

#### Scenario: Editor on top of category details

- **GIVEN** the analysis category details are open and the user opened the editor from one of their rows
- **WHEN** the user presses Tab on the last control of the editor
- **THEN** focus moves to the first control of the editor, not into the details dialog
- **AND** after the editor closes, focus is on that row inside the details dialog

#### Scenario: Edited row leaves the category details

- **GIVEN** the user opened the editor from a row of the analysis category details
- **WHEN** the user saves a change that moves the operation out of that category
- **THEN** the editor closes and focus is on the details dialog, not on the page body

### Requirement: Validate operation fields on creation

The server MUST check a new operation with the same rules as a changed one. An operation type outside the known types (expense, project withdrawal, project return, pocket transfer) MUST be rejected. A shared budget category MUST be accepted only together with its shared budget; an operation with a shared budget category and no shared budget MUST be rejected. A rejected operation MUST NOT be stored. The length of the category name and the emoji copied into an operation MUST NOT be checked on creation, so that an operation in a stored category with a name over the category limit can still be added.

#### Scenario: Unknown operation type

- **WHEN** a client sends a new operation with the type `refund`
- **THEN** the server rejects it and nothing is stored

#### Scenario: Shared category without a shared budget

- **WHEN** a client sends a new operation with a shared budget category and no shared budget
- **THEN** the server rejects it and nothing is stored

#### Scenario: Expense in a legacy long category

- **GIVEN** the user has a stored category with a 90-character name
- **WHEN** the user adds an expense in that category
- **THEN** the expense is stored with that category

### Requirement: Show the day total of the visible expenses

The journal day total MUST be the sum of the operations of type expense among the rows the journal shows under its current budget filter («Все», «Личные», «Общие») and operation filter («Все», «Расходы», «Проекты», «Карманы», «Движение»). Project withdrawals, project returns, and pocket transfers MUST NOT count. When the filters show no expense rows, the total MUST be 0 ₽.

#### Scenario: Operation filter narrows the total

- **GIVEN** a day with a personal expense of 1 000 ₽ and a project expense of 500 ₽
- **WHEN** the user selects the «Проекты» operation filter
- **THEN** the day total is 500 ₽

#### Scenario: Movements only

- **GIVEN** a day with an expense of 1 000 ₽ and a pocket transfer of 300 ₽
- **WHEN** the user selects the «Движение» operation filter
- **THEN** the journal shows the transfer and the day total is 0 ₽

#### Scenario: Both filters apply

- **GIVEN** a day with a personal project expense of 500 ₽ and a shared expense of 200 ₽
- **WHEN** the user selects «Общие» and «Проекты»
- **THEN** the day total is 0 ₽

### Requirement: Keep a stable order of operations within a day

The journal MUST list operations by date, newest date first, and within one day by the time the server stored them, newest first; operations stored at the same time MUST follow a fixed order by their id. An operation the server has not stored yet MUST be shown at the top of its day. The server MUST return operations in the same order, so a refetch, a reload, or an edit of another operation MUST NOT reorder the operations of a day.

#### Scenario: New operation stays on top of its day

- **GIVEN** the selected day has the operations «Завтрак» stored at 09:00 and «Обед» stored at 13:00
- **WHEN** the user adds «Ужин» for the same day
- **THEN** the journal shows «Ужин», «Обед», «Завтрак» while the request is in flight
- **AND** the order stays the same after the server responds and the list is refetched

#### Scenario: Editing does not move an operation within its day

- **GIVEN** the day shows «Обед» above «Завтрак»
- **WHEN** the user changes the amount of «Завтрак» and the list is refetched
- **THEN** the journal still shows «Обед» above «Завтрак»
