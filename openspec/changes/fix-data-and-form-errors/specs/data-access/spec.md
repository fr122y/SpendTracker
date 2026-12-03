# Spec Delta

## ADDED Requirements

### Requirement: Show a load error instead of empty data

When the first load of operations, projects, settings, savings categories or expense categories fails and no data has been shown yet, every widget that reads them (the journal, the analysis, the daily chart, projects, the calendar, the weekly budget, the savings editor and the category manager) MUST show a message «Не удалось загрузить …» naming what failed, announced as an alert, instead of an empty list, zero totals or default settings. While settings failed to load, a control that saves settings MUST NOT be editable and MUST save nothing. While savings categories failed to load, the savings editor MUST NOT offer to add a category and MUST save nothing, because saving replaces all of the user's savings categories with the list it sends. While categories failed to load, the category manager MUST NOT show the add form. A failed background refresh after data was shown MUST keep the shown data.

#### Scenario: Operations fail to load

- **GIVEN** the user has operations
- **WHEN** the dashboard opens and the operation request fails
- **THEN** the journal, the analysis, the daily chart and the calendar show «Не удалось загрузить …» as an alert
- **AND** none of them shows an empty list or a zero total

#### Scenario: Settings fail to load

- **WHEN** the dashboard opens and the settings request fails
- **THEN** no widget shows the default weekly limit or default paydays as the user's settings
- **AND** no settings value is saved by leaving a field

#### Scenario: Background refresh fails

- **GIVEN** the journal shows the user's operations
- **WHEN** a background refresh of operations fails
- **THEN** the journal keeps showing the same operations

#### Scenario: Savings categories fail to load

- **GIVEN** the user has savings categories
- **WHEN** the savings editor opens and the savings request fails
- **THEN** «Не удалось загрузить накопления.» is shown as an alert instead of the list
- **AND** «Добавить категорию» is not shown, and no savings categories are saved

#### Scenario: Categories fail to load in the category manager

- **GIVEN** the user has categories
- **WHEN** the category manager opens and the category request fails
- **THEN** «Не удалось загрузить категории.» is shown as an alert instead of the list
- **AND** the form to add a category is not shown
