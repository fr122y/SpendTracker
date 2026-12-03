# Spending Analysis

## Purpose

Describe the current monthly spending analysis shown on the dashboard.

## Requirements

### Requirement: Analyze expenses for the selected month

The analysis MUST use the month and year from the selected dashboard date. It MUST include expense operations dated within that month and exclude other operation types.

#### Scenario: Show the selected month

- GIVEN the dashboard has a selected date
- WHEN the analysis is rendered
- THEN its heading shows that date's month and year
- AND its category totals use expenses from that month only

### Requirement: Filter analysis by expense scope

The analysis MUST provide `all`, `personal`, and `shared` scopes. `all` includes personal, project-linked, and shared-budget expenses. `personal` includes expenses without a `sharedBudgetId`, including project-linked expenses. `shared` includes expenses with a `sharedBudgetId`. The selected scope MUST determine the total and category statistics.

#### Scenario: Show all expense scopes

- GIVEN the selected month contains personal, project-linked, and shared-budget expenses
- WHEN the `all` scope is selected
- THEN all three kinds of expense contribute to the analysis

#### Scenario: Show personal scope

- GIVEN the selected month contains personal, project-linked, and shared-budget expenses
- WHEN the `personal` scope is selected
- THEN personal and project-linked expenses contribute to the analysis
- AND shared-budget expenses are excluded

#### Scenario: Show shared scope

- GIVEN the selected month contains personal, project-linked, and shared-budget expenses
- WHEN the `shared` scope is selected
- THEN shared-budget expenses contribute to the analysis
- AND personal and project-linked expenses are excluded

### Requirement: Group spending by category

The analysis MUST combine included expenses with the same category, show each category's share of the included total as a percentage, and order categories by amount from highest to lowest. Each category tile MUST be filled with its category's color: the stored color, or the stable palette color chosen by the category name when none is stored. When a tile has personal or project-linked spending, the personal category's color MUST be used; otherwise the shared-budget category's color. The tile MUST show the expense scopes it contains (`Личные`, `Общие`, `Проекты`) as a small text label instead of a scope color, and its text MUST stay readable on every palette color.

#### Scenario: Combine category amounts

- GIVEN the selected month and scope include multiple expenses in one category
- WHEN category statistics are calculated
- THEN their amounts contribute to one category total
- AND the category percentage is based on the total for the selected scope
- AND categories are ordered by descending amount

#### Scenario: Color a tile by its category

- GIVEN a category with a stored color has spending in the selected month
- WHEN the analysis is rendered
- THEN the category tile is filled with that color
- AND the tile label names the scopes of its expenses

#### Scenario: Color a tile without a stored color

- GIVEN a category without a stored color has spending in the selected month
- WHEN the analysis is rendered
- THEN the tile is filled with the palette color chosen by the category name

### Requirement: Show an empty state when there is no spending data

The analysis MUST show an empty state when no expense operations match the selected month and scope.

#### Scenario: No matching expenses

- GIVEN no expense operations match the selected month and scope
- WHEN the analysis is rendered
- THEN it shows `Нет данных за этот месяц`

### Requirement: Open read-only details from an analysis category

The analysis MUST let a user activate a category and open its expense details for the same selected month and scope. The details MUST appear as a centered dialog on desktop and a full-screen dialog on a phone. Closing the dialog MUST return to the analysis without changing its month or scope.

#### Scenario: Open details from a category

- **GIVEN** the analysis shows a category for the selected month and scope
- **WHEN** the user activates that category
- **THEN** the dialog shows the expenses that contributed to that category in the same month and scope
- **AND** the analysis month and scope remain unchanged

#### Scenario: Open category details with a keyboard

- **GIVEN** the user has keyboard focus on an analysis category
- **WHEN** the user activates the category with the keyboard
- **THEN** the same expense-details dialog opens

#### Scenario: Use the dialog on a phone

- **GIVEN** the analysis is open on a phone-sized viewport
- **WHEN** the user activates a category
- **THEN** the details dialog fills the viewport

#### Scenario: Close details and return to analysis

- **GIVEN** category details are open
- **WHEN** the user closes the dialog
- **THEN** the analysis is visible with its prior month and scope

### Requirement: Show matching expenses as editable daily groups

The details MUST contain only `expense` operations for the activated category, selected month, and inherited scope. The `personal` scope MUST continue to include project-linked expenses without a `sharedBudgetId`; transfers and project movements MUST be excluded. Expenses MUST be grouped by date with the newest date first, and preserve their stored descriptions and amounts. Activating a row MUST open the expense editor for that record; rows MUST NOT offer a delete action. While the editor is open, Escape and outside clicks MUST close only the editor.

#### Scenario: Keep the category, month, and scope filters

- **GIVEN** visible expenses from different categories, months, and scopes
- **WHEN** the user opens one category's details
- **THEN** only expenses matching that category, month, and scope appear

#### Scenario: Include project expenses in personal scope

- **GIVEN** the base analysis uses `personal` scope and the selected month contains personal, project-linked, and shared expenses in the category
- **WHEN** the user opens the category details
- **THEN** personal and project-linked expenses appear
- **AND** shared expenses do not appear

#### Scenario: Exclude project movements

- **GIVEN** the selected month contains project withdrawal or return operations
- **WHEN** category details are formed
- **THEN** those operations do not appear as expenses

#### Scenario: Group matching expenses by descending date

- **GIVEN** matching expenses exist on several dates
- **WHEN** the detail list is displayed
- **THEN** expenses are grouped under their date
- **AND** date groups are ordered from newest to oldest

#### Scenario: Keep detail rows read-only

- **GIVEN** expense rows appear in category details
- **WHEN** the user views a row
- **THEN** the row itself exposes no inline edit or delete action
- **AND** its original description and amount remain unchanged
- **WHEN** the user activates the row
- **THEN** the expense editor opens for that record above the details
- **AND** closing the editor returns to the same details

### Requirement: Group similar expense descriptions for filtering

The details MUST derive name groups from descriptions in the unfiltered base set for that category, month, and scope. Names that differ only by case or surrounding whitespace MUST normalize to the same name. The descriptions `столовка`, `столовая`, and `столорка` MUST appear in one automatic group. A group MUST show a count of its distinct normalized variants and an accessible way to inspect those variants. By default, the most frequent existing trimmed spelling is the display label; ties MUST resolve deterministically by normalized name and then source spelling. If normalization produces an empty name, the group MUST display `Без описания` while keeping the source description and filtering behavior unchanged. Grouping MUST NOT change stored descriptions or amounts.

#### Scenario: Group the agreed spelling variants

- **GIVEN** the base set contains expenses named `столовка`, `столовая`, and `столорка`
- **WHEN** name groups are formed
- **THEN** all three names belong to one group
- **AND** the group label is one of the existing descriptions
- **AND** the user can inspect the descriptions represented by the group

#### Scenario: Normalize case and surrounding whitespace

- **GIVEN** the base set contains descriptions differing only by letter case or surrounding whitespace
- **WHEN** name groups are formed
- **THEN** those descriptions belong to the same exact-normalized name

#### Scenario: Show an empty-name placeholder without changing source descriptions

- **GIVEN** the base set contains an expense whose description is empty or whitespace-only
- **WHEN** name groups are formed and displayed
- **THEN** the group is labeled `Без описания`
- **AND** the original description remains unchanged in the expense data
- **AND** selecting the group filters the source expense correctly

#### Scenario: Keep distinct words and number variants separate

- **GIVEN** descriptions contain different words such as `оплата такси` and `оплата связи`, `кофе большой` and `кофе дорогой`, or different numeric tokens such as `столовая 1` and `столовая 2`
- **WHEN** name groups are formed
- **THEN** the distinct words or numbers are not merged by fuzzy matching

#### Scenario: Build groups before applying name filters

- **GIVEN** a user has already selected one or more name groups
- **WHEN** the detail view computes the available groups
- **THEN** the groups still represent the full base set before name filtering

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

### Requirement: Keep long category names inside analysis tiles

An analysis tile MUST truncate a long category name on one line and keep the full name as the element title and in the details dialog title. Tiles MUST NOT overlap and the page MUST NOT scroll horizontally. The hover tooltip MUST appear only for a mouse and MUST NOT intercept taps, so the first tap on any tile opens its details dialog.

#### Scenario: First tap opens the dialog

- **GIVEN** the analysis shows several tiles on a touch screen
- **WHEN** the user taps a tile with a 90-character name
- **THEN** its details dialog opens
- **AND** no tooltip of another tile is shown

### Requirement: Label pocket purchases in category details

In the expense list of a category in «Анализ», a purchase paid from a pocket MUST be labelled «Покупка из кармана», not «Личный расход».

#### Scenario: Pocket purchase in details

- **GIVEN** a category holds a purchase from a pocket
- **WHEN** the user opens the category details
- **THEN** the purchase is labelled «Покупка из кармана»

### Requirement: Navigate the daily chart with a keyboard

The daily spending chart MUST be one Tab stop. While it has focus, the Left and Right arrow keys MUST move the active bar to the previous or next day of the month and MUST show that day's tooltip. Enter MUST select the active day the same way as clicking its bar. The chart MUST NOT add a Tab stop per day.

#### Scenario: Move across the bars

- **GIVEN** the chart shows a month with spending
- **WHEN** the user moves focus to the chart with Tab and presses the Right arrow
- **THEN** a bar becomes active and its day's tooltip is shown
- **AND** another Right arrow moves the tooltip to the next day

#### Scenario: Select a day with Enter

- **GIVEN** the bar of day 12 is active
- **WHEN** the user presses Enter
- **THEN** day 12 becomes the selected date, as after a click on its bar

#### Scenario: Leave the chart

- **GIVEN** the chart has focus
- **WHEN** the user presses Tab
- **THEN** focus leaves the chart without stopping on individual bars
