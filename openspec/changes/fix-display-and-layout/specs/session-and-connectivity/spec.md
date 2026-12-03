# Spec Delta

## MODIFIED Requirements

### Requirement: Refresh stale data when the user returns to the tab

When the tab becomes visible again or the network returns, data older than 30 seconds MUST be read again from the server; data younger than 30 seconds MUST NOT be. While a save is running or waiting for the network, this refresh MUST NOT run, so an optimistic record MUST NOT disappear or flicker. When the refresh follows a change of the calendar day or a long pause, the notice «Данные обновлены» MUST be shown only if the current screen shows data read from the server; a screen without such data MUST NOT show the notice.

#### Scenario: Return after a change in another tab

- **GIVEN** the dashboard is open in tabs A and B
- **WHEN** the user adds an expense in A and returns to B more than 30 seconds after B loaded its data
- **THEN** B shows the new expense without a reload

#### Scenario: Quick tab switch

- **WHEN** the user returns to a tab whose data is younger than 30 seconds
- **THEN** no data is requested again

#### Scenario: Return while a save is pending

- **GIVEN** an added expense is still being saved
- **WHEN** the user returns to the tab
- **THEN** the expense stays on screen and is not overwritten by older data

#### Scenario: Notice only with data on screen

- **GIVEN** the dashboard is open and the user returns to the tab after a long pause
- **WHEN** the data is refreshed
- **THEN** «Данные обновлены» is shown

#### Scenario: No notice on a screen without data

- **GIVEN** the sign-in page is open and shows no data read from the server
- **WHEN** the user returns to the tab after a long pause or on the next calendar day
- **THEN** «Данные обновлены» is not shown
