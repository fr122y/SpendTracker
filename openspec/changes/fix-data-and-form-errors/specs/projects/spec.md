# Spec Delta

## ADDED Requirements

### Requirement: Server accepts only an own existing project for an operation

Creating or editing an operation with a project, including a project expense, MUST be accepted only when the project exists and belongs to the user. Otherwise the server MUST reject the request and MUST write nothing. An operation without a project is not affected. A project deleted while an operation is being added to it MUST NOT leave that operation stored without its project: either the operation is stored first and deleted with the project, or it is rejected.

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

#### Scenario: Project deleted while an expense is added to it

- **GIVEN** the user adds an expense to the project «Ремонт» in one tab
- **WHEN** the user deletes «Ремонт» in another tab at the same moment
- **THEN** no expense of «Ремонт» remains after both requests finish

### Requirement: Validate the project name

A project name MUST be trimmed, MUST NOT be empty and MUST NOT exceed 80 characters, counted as JavaScript string length after trimming. The create form MUST stop input at the limit and explain it. The server MUST reject an empty name, MUST reject a name over the limit with the message «Название проекта не длиннее 80 символов», and MUST store the trimmed name.

#### Scenario: Name with spaces around it

- **WHEN** the user creates the project « Ремонт »
- **THEN** the project is stored and shown as «Ремонт»

#### Scenario: Blank name

- **WHEN** a client creates a project with a name of spaces only
- **THEN** the server rejects it and no project is created

#### Scenario: 81-character name

- **WHEN** a client creates a project with an 81-character name
- **THEN** the server rejects it with «Название проекта не длиннее 80 символов» and no project is created
