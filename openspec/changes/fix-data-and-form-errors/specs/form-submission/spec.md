# Spec Delta

## ADDED Requirements

### Requirement: Forms drop a saved choice that no longer exists

A form that keeps a chosen project, shared budget or category in its draft MUST check that choice against the current list before it shows or sends it. A chosen project or category that is no longer in the list MUST be shown as not chosen, MUST NOT be sent, and the form MUST ask the user to choose again instead of doing nothing on submit. A form whose chosen scenario needs a shared budget MUST fall back to the personal expense scenario when the user has no shared budget left. A category chosen by hand MUST stop blocking category suggestions after the user switches the operation scenario, and a category hidden by the switch MUST NOT be sent.

#### Scenario: Project deleted while chosen in the journal form

- **GIVEN** the journal form draft has the project «Ремонт» chosen for a project expense
- **WHEN** «Ремонт» is deleted and the user returns to the form
- **THEN** the project select shows «Выберите проект» and the form cannot be sent until a project is chosen

#### Scenario: Shared budget archived while its scenario is chosen

- **GIVEN** the journal form draft has the shared expense scenario chosen
- **WHEN** the user has no shared budget left
- **THEN** the form shows the personal expense scenario and can be sent as a personal expense

#### Scenario: Category deleted while chosen in a form draft

- **GIVEN** a journal, project or pocket form draft has the category «Кафе» chosen
- **WHEN** «Кафе» is deleted and the user sends the form
- **THEN** the form shows the category select with no category chosen and asks to choose one
- **AND** no operation is saved

#### Scenario: Scenario switch after a manual category

- **GIVEN** the user chose a category by hand in the journal or project form
- **WHEN** the user switches the operation scenario and types a description
- **THEN** the form suggests a category for the new description
- **AND** the category chosen before the switch is not sent
