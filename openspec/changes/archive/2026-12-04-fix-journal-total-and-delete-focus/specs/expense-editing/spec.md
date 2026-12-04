# Spec Delta

## ADDED Requirements

### Requirement: Show the day total of the visible expenses

The journal day total MUST be the sum of the operations of type expense among the rows the journal shows under its current budget filter («Все», «Личные», «Общие») and operation filter («Все», «Расходы», «Проекты», «Карманы», «Движение»). Project withdrawals, project returns, and pocket transfers MUST NOT count. When the filters show no expense rows, the total MUST be 0 ₽.

#### Scenario: Operation filter narrows the total

- **GIVEN** a day with a personal expense of 1 000 ₽ and a project expense of 500 ₽
- **WHEN** the user selects the «Проекты» operation filter
- **THEN** the day total is 500 ₽

#### Scenario: Movements only

- **GIVEN** a day with an expense of 1 000 ₽ and a pocket transfer of 300 ₽
- **WHEN** the user selects the «Движение» operation filter
- **THEN** the journal shows the transfer and the day total is 0 ₽

#### Scenario: Both filters apply

- **GIVEN** a day with a personal project expense of 500 ₽ and a shared expense of 200 ₽
- **WHEN** the user selects «Общие» and «Проекты»
- **THEN** the day total is 0 ₽
