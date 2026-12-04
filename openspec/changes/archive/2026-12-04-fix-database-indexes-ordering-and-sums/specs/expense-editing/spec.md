# Spec Delta

## ADDED Requirements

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
