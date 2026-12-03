# Spec Delta

## ADDED Requirements

### Requirement: Block limit editing while settings failed to load

When the settings request failed and no settings were loaded, the weekly budget MUST show «Не удалось загрузить …» instead of the default limit, the personal limit field MUST NOT be editable, and leaving or confirming it MUST NOT save a limit.

#### Scenario: Settings request fails

- **GIVEN** the settings request failed on the first load
- **WHEN** the weekly budget is shown
- **THEN** «Не удалось загрузить …» is shown as an alert and the default limit 10 000 ₽ is not shown as the user's limit
- **AND** the limit field cannot be edited

#### Scenario: Leaving the blocked limit field

- **GIVEN** the settings request failed on the first load
- **WHEN** the user focuses the limit field and leaves it
- **THEN** no weekly limit is saved

### Requirement: Show a shared-budget load error instead of the create form

When the list of shared budgets failed to load and no list was loaded, the shared budget section MUST show «Не удалось загрузить общие бюджеты» as an alert with the action «Повторить» instead of the budget choice and the create form. «Повторить» MUST request the list again.

#### Scenario: Shared budgets fail to load

- **GIVEN** the user is a member of a shared budget
- **WHEN** the dashboard opens and the shared budget request fails
- **THEN** «Не удалось загрузить общие бюджеты» and «Повторить» are shown
- **AND** the form to create a shared budget is not shown

#### Scenario: Retry after a failure

- **GIVEN** the shared budget section shows the load error
- **WHEN** the user activates «Повторить» and the request succeeds
- **THEN** the section shows the user's shared budgets
