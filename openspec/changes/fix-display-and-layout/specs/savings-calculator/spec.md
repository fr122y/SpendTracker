# Spec Delta

## MODIFIED Requirements

### Requirement: Calculate with on-screen buttons and a caret

The calculator MUST accept input from its on-screen buttons: digits, a decimal separator, `+ − × ÷`, parentheses, backspace, clear, `=`, and «←» «→» caret buttons placed in the backspace row. The expression line MUST show a visible caret that the user can place by tapping a position in the expression or move with the arrow buttons. Input MUST be inserted at the caret, and backspace MUST delete the element before the caret. After `=` the result MUST replace the expression: a digit, decimal separator, `(`, or value then MUST start a new expression, an operator MUST continue from the result, and backspace, arrows, or a tap on the expression MUST edit the result as an ordinary number. The calculator MUST show the result rounded to kopecks; an incomplete or invalid expression, including division by zero, MUST NOT show a numeric result. A `−` at the start of the expression or right after `(` MUST negate what follows it: a number, a parenthesised group, or a value. A result whose amount in kopecks is above 2^50 (about 11 trillion rubles, the limit up to which rounding to kopecks stays exact) MUST NOT show a numeric result, and `=` MUST NOT put such a result into the expression.

#### Scenario: Evaluate an expression

- **WHEN** the user enters `1000 + 250,5 × 2` and taps `=`
- **THEN** the result is 1501

#### Scenario: Start a new expression after the result

- **GIVEN** the user tapped `=` and the expression shows the result `36`
- **WHEN** the user types `(2+3)÷4`
- **THEN** the expression becomes `(2+3)÷4` and the result is 1,25

#### Scenario: Continue from the result with an operator

- **GIVEN** the expression shows the result `36` after `=`
- **WHEN** the user types `+5`
- **THEN** the expression becomes `36+5` and the result is 41

#### Scenario: Edit the result

- **GIVEN** the expression shows the result `36` after `=`
- **WHEN** the user taps backspace, an arrow, or a position in the expression
- **THEN** the result is edited as an ordinary number (backspace gives `3`), and later input continues it

#### Scenario: Edit in the middle of the expression

- **GIVEN** the expression `12+3`
- **WHEN** the user moves the caret left twice and taps `5`
- **THEN** the expression becomes `125+3`

#### Scenario: Divide by zero

- **WHEN** the user enters `5 ÷ 0`
- **THEN** no numeric result is shown

#### Scenario: Minus before a parenthesis

- **WHEN** the user enters `−(2+3)`
- **THEN** the result is −5

#### Scenario: Minus before a value

- **GIVEN** category «Подушка» is 16 000 ₽
- **WHEN** the user taps `−` and then the chip «Подушка · 16 000 ₽»
- **THEN** the result is −16 000

#### Scenario: Result beyond the supported range

- **WHEN** the user enters `9999999999999×9999999`
- **THEN** no numeric result is shown
- **AND** tapping `=` does not put a number in exponent form into the expression

### Requirement: Name a division by zero

When a complete expression divides by zero, including zero divided by zero, the calculator MUST show «деление на 0» instead of a result.

#### Scenario: One divided by zero

- **WHEN** the user enters `1÷0`
- **THEN** the result line shows «деление на 0»

#### Scenario: Zero divided by zero

- **WHEN** the user enters `0÷0`
- **THEN** the result line shows «деление на 0»
