# Spec Delta

## ADDED Requirements

### Requirement: Keep keyboard focus inside the edit dialog

While the operation editor is open, Tab and Shift+Tab MUST move focus only between the editor's controls, wrapping from the last control to the first and from the first to the last. When the editor closes by saving, cancelling, or Escape, focus MUST return to the control that opened it if that control is still on the page. An editor opened from the analysis category details MUST own Tab and Escape while it is open; after it closes, focus MUST return into the details dialog and stay inside it.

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
