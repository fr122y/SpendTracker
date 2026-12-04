# Spec Delta

## MODIFIED Requirements

### Requirement: Show real weekly spending against the effective limit

The weekly budget summary MUST show the real amount spent in the week, not capped at the limit, against the effective limit: the base weekly limit plus same-week project withdrawals and pocket transfers. When top-ups exist, the summary MUST show the base limit and the top-up amount that form the effective limit. Within budget, the summary MUST show «Осталось» as the effective limit minus spent. Over budget, the summary MUST show one line «Сверх бюджета» with spent minus the effective limit and MUST NOT show a negative «Осталось». Spent, top-ups, «Осталось» and «Сверх бюджета» MUST be exact to the kopeck, so a limit spent exactly MUST NOT show an overrun of 0 ₽. Project and pocket top-up metrics MUST be shown only when that top-up is greater than zero, together with the part of it used to cover overspending. The base weekly limit of a week MUST be the limit in effect for that week; a week before the user's first limit change MUST use the limit the user had before that change, including the default limit of a new account. The spent percentage MUST be spent divided by the effective limit, rounded to a whole percent, and MUST NOT be capped at 100; the progress bar itself MAY stay full. When the effective limit is zero, for example a shared budget week before its first limit, the summary MUST NOT show a spent percentage.

#### Scenario: Overspending without top-ups

- **GIVEN** the weekly limit is 4 000 ₽ and 4 760,5 ₽ is spent in the week
- **WHEN** the weekly budget is shown
- **THEN** the summary shows «4 760,5 ₽ / 4 000 ₽»
- **AND** one line «Сверх бюджета: 760,5 ₽» is shown and «Осталось» is not

#### Scenario: Remaining explained by top-ups

- **GIVEN** the weekly limit is 8 000 ₽, top-ups in the week total 1 500 ₽ and 6 134,5 ₽ is spent
- **WHEN** the weekly budget is shown
- **THEN** the summary shows «6 134,5 ₽ / 9 500 ₽» and «Лимит 8 000 ₽ + пополнения 1 500 ₽»
- **AND** «Осталось: 3 365,5 ₽» is shown

#### Scenario: No top-ups

- **GIVEN** the week has no project withdrawals and no pocket transfers
- **WHEN** the weekly budget is shown
- **THEN** no project or pocket top-up metric is shown

#### Scenario: New user's earlier weeks keep the default limit

- **GIVEN** a new account has the default limit 10 000 ₽ and the user sets 8 000 ₽ from the current week
- **WHEN** the user opens the previous week
- **THEN** the summary uses the limit 10 000 ₽ for that week

#### Scenario: Percent above 100

- **GIVEN** the weekly limit is 4 000 ₽, the week has no top-ups and 4 760,5 ₽ is spent
- **WHEN** the weekly budget is shown
- **THEN** the spent percentage shows «119%», not «100%»

#### Scenario: No percentage without a limit

- **GIVEN** a shared budget week before the budget's first limit, so the effective limit is 0 ₽, and 3 000 ₽ is spent
- **WHEN** the weekly budget is shown
- **THEN** no spent percentage is shown

#### Scenario: Limit spent exactly with kopecks

- **GIVEN** the weekly limit is 0,30 ₽, the week has no top-ups, and two expenses of 0,10 ₽ and 0,20 ₽ are spent
- **WHEN** the weekly budget is shown
- **THEN** the summary shows «Осталось: 0 ₽» and no «Сверх бюджета» line
