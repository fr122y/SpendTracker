# Spec Delta

## ADDED Requirements

### Requirement: Resize moves a pair of neighbouring columns

In edit mode on desktop, dragging the divider between two neighbouring columns MUST change only those two columns: the left column MUST gain exactly the width the right column loses, so the sum of all column widths stays unchanged. A resize MUST NOT shrink a column below 15% of the width; a drag past that point MUST stop at 15%. A saved layout with a column under 15% MUST be loaded as saved and MUST NOT be rewritten on load.

#### Scenario: Drag a divider

- **GIVEN** the default layout with column widths 33, 33 and 34
- **WHEN** the user drags the divider between the first and second columns 10% to the right
- **THEN** the widths are 43, 23 and 34
- **AND** the sum of the widths is still 100

#### Scenario: Drag a divider to the extreme

- **GIVEN** the default layout with column widths 33, 33 and 34
- **WHEN** the user drags the divider between the first and second columns far to the right
- **THEN** the widths are 51, 15 and 34
- **AND** the page has no horizontal scroll

### Requirement: Dropping a widget places it at the highlighted position

In edit mode on desktop, a widget dropped on a highlighted widget MUST take that widget's position, in another column as well as in its own; the widgets after that position move aside. A widget dropped on the zone at the end of a column MUST become the last widget of that column. The saved layout MUST keep the order shown on screen.

#### Scenario: Drop into another column

- **GIVEN** the default layout in edit mode
- **WHEN** the user drags «Недельный бюджет» onto «Журнал расходов», the second widget of the first column
- **THEN** the first column shows «Календарь», «Недельный бюджет», «Журнал расходов», «Категории»
- **AND** the order stays the same after a reload

#### Scenario: Drop at the end of another column

- **GIVEN** the default layout in edit mode
- **WHEN** the user drags «Календарь» onto the zone at the end of the second column
- **THEN** «Календарь» is the last widget of the second column
