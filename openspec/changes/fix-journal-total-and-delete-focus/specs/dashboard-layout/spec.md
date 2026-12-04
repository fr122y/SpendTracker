# Spec Delta

## MODIFIED Requirements

### Requirement: Confirm dialogs keep focus and return it to the opener

A confirmation dialog MUST move focus to its cancel button («Отмена» by default) when it opens. While it is open, Tab and Shift+Tab MUST move focus only between its controls, wrapping at both ends. While the confirmed action runs and the buttons are disabled, focus MUST stay inside the dialog. When the dialog closes, focus MUST return to the control that opened it if that control is still on the page. When a confirmed delete removes the operation row that opened the dialog, in the journal, in a project's operations, or in a pocket's history, focus MUST move to the next row of the same list, otherwise to the previous row, otherwise to the list itself, and MUST NOT fall to the page body; this holds whether the row leaves at once or when the delete completes.

#### Scenario: Tab wraps inside a confirmation

- **GIVEN** a delete confirmation is open
- **WHEN** the user presses Tab on its last button
- **THEN** focus moves to its first button

#### Scenario: Cancel returns focus to the opener

- **GIVEN** the user opened a delete confirmation with a keyboard
- **WHEN** the user presses Escape
- **THEN** the confirmation closes and focus is on the button that opened it

#### Scenario: Focus during confirmation

- **GIVEN** a confirmation is open
- **WHEN** the user confirms and the action is still running
- **THEN** focus stays inside the confirmation and is not moved to the page

#### Scenario: Deleted row hands focus to its neighbour

- **GIVEN** a journal day shows three operations and the user opened the delete confirmation of the second one with a keyboard
- **WHEN** the user confirms the delete
- **THEN** the second row leaves the list and focus is on the row that followed it, not on the page body
- **AND** «Отменить» in the notification still brings the operation back

#### Scenario: Last row of a list

- **GIVEN** a project's operations list shows one operation
- **WHEN** the user deletes it from its confirmation
- **THEN** focus is on the operations list, not on the page body
