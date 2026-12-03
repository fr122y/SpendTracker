# Spec Delta

## ADDED Requirements

### Requirement: Show a load error instead of empty data

When the first load of operations, projects or settings fails and no data has been shown yet, every widget that reads them (the journal, the analysis, the daily chart, projects, the calendar and the weekly budget) MUST show a message «Не удалось загрузить …» naming what failed, announced as an alert, instead of an empty list, zero totals or default settings. While settings failed to load, a control that saves settings MUST NOT be editable and MUST save nothing. A failed background refresh after data was shown MUST keep the shown data.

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
