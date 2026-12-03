# Spec Delta

## ADDED Requirements

### Requirement: Expose day state to assistive technology

A calendar day button MUST report the selected day as pressed (`aria-pressed="true"`) and every other day as not pressed. Today's day button MUST be marked as the current date (`aria-current="date"`). A day of the neighbouring month shown in the grid MUST be named by its number and month in the genitive case («30 ноября»). Day names of the shown month MUST stay as the payday requirement defines them: the day number, plus the payday marker on a payday («30, Зарплата и аванс»).

#### Scenario: Selected day

- **WHEN** the user selects December 15
- **THEN** the day 15 button is pressed and no other day button is pressed

#### Scenario: Today

- **GIVEN** today is December 3
- **WHEN** the calendar shows December
- **THEN** the day 3 button is marked as the current date

#### Scenario: Day of the neighbouring month

- **WHEN** the calendar shows December and its first row starts with November 30
- **THEN** that button is named «30 ноября»
- **AND** the button for December 30 keeps its name from the shown month
