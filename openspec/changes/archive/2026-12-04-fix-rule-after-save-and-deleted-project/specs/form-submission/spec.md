# Spec Delta

## MODIFIED Requirements

### Requirement: Forms drop a saved choice that no longer exists

A form that keeps a chosen project, shared budget or category in its draft MUST check that choice against the current list before it shows or sends it. A chosen project or category that is no longer in the list MUST be shown as not chosen, MUST NOT be sent, and the form MUST ask the user to choose again instead of doing nothing on submit. A form whose chosen scenario needs a shared budget MUST fall back to the personal expense scenario when the user has no shared budget left. A category chosen by hand MUST stop blocking category suggestions after the user switches the operation scenario, and a category hidden by the switch MUST NOT be sent. When the server rejects a new operation because its project no longer exists — a project deleted in another tab or on another device that the form still lists — the app MUST tell the user «Проект удалён. Выберите другой проект.» instead of the generic save error, and MUST reload the project list so that the deleted project disappears from every project choice.

#### Scenario: Project deleted while chosen in the journal form

- **GIVEN** the journal form draft has the project «Ремонт» chosen for a project expense
- **WHEN** «Ремонт» is deleted and the user returns to the form
- **THEN** the project select shows «Выберите проект» and the form cannot be sent until a project is chosen

#### Scenario: Project deleted in another tab before the journal form is sent

- **GIVEN** the journal form in a stale tab still lists the project «Ремонт», which was deleted in another tab
- **WHEN** the user sends an expense with «Ремонт»
- **THEN** the user sees «Проект удалён. Выберите другой проект.»
- **AND** «Ремонт» is no longer offered in the project select, and the form does not send it again
- **AND** no operation is saved

#### Scenario: Project deleted in another tab before a project operation is sent

- **GIVEN** a stale tab still shows the project «Ремонт», which was deleted in another tab
- **WHEN** the user adds a project expense, a withdrawal or a return in the form of «Ремонт»
- **THEN** the user sees «Проект удалён. Выберите другой проект.»
- **AND** «Ремонт» disappears from the project list
- **AND** no operation is saved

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
