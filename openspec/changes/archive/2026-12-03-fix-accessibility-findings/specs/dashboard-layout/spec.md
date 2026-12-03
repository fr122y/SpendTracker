# Spec Delta

## ADDED Requirements

### Requirement: Confirm dialogs keep focus and return it to the opener

A confirmation dialog MUST move focus to its cancel button («Отмена» by default) when it opens. While it is open, Tab and Shift+Tab MUST move focus only between its controls, wrapping at both ends. While the confirmed action runs and the buttons are disabled, focus MUST stay inside the dialog. When the dialog closes, focus MUST return to the control that opened it if that control is still on the page.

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
