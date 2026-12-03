# Spec Delta

## ADDED Requirements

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
