# account Specification

## Purpose

Страница аккаунта показывает данные пользователя по-русски и позволяет сменить отображаемое имя и пароль.

## Requirements

### Requirement: Show account information in Russian

Страница /account MUST показывать имя, email и способ входа с русскими подписями; способ входа по email и паролю MUST показываться как «Email и пароль», а не внутренним идентификатором провайдера.

#### Scenario: Credentials user opens the account page

- **GIVEN** пользователь зарегистрирован по email и паролю
- **WHEN** он открывает /account
- **THEN** способ входа показан как «Email и пароль»
- **AND** на странице нет подписей «Credentials» и «Account»

### Requirement: Change the display name

Пользователь MUST иметь возможность сменить имя на /account. Имя MUST обрезаться по краям и соответствовать правилам регистрации: от 2 до 50 символов. После сохранения новое имя MUST сразу показываться на странице без повторного входа.

#### Scenario: Save a new name

- **WHEN** пользователь вводит « Илья » и сохраняет
- **THEN** показано сообщение «Имя сохранено»
- **AND** на странице показано имя «Илья»

#### Scenario: Reject an empty name

- **WHEN** пользователь сохраняет имя из одних пробелов
- **THEN** имя не меняется и показано сообщение «Имя должно содержать минимум 2 символа»

### Requirement: Change the password

Пользователь с паролем MUST иметь возможность сменить пароль на /account, указав текущий пароль, новый пароль и его повтор. Система MUST отклонять смену, если текущий пароль неверен, повтор не совпадает, новый пароль не проходит правила регистрации или совпадает с текущим. Сообщения об ошибках MUST быть на русском и MUST NOT раскрывать хеши и технические детали. Пользователю без пароля (вход через Google) форма смены пароля MUST NOT показываться.

#### Scenario: Change the password successfully

- **GIVEN** текущий пароль пользователя верен
- **WHEN** он вводит новый пароль из 8+ символов, отличный от текущего, и тот же повтор
- **THEN** показано сообщение «Пароль изменён»
- **AND** следующий вход проходит с новым паролем и не проходит со старым

#### Scenario: Wrong current password

- **WHEN** пользователь указывает неверный текущий пароль
- **THEN** пароль не меняется и показано сообщение «Текущий пароль указан неверно»

#### Scenario: New password equals the current one

- **WHEN** новый пароль совпадает с текущим
- **THEN** пароль не меняется и показано сообщение «Новый пароль должен отличаться от текущего»

### Requirement: Leave the login page out of history after sign-in

After a successful sign-in or registration, the app MUST leave /login with a full page load that replaces the current history entry with the destination page, so browser Back MUST NOT return to /login. The destination MUST be a page of the same site; any other target MUST be replaced with the dashboard.

#### Scenario: Back after login

- **GIVEN** a user signed in on /login and redirected to the dashboard
- **WHEN** the user presses Back
- **THEN** the browser does not show /login

#### Scenario: Callback to another site

- **GIVEN** /login was opened with a `callbackUrl` that points to another origin
- **WHEN** the user signs in
- **THEN** the browser loads the dashboard of the app

### Requirement: Phone touch targets on the login page are at least 44 px

On a phone viewport the sign-in and register tabs, the «Забыли пароль?» link and the switch links between the forms MUST have a hit box of at least 44×44 px.

#### Scenario: Login tabs on a phone

- **GIVEN** a 375×667 viewport on /login
- **WHEN** the tabs and links are measured
- **THEN** each box is at least 44 px wide and 44 px high

### Requirement: Sign-out ends the session on the server

«Выйти» MUST end the current session on the server: a session cookie saved before sign-out MUST NOT open / or /account when it is sent again, the session endpoint MUST answer it with no session, and Server Actions MUST reject it no later than 5 minutes after sign-out. Sessions of the same account on other devices MUST stay signed in. The session MUST be revoked on the server before the user is shown as signed out; if the revocation cannot be recorded, it MUST be retried once, and if it fails again the user MUST stay signed in, MUST see «Не удалось выйти — попробуйте ещё раз», and the session cookie MUST NOT be cleared. After a successful sign-out the browser MUST perform a full page load of /login.

#### Scenario: Reuse a cookie saved before sign-out

- **GIVEN** a user signed in and the session cookie was copied
- **WHEN** the user presses «Выйти» and the copied cookie is put back into the browser
- **THEN** opening / leads to /login
- **AND** opening /account leads to /login with `callbackUrl=/account`
- **AND** `/api/auth/session` returns no user

#### Scenario: Other devices after sign-out

- **GIVEN** the user is signed in on two devices
- **WHEN** the user presses «Выйти» on one of them
- **THEN** the other device stays signed in

#### Scenario: Revocation cannot be recorded

- **GIVEN** a signed-in user and the revocation fails twice
- **WHEN** the user presses «Выйти»
- **THEN** the page shows «Не удалось выйти — попробуйте ещё раз»
- **AND** the user stays signed in and the session cookie is kept

### Requirement: A password change ends the other sessions

A successful password change on /account MUST end every other session of the account: page loads of / and /account MUST reject them at once, and Server Actions MUST reject them within 5 minutes. The session where the password was changed MUST stay signed in. A password reset by email link MUST end every session of the account.

#### Scenario: Change the password while signed in on another device

- **GIVEN** the user is signed in on devices A and B
- **WHEN** the user changes the password on A
- **THEN** / and /account on B lead to /login
- **AND** /account on A still opens without a new sign-in

#### Scenario: Reset the password by email link

- **GIVEN** the user is signed in on a device
- **WHEN** the password is reset through the email link
- **THEN** its next page load leads to /login

### Requirement: Return only to a page of the same site after sign-in

After sign-in the app MUST open `callbackUrl` only when the browser would resolve it to a page of the same site. A `callbackUrl` that resolves to another site, such as `/\evil.com`, a URL containing a tab, `//evil.com` or an absolute URL of another site, MUST be replaced by the default page. A same-site path with a query, such as `/account?x=1`, MUST be kept unchanged.

#### Scenario: Return to a page of the same site

- **GIVEN** a signed-out user opens `/login?callbackUrl=%2Faccount`
- **WHEN** the user signs in
- **THEN** the app opens /account

#### Scenario: Reject a callback that leads to another site

- **GIVEN** a signed-out user opens /login with `callbackUrl` set to `/\evil.com`
- **WHEN** the user signs in
- **THEN** the app opens the dashboard on the same site

### Requirement: Sign-in and account forms recover from a failed request

When a request from the sign-in, registration, password-reset request, password-reset or account form fails without a response, the form MUST show a network-error message and MUST enable its submit button again. The entered values MUST stay in the form.

#### Scenario: Submit the sign-in form without network

- **GIVEN** the user filled in the sign-in form
- **WHEN** the user submits it and the request fails without a response
- **THEN** the form shows a network-error message
- **AND** the submit button is enabled again with the entered email kept

### Requirement: A session lives at most 90 days

A session MUST end 90 days after sign-in regardless of activity; renewing the session MUST NOT extend this limit. A request with a session older than 90 days, or with a session that has no recorded sign-in time, MUST be treated as having no session, and the user MUST be sent to sign in with the session-expired behaviour.

#### Scenario: Session within the limit

- **GIVEN** a user signed in 89 days ago and has used the app since
- **WHEN** the user opens /account
- **THEN** /account opens without sign-in

#### Scenario: Session past the limit

- **GIVEN** a user signed in 91 days ago and has used the app every day since
- **WHEN** the user opens /account
- **THEN** the app opens /login with `callbackUrl=/account`

#### Scenario: Session without a sign-in time

- **GIVEN** a session cookie issued before sign-in times were recorded
- **WHEN** the user opens /
- **THEN** the app opens /login

### Requirement: Limit sign-in attempts per email address

The app MUST count every password sign-in attempt per normalised email address before checking the password, whether or not an account exists for it. The first five attempts within 15 minutes MUST be checked. Any further attempt within the same 15-minute window MUST be refused without checking the password, even a correct one, and the sign-in form MUST show «Слишком много попыток. Попробуйте через 15 минут.» A successful sign-in MUST clear the count. When the attempt cannot be counted, the sign-in MUST be refused with the generic sign-in error. When clearing the count after a correct password fails, the user MUST still be signed in.

#### Scenario: Sixth sign-in attempt is refused

- **GIVEN** five failed sign-in attempts for an email address within the last 15 minutes
- **WHEN** the user signs in with that address and the correct password
- **THEN** the sign-in is refused
- **AND** the form shows «Слишком много попыток. Попробуйте через 15 минут.»

#### Scenario: Successful sign-in clears the count

- **GIVEN** four failed sign-in attempts for an email address within the last 15 minutes
- **WHEN** the user signs in with the correct password and then fails to sign in twice
- **THEN** the next sign-in with the correct password succeeds

### Requirement: Limit password-reset requests per email address

The app MUST accept at most five password-reset requests per normalised email address within 15 minutes. A refused request MUST get the same neutral answer as an accepted one, MUST NOT send an email, MUST NOT create a reset token and MUST NOT invalidate reset links issued earlier.

#### Scenario: Sixth reset request is silently ignored

- **GIVEN** five password-reset requests for an email address within the last 15 minutes
- **WHEN** a sixth request for that address is submitted
- **THEN** the form shows the same neutral answer as for an accepted request
- **AND** no email is sent and no reset token is created
- **AND** a reset link from an earlier request still resets the password

### Requirement: Limit verification-email resends per user

The app MUST allow a signed-in user at most five verification-email resends per hour. A refused resend MUST show an error. The first verification email sent at registration MUST NOT be limited.

#### Scenario: Sixth resend is refused

- **GIVEN** a signed-in user with an unverified email resent the verification email five times within the last hour
- **WHEN** the user requests another resend
- **THEN** no email is sent
- **AND** the app shows an error

### Requirement: No data of the previous user stays in the tab after sign-out

After a voluntary sign-out the tab MUST keep no data of the signed-out user in memory, including cached queries, client stores, pending ids and in-memory drafts. A voluntary sign-out MUST also clear persisted form drafts; an expired session MUST keep them.

#### Scenario: Another user signs in in the same tab

- **GIVEN** user A is signed in and has seen the dashboard
- **WHEN** A presses «Выйти» and user B signs in in the same tab
- **THEN** B sees none of A's expenses, categories, pockets or drafts
