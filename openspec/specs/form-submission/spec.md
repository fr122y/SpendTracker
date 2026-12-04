# Form Submission Specification

## Purpose

Гарантирует, что повторные нажатия и отправки форм создания до завершения первого запроса порождают одну запись, а повтор операции с тем же client id не создаёт дубликат.

## Requirements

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

### Requirement: Create an operation at most once per client id

Создание операции MUST принимать необязательный идентификатор, созданный клиентом. Повторный запрос с тем же идентификатором от того же пользователя MUST NOT создавать вторую операцию и MUST завершаться успешно. Идентификатор операции другого пользователя MUST отклоняться без записи. Повтор после сбоя в форме операции кармана MUST использовать тот же идентификатор, пока пользователь не изменил поля.

#### Scenario: Retry an operation that was already stored

- **GIVEN** операция с идентификатором клиента сохранена, но ответ до клиента не дошёл
- **WHEN** клиент повторяет запрос с тем же идентификатором
- **THEN** сервер отвечает успехом, и операция хранится один раз

#### Scenario: Reject another user's id

- **GIVEN** операция с этим идентификатором принадлежит другому пользователю
- **WHEN** клиент создаёт операцию с этим идентификатором
- **THEN** операция не создаётся

### Requirement: Run operations on a record after it is saved

An operation on a record whose create request has not finished yet (delete, edit, archive, selection, a child operation, or a new record that refers to it) MUST be shown at once and MUST reach the server only after the create request returns, with the stored id. The user MUST NOT need to wait or retry. No request MUST carry a temporary `temp-` id; a server action that still receives one MUST NOT answer with a server error. If the create request fails, the record MUST be rolled back with one error toast, and the waiting operations MUST be dropped without a second toast.

#### Scenario: Delete an expense right after adding it

- **GIVEN** the user added «Обед» and the create request is still running
- **WHEN** the user deletes «Обед» and the undo window passes
- **THEN** the delete reaches the server after the create
- **AND** after a reload «Обед» is not in the journal

#### Scenario: Rename a category before it is saved

- **GIVEN** a new category is shown but its create request is still running
- **WHEN** the user renames it
- **THEN** the rename is sent with the stored id after the create returns

#### Scenario: The create fails

- **GIVEN** an operation waits for a record that is still being created
- **WHEN** the create request fails
- **THEN** the record disappears with one error toast and the waiting operation is not sent

#### Scenario: A temporary id reaches the server

- **WHEN** a server action receives an id starting with `temp-`
- **THEN** it answers without a server error and changes nothing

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

### Requirement: Forms drop a saved choice that no longer exists

A form that keeps a chosen project, shared budget or category in its draft MUST check that choice against the current list before it shows or sends it. A chosen project or category that is no longer in the list MUST be shown as not chosen, MUST NOT be sent, and the form MUST ask the user to choose again instead of doing nothing on submit. A form whose chosen scenario needs a shared budget MUST fall back to the personal expense scenario when the user has no shared budget left. A category chosen by hand MUST stop blocking category suggestions after the user switches the operation scenario, and a category hidden by the switch MUST NOT be sent. When the server rejects a new operation because its project no longer exists — a project deleted in another tab or on another device that the form still lists — the app MUST tell the user «Проект удалён. Выберите другой проект.» instead of the generic save error, and MUST reload the project list so that the deleted project disappears from every project choice.

#### Scenario: Project deleted while chosen in the journal form

- **GIVEN** the journal form draft has the project «Ремонт» chosen for a project expense
- **WHEN** «Ремонт» is deleted and the user returns to the form
- **THEN** the project select shows «Выберите проект» and the form cannot be sent until a project is chosen

#### Scenario: Project deleted in another tab before the journal form is sent

- **GIVEN** the journal form in a stale tab still lists the project «Ремонт», which was deleted in another tab
- **WHEN** the user sends an expense with «Ремонт»
- **THEN** the user sees «Проект удалён. Выберите другой проект.»
- **AND** «Ремонт» is no longer offered in the project select, and the form does not send it again
- **AND** no operation is saved

#### Scenario: Project deleted in another tab before a project operation is sent

- **GIVEN** a stale tab still shows the project «Ремонт», which was deleted in another tab
- **WHEN** the user adds a project expense, a withdrawal or a return in the form of «Ремонт»
- **THEN** the user sees «Проект удалён. Выберите другой проект.»
- **AND** «Ремонт» disappears from the project list
- **AND** no operation is saved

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
