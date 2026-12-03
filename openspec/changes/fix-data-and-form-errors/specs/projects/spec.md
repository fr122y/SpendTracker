# Spec Delta

## ADDED Requirements

### Requirement: Server accepts only an own existing project for an operation

Creating or editing an operation with a project, including a project expense, MUST be accepted only when the project exists and belongs to the user. Otherwise the server MUST reject the request and MUST write nothing. An operation without a project is not affected.

#### Scenario: Another user's project

- **WHEN** a client creates an expense with the id of another user's project
- **THEN** the server rejects the request and no expense is created

#### Scenario: Project that does not exist

- **WHEN** a client creates an expense with a project id that does not exist
- **THEN** the server rejects the request and no expense is created

#### Scenario: Edit an expense to another user's project

- **GIVEN** the user has an expense
- **WHEN** a client changes its project to another user's project
- **THEN** the server rejects the request and the expense keeps its project

#### Scenario: Own project

- **WHEN** the user adds a project expense to their project «Ремонт»
- **THEN** the expense is saved with the project «Ремонт»
