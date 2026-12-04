# projects Specification

## Purpose

Проекты учитывают деньги, взятые из проекта и возвращённые в него, и не дают вернуть больше, чем находится «На руках».

## Requirements

### Requirement: Keep project returns within cash on hand

«На руках» проекта MUST равняться сумме операций «Взял из проекта» минус сумма операций «Вернул в проект» этого проекта; проектные расходы её не меняют. «На руках» MUST считаться точно до копейки и на сервере, и в формах: сумма копеечных операций не получает двоичной погрешности. Система MUST отклонять добавление, изменение или удаление операции взятия или возврата, после которого «На руках» проекта стала бы отрицательной, в том числе при прямом вызове серверного действия. Серверная проверка MUST выполняться в транзакции с блокировкой строки проекта. Формы журнала и проекта MUST показывать понятную ошибку на русском и не отправлять возврат больше «На руках».

#### Scenario: Reject a return above cash on hand in the form

- **GIVEN** из проекта взято 5000 ₽, возвратов нет
- **WHEN** пользователь вводит возврат 7000 ₽
- **THEN** форма показывает «Нельзя вернуть больше, чем на руках: 5 000 ₽»
- **AND** кнопка «Добавить» недоступна

#### Scenario: Reject a return above cash on hand on the server

- **GIVEN** «На руках» проекта 4000 ₽
- **WHEN** клиент напрямую добавляет возврат 4001 ₽ или увеличивает сумму существующего возврата сверх «На руках»
- **THEN** операция отклоняется, и сохранённые операции не меняются

#### Scenario: Reject deleting a withdrawal that leaves cash on hand negative

- **GIVEN** из проекта взято 5000 ₽ и возвращено 3000 ₽
- **WHEN** пользователь удаляет операцию «Взял из проекта» на 5000 ₽
- **THEN** сервер отклоняет удаление, и операция остаётся в списке
- **AND** интерфейс показывает «Нельзя удалить: на руках станет меньше 0 — сначала удалите возврат»

#### Scenario: Accept a return of the whole cash on hand

- **GIVEN** «На руках» проекта 4000 ₽
- **WHEN** пользователь возвращает 4000 ₽
- **THEN** возврат сохраняется, и «На руках» становится 0 ₽

#### Scenario: Accept a return of the whole cash on hand with kopecks

- **GIVEN** из проекта взято 0,30 ₽ и возвращено 0,10 ₽, так что «На руках» 0,20 ₽
- **WHEN** пользователь возвращает 0,20 ₽ в форме или клиент вызывает серверное действие напрямую
- **THEN** форма не показывает ошибку, сервер сохраняет возврат, и «На руках» становится 0 ₽
- **AND** возврат 0,21 ₽ по-прежнему отклоняется

### Requirement: Guide the user to projects before project operations

Журнал расходов MUST предлагать сценарии «Проектный расход», «Взял из проекта» и «Вернул в проект» только если у пользователя есть проект. Без проектов журнал MUST показывать подсказку о создании проекта в разделе «Проекты». Форма создания проекта MUST закрываться после успешной отправки.

#### Scenario: Journal without projects

- **GIVEN** у пользователя нет проектов
- **WHEN** пользователь открывает журнал расходов
- **THEN** список сценариев не содержит проектных операций
- **AND** журнал показывает подсказку «Проектные операции появятся после создания проекта в разделе «Проекты».»

#### Scenario: Close the create-project form

- **WHEN** пользователь создаёт проект
- **THEN** форма создания закрывается, и снова видна кнопка «Создать проект»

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
