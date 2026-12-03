# Spec Delta

## MODIFIED Requirements

### Requirement: Delete a personal category with expense reassignment

При удалении личной категории система MUST перенести все личные операции пользователя с этой категорией (без общего бюджета, включая операции карманов и проектов) в выбранную пользователем категорию: имя и эмодзи операции MUST стать именем и эмодзи целевой категории. Перенос и удаление MUST выполняться атомарно. Правила автокатегоризации удаляемой категории MUST удаляться. Целевая категория MUST принадлежать пользователю и отличаться от удаляемой; последнюю оставшуюся категорию MUST NOT быть возможно удалить. Операции общих бюджетов и других пользователей MUST NOT изменяться. Диалог удаления MUST показывать актуальное число операций категории. Если число операций получить не удалось, диалог MUST показать текст ошибки и выбор целевой категории, а кнопка удаления MUST оставаться активной. Если удаляемая категория открыта в форме изменения, после удаления форма MUST вернуться к добавлению новой категории.

#### Scenario: Confirm deletion of a category with expenses

- **GIVEN** в личной категории есть N операций
- **WHEN** пользователь нажимает «Удалить»
- **THEN** диалог показывает «В категории N операций. Куда перенести?», выбор целевой категории и предупреждение об удалении правил автокатегоризации
- **AND** по умолчанию выбрана «Другое», если она есть и не удаляется, иначе первая оставшаяся категория

#### Scenario: Reassign expenses on deletion

- **WHEN** пользователь подтверждает удаление с выбранной целевой категорией
- **THEN** категория удалена, её операции относятся к целевой категории
- **AND** «Анализ» не показывает плитку удалённой категории

#### Scenario: Delete an empty category

- **GIVEN** в категории нет операций
- **WHEN** пользователь нажимает «Удалить»
- **THEN** диалог показывает простое подтверждение без выбора целевой категории

#### Scenario: Reject invalid deletion

- **WHEN** целевая категория чужая, отсутствует или совпадает с удаляемой, или удаляется последняя категория
- **THEN** сервер отклоняет запрос и ничего не меняет
- **AND** кнопка удаления недоступна, когда осталась одна категория

#### Scenario: Operation count unavailable

- **WHEN** пользователь нажимает «Удалить», и запрос числа операций завершается ошибкой
- **THEN** диалог показывает «Не удалось посчитать операции…» и выбор целевой категории вместо «В категории нет операций.»
- **AND** кнопка удаления активна, и после подтверждения операции категории относятся к выбранной целевой категории

#### Scenario: Deleting the category being edited resets the edit form

- **GIVEN** пользователь открыл категорию «Кафе» в форме изменения
- **WHEN** пользователь удаляет «Кафе»
- **THEN** форма возвращается к «Добавить личную категорию» с пустым именем

## ADDED Requirements

### Requirement: Add a category with the rename rules

The server MUST check a new personal category with the same rules as a rename: the name MUST be trimmed, MUST NOT be empty, MUST NOT exceed 40 characters and MUST be unique without regard to case among the user's categories; the emoji MUST be exactly one grapheme. A rejected category MUST NOT be stored. The category MUST be stored and returned with the trimmed name.

#### Scenario: Name with spaces around it

- **WHEN** the user adds the category « Хобби »
- **THEN** the category is stored and shown as «Хобби»

#### Scenario: Duplicate name in another case

- **GIVEN** the user has the category «Хобби»
- **WHEN** a client adds the category «хобби»
- **THEN** the server rejects it and no second category is stored

#### Scenario: Empty name or several emoji

- **WHEN** a client adds a category with a name of spaces only, or with the emoji «🍕🍔»
- **THEN** the server rejects it and no category is stored
