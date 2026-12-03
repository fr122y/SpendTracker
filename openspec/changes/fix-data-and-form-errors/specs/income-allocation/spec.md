# Spec Delta

## MODIFIED Requirements

### Requirement: Keep percentage as the canonical allocation value

The widget MUST keep percentage as the only canonical saved allocation value. The percentage and amount fields MUST remain available together. Editing the percentage MUST save that percentage. Editing the amount MUST calculate and save its full-precision percentage for the current positive income. When income changes, the saved percentage MUST remain unchanged and the amount MUST be recalculated from it. When the user clears the income field or a category's percentage or amount field and leaves it, the field MUST show the saved value again and nothing MUST be saved.

#### Scenario: Enter a percentage

- **WHEN** the user enters 20% for a category with monthly income of 80,000 ₽
- **THEN** the category amount is 16,000 ₽
- **AND** 20% remains its canonical value

#### Scenario: Enter an amount

- **WHEN** the user enters 15,000 ₽ for a category with monthly income of 80,000 ₽
- **THEN** the canonical percentage becomes 18.75%
- **AND** the amount is calculated from that percentage

#### Scenario: Preserve percentage when income changes

- **GIVEN** a category with canonical percentage 18.75% and monthly income of 80,000 ₽
- **WHEN** monthly income changes to 100,000 ₽
- **THEN** its amount becomes 18,750 ₽
- **AND** its percentage remains 18.75%

#### Scenario: Preserve an existing fixed-amount allocation during conversion

- **GIVEN** a legacy category with saved amount 15,000 ₽ and positive current income of 80,000 ₽
- **WHEN** the user opens the widget after the canonical percentage model is deployed
- **THEN** its canonical percentage is derived from the legacy amount and current income
- **AND** the current calculated amount remains 15,000 ₽ to the nearest kopeck

#### Scenario: Cleared field returns to the saved value

- **GIVEN** a category with canonical percentage 20% and monthly income of 80,000 ₽
- **WHEN** the user clears its percentage field, or the income field, and leaves it
- **THEN** the field shows the saved value again (20% or 80,000 ₽)
- **AND** no allocation or income is saved

### Requirement: Save an added category only after it has a name

Действие «Добавить категорию» MUST добавлять в распределение пустую строку без сохранения. Строка MUST сохраняться только после того, как пользователь ввёл непустое имя и поле имени потеряло фокус. Удаление ещё не сохранённой строки MUST NOT вызывать сохранение. Повторное действие «Добавить категорию», пока безымянная строка уже открыта, MUST NOT добавлять вторую пустую строку. Имя сохранённой категории MUST быть непустым и MUST содержать не больше 100 символов; поле имени MUST NOT принимать больше 100 символов. Сервер MUST отклонять сохранение распределения с новой или переименованной категорией с пустым именем или именем из одних пробелов, а также с именем длиннее 100 символов, и MUST NOT менять сохранённое распределение. Категория, сохранённая с пустым именем до этой проверки и не изменённая, MUST NOT мешать сохранению распределения. Если пользователь стёр имя сохранённой категории и ушёл из поля, поле MUST вернуть сохранённое имя, и сохранение MUST NOT выполняться.

#### Scenario: Keep an unnamed category local

- **WHEN** пользователь нажимает «Добавить категорию» и не вводит имя
- **THEN** распределение сохраняется без новой строки, и после перезагрузки пустой категории нет

#### Scenario: Save the category after a name is entered

- **GIVEN** пользователь нажал «Добавить категорию»
- **WHEN** пользователь вводит имя «Отпуск» и уходит из поля
- **THEN** категория «Отпуск» сохраняется в распределении

#### Scenario: Ignore repeated clicks on an unnamed row

- **WHEN** пользователь нажимает «Добавить категорию» несколько раз подряд
- **THEN** появляется одна пустая строка

#### Scenario: Erase the name of a saved category

- **GIVEN** сохранена категория «Отпуск»
- **WHEN** пользователь стирает её имя и уходит из поля
- **THEN** поле снова показывает «Отпуск», и распределение не сохраняется

#### Scenario: Name longer than 100 characters

- **WHEN** пользователь вводит в имя категории 101 символ
- **THEN** поле содержит не больше 100 символов, и сохраняется имя не длиннее 100 символов

#### Scenario: Server rejects a blank name

- **WHEN** клиент сохраняет распределение с категорией, имя которой состоит из пробелов
- **THEN** сервер отклоняет сохранение, и сохранённое распределение не меняется

#### Scenario: Keep saving with an older unnamed category

- **GIVEN** до этой проверки в распределении сохранилась категория с пустым именем
- **WHEN** пользователь меняет процент другой категории
- **THEN** распределение сохраняется, а категория с пустым именем остаётся как была
