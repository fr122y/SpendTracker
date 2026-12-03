# Spec Delta

## MODIFIED Requirements

### Requirement: Filter details by selectable name groups

The details MUST show selectable name-group chips, initially show eight groups, and let the user expand or collapse the list. Selected groups MUST remain visible while the list is collapsed. Selecting multiple groups MUST filter by OR and update immediately; with no groups selected, all base expenses MUST be shown. The details MUST show the filtered expense count and sum relative to the base category count and sum. A base set with no expenses MUST show its own empty state. A selected group that is no longer among the name groups of the base expenses, for example after its only expense was edited or deleted, MUST be ignored by the filter; when no selected group remains, all base expenses MUST be shown. Because every remaining selected group has at least one base expense, a name filter MUST NOT produce an empty filtered list.

#### Scenario: Expand and collapse name groups

- **GIVEN** more than eight name groups are available
- **WHEN** the user expands or collapses the chip list
- **THEN** the list shows all groups or the initial eight groups
- **AND** any selected groups remain visible while collapsed

#### Scenario: Filter by multiple groups with OR

- **GIVEN** the user selects two or more name groups
- **WHEN** the detail view updates
- **THEN** it shows expenses whose descriptions belong to any selected group
- **AND** the filtered count and sum update immediately

#### Scenario: Show all base expenses with no selected groups

- **GIVEN** no name groups are selected
- **WHEN** the detail view updates
- **THEN** all expenses in the base category, month, and scope are shown
- **AND** filtered count and sum equal the base category count and sum

#### Scenario: Reset name selection when the base changes

- **GIVEN** one or more name groups are selected
- **WHEN** the dialog closes or its category, month, or scope changes
- **THEN** the name selection is cleared
- **AND** the analysis month and scope themselves remain unchanged by closing

#### Scenario: Distinguish empty states

- **GIVEN** the base category has no matching expenses for the month and scope
- **WHEN** the detail view renders
- **THEN** it shows the base empty state
- **AND** no name-filter empty state is shown

#### Scenario: Selected group disappears

- **GIVEN** the only selected name group is «кофе» and it has one expense
- **WHEN** the user edits that expense's description to «такси» in the details
- **THEN** the details show all base expenses instead of an empty filtered list
- **AND** the filtered count and sum equal the base category count and sum
