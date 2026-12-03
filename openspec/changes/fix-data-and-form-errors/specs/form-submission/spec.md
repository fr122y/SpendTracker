# Spec Delta

## ADDED Requirements

### Requirement: Forms drop a saved choice that no longer exists

A form that keeps a chosen project, shared budget or category in its draft MUST check that choice against the current list before it shows or sends it. A chosen project or category that is no longer in the list MUST be shown as not chosen, MUST NOT be sent, and the form MUST ask the user to choose again instead of doing nothing on submit. A form whose chosen scenario needs a shared budget MUST fall back to the personal expense scenario when the user has no shared budget left. A category chosen by hand MUST stop blocking category suggestions after the user switches the operation scenario, and a category hidden by the switch MUST NOT be sent.

#### Scenario: Project deleted while chosen in the journal form

- **GIVEN** the journal form draft has the project «Ремонт» chosen for a project expense
- **WHEN** «Ремонт» is deleted and the user returns to the form
- **THEN** the project select shows «Выберите проект» and the form cannot be sent until a project is chosen

#### Scenario: Shared budget archived while its scenario is chosen

- **GIVEN** the journal form draft has the shared expense scenario chosen
- **WHEN** the user has no shared budget left
- **THEN** the form shows the personal expense scenario and can be sent as a personal expense

#### Scenario: Category deleted while chosen in a form draft

- **GIVEN** a journal, project or pocket form draft has the category «Кафе» chosen
- **WHEN** «Кафе» is deleted and the user sends the form
- **THEN** the form shows the category select with no category chosen and asks to choose one
- **AND** no operation is saved

#### Scenario: Scenario switch after a manual category

- **GIVEN** the user chose a category by hand in the journal or project form
- **WHEN** the user switches the operation scenario and types a description
- **THEN** the form suggests a category for the new description
- **AND** the category chosen before the switch is not sent

### Requirement: Keep a rejected journal operation in its form

The journal form MAY clear its fields for the next entry as soon as an operation is sent, but it MUST keep the sent description and amount until the server confirms the save. When the server rejects the new operation, the form MUST show the sent description and amount again so that the user can correct and resend them. A saved operation MUST NOT come back into the form.

#### Scenario: Server rejects a new expense

- **GIVEN** the user enters «Обед» and 500 in the journal form
- **WHEN** the user sends it and the server rejects the expense
- **THEN** the form shows «Обед» and 500 again

#### Scenario: Expense saved

- **WHEN** the user sends «Обед» and 500 and the server saves the expense
- **THEN** the form stays empty

## MODIFIED Requirements

### Requirement: Submit a create form once per action

Формы создания кармана, переименования кармана, операции в журнале расходов, покупки и перевода кармана, расхода проекта, проекта, личной и общей категории MUST отправлять один запрос, когда отправка срабатывает несколько раз подряд до завершения первого запроса, в том числе до перерисовки формы. После завершения запроса, успешного или нет, форму MUST можно отправить снова.

#### Scenario: Triple click on create

- **WHEN** пользователь трижды быстро нажимает «Создать карман» с заполненным именем
- **THEN** отправляется один запрос, и создаётся один карман

#### Scenario: Repeated submit while a mapping is saved

- **GIVEN** форма журнала сохраняет ручной выбор категории после того, как сервер сохранил операцию
- **WHEN** пользователь несколько раз подряд отправляет форму
- **THEN** на сервере создаётся одна операция

#### Scenario: Submit again after a failure

- **GIVEN** запрос отправки завершился ошибкой
- **WHEN** пользователь отправляет форму снова
- **THEN** отправляется новый запрос
