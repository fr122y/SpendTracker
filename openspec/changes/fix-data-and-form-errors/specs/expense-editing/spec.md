# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
