# Spec Delta

## ADDED Requirements

### Requirement: Associate field errors with their field

A text field or a select that shows an error MUST mark itself invalid (`aria-invalid="true"`) and MUST reference the error text as its description (`aria-describedby`), keeping any description it already had. The error text MUST be announced when it appears. A field without an error MUST NOT be marked invalid and MUST NOT reference an error.

#### Scenario: Invalid text field

- **GIVEN** a form field shows the error «Введите название»
- **WHEN** the user moves focus back to that field
- **THEN** the field is reported as invalid with the description «Введите название»

#### Scenario: Invalid select

- **GIVEN** a select shows an error
- **THEN** the select is marked invalid, its description is the error text, and the error is announced when it appears

#### Scenario: Error is fixed

- **GIVEN** a field showed an error
- **WHEN** the user corrects the value and the error disappears
- **THEN** the field is no longer marked invalid and has no error description
