# Amount Input Specification

## Purpose

Гарантирует, что поле суммы принимает число или выражение без угадывания: пробелы как разделитель тысяч, запятая или точка как десятичный разделитель, ошибка вместо частичного разбора, ограничение 100 000 000 ₽, округление до копеек, а Enter отправляет форму только с корректной суммой.

## Requirements

### Requirement: Parse an entered amount without guessing

Поле суммы MUST принимать число с пробелами или неразрывными пробелами как разделителем тысяч (после первой группы из 1–3 цифр каждая группа MUST содержать ровно 3 цифры), с запятой или точкой как десятичным разделителем, а также выражение из чисел, `+`, `-`, `*`, `/` и скобок. Ввод с буквами, обозначением валюты, экспонентой, двумя числами через пробел без знака операции, неверной группой разрядов или любым другим остатком MUST считаться неверным целиком и MUST NOT сохраняться частично; форма MUST показывать inline-ошибку «Введите сумму числом, напр. 1500 или 500+50». Сумма MUST округляться до копеек (2 знака), и округлённое значение MUST показываться в поле.

#### Scenario: Thousands separated by a space

- **WHEN** пользователь вводит `1 500` в сумму расхода и отправляет форму
- **THEN** сохраняется расход на 1500 ₽

#### Scenario: Text after a number

- **WHEN** пользователь вводит `15 руб`
- **THEN** поле показывает «Введите сумму числом, напр. 1500 или 500+50»
- **AND** операция не сохраняется

#### Scenario: Exponent notation

- **WHEN** пользователь вводит `1e5`
- **THEN** поле показывает ошибку, и сумма не сохраняется

#### Scenario: More than two decimals

- **WHEN** пользователь вводит `12.345` и уходит из поля
- **THEN** поле показывает `12.35`

#### Scenario: Two numbers separated by a space

- **WHEN** пользователь вводит `500 50` в сумму расхода
- **THEN** поле показывает «Введите сумму числом, напр. 1500 или 500+50»
- **AND** операция не сохраняется

#### Scenario: Wrong thousands group

- **WHEN** пользователь вводит `1 50`
- **THEN** поле показывает ошибку, и сумма не сохраняется

#### Scenario: Spaces around an operator

- **WHEN** пользователь вводит `1 500 + 50` и отправляет форму
- **THEN** сохраняется расход на 1550 ₽

### Requirement: Keep amounts within the allowed range

Сумма операции, бюджета проекта и недельного лимита MUST быть больше 0 и не больше 100 000 000 ₽. Бюджет кармана и доход MUST быть не меньше 0 и не больше 100 000 000 ₽. Форма MUST показывать «Сумма должна быть больше 0» для нуля или отрицательной суммы, где ноль не разрешён, и «Не больше 100 000 000 ₽» для суммы выше предела, и MUST NOT отправлять такую сумму. Server Actions MUST округлять сумму до копеек перед проверкой и MUST отклонять суммы вне диапазона и нечисловые значения без записи. База данных MUST отклонять новую или изменённую запись с суммой вне диапазона.

#### Scenario: Negative amount in a form

- **WHEN** пользователь вводит `-100` в сумму расхода
- **THEN** поле показывает «Сумма должна быть больше 0», и кнопка отправки неактивна

#### Scenario: Amount above the cap in a form

- **WHEN** пользователь вводит `100000000.01`
- **THEN** поле показывает «Не больше 100 000 000 ₽», и сумма не сохраняется

#### Scenario: Amount above the cap sent directly

- **WHEN** клиент вызывает создание операции с суммой 999999999999
- **THEN** сервер отклоняет запрос, и операция не создаётся

#### Scenario: Amount exactly at the cap

- **WHEN** пользователь сохраняет операцию на 100000000 ₽
- **THEN** операция сохраняется

#### Scenario: Unrounded amount sent directly

- **WHEN** клиент вызывает создание операции с суммой 1500.005
- **THEN** операция сохраняется с суммой 1500.01

### Requirement: Submit an amount form with Enter

Enter в поле суммы внутри формы MUST вычислять сумму и, если она верна, отправлять форму так же, как кнопка отправки, сохраняя фокус в поле. Если сумма неверна, Enter MUST NOT отправлять форму и MUST показывать inline-ошибку. Кнопка отправки MUST становиться активной по мере ввода верной суммы или выражения, без ухода из поля.

#### Scenario: Enter submits an expression

- **GIVEN** в форме расхода заполнено описание
- **WHEN** пользователь вводит `500+50` и нажимает Enter
- **THEN** сохраняется расход на 550 ₽

#### Scenario: Button enabled while typing an expression

- **GIVEN** в форме расхода заполнено описание
- **WHEN** пользователь вводит `30000+5000*2`, не уходя из поля
- **THEN** кнопка «Добавить» активна

#### Scenario: Enter with an invalid amount

- **WHEN** пользователь вводит `15 руб` и нажимает Enter
- **THEN** форма не отправляется, поле показывает ошибку, и фокус остаётся в поле

### Requirement: Store amounts exactly to the kopeck

Система MUST хранить суммы операций, бюджетов карманов и проектов, недельных лимитов и дохода точно с копейками во всём допустимом диапазоне.

#### Scenario: Large amount with kopecks

- **WHEN** пользователь сохраняет операцию на 99 999 999,99 ₽
- **THEN** операция читается обратно ровно как 99 999 999,99 ₽

### Requirement: Show money amounts in the Russian format

Every displayed money amount MUST use the ru-RU format: a non-breaking space between thousands, a comma before kopecks, and a `₽` suffix. Kopecks MUST be shown with two digits when they are not zero and MUST be omitted otherwise. An amount put into an editable field MUST use a comma before kopecks and no thousands separator; the field MUST keep accepting both `,` and `.`.

#### Scenario: Journal row and delete confirmation

- **GIVEN** an expense of 350.5 rubles
- **WHEN** the journal shows it and the user asks to delete it
- **THEN** the row shows `350,50 ₽` and the confirmation names `350,50 ₽`

#### Scenario: Whole amount

- **WHEN** an amount of 1234 rubles is shown
- **THEN** it reads `1 234 ₽`

#### Scenario: Edit field

- **WHEN** the user starts editing an amount of 123.45 rubles
- **THEN** the field holds `123,45`

### Requirement: Name expense row buttons in Russian

The amount button and the delete button of an expense row MUST have the accessible names «Изменить сумму» and «Удалить операцию».

#### Scenario: Screen reader names

- **WHEN** a screen reader reads an expense row
- **THEN** it announces «Изменить сумму» and «Удалить операцию»
