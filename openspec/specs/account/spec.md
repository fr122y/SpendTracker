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

### Requirement: A replaced verification or reset link says it is outdated

A verification or password-reset link that was replaced by a newer link of the same kind MUST NOT be reported as already used. Opening it MUST show «Ссылка устарела» with «Откройте самое свежее письмо» and MUST NOT verify the email or change the password. A verification link counts as replaced when it was closed while the email stayed unverified; a reset link counts as replaced when it was closed by a newer reset request, not when a newer link was requested after it was used. A link that was actually used MUST keep its «used» message.

#### Scenario: Open the first of two reset emails

- **GIVEN** the user requested a password reset twice
- **WHEN** the user opens the link from the first email
- **THEN** the page shows «Ссылка устарела» and «Откройте самое свежее письмо»
- **AND** the password cannot be changed with that link

#### Scenario: Open an older verification email

- **GIVEN** the user resent the verification email and has not verified the address
- **WHEN** the user opens the link from the earlier email
- **THEN** the page shows «Ссылка устарела» and «Откройте самое свежее письмо» and the email stays unverified

#### Scenario: Open a reset link that was used

- **GIVEN** the user reset the password with a link
- **WHEN** the user opens the same link again
- **THEN** the page says the link was already used

#### Scenario: Open a used reset link after a newer request

- **GIVEN** the user reset the password with a link and later requested another reset
- **WHEN** the user opens the first link again
- **THEN** the page says the link was already used, not that it is outdated

### Requirement: Queued emails with expired links are not sent

A queued account email whose link has already expired MUST NOT be sent and MUST NOT be retried. A password-reset email queued more than 15 minutes ago and a verification email queued more than 24 hours ago MUST be closed as expired when the queue reaches them.

#### Scenario: Reset email waits past the link lifetime

- **GIVEN** a password-reset email could not be sent for 20 minutes after it was queued
- **WHEN** the email queue runs
- **THEN** the email is not sent and is not retried again

### Requirement: Issuing a link and queueing its email succeed or fail together

Creating a verification or password-reset link, closing the earlier links of the same kind and queueing the email with the new link MUST be stored together or not at all. When the email cannot be queued, the new link MUST NOT be stored and the earlier links MUST keep working.

#### Scenario: Queue write fails during a reset request

- **GIVEN** the user has a working reset link from an earlier email
- **WHEN** the user requests another reset and the email cannot be queued
- **THEN** no new reset link is stored
- **AND** the link from the earlier email still resets the password

### Requirement: A webhook event is applied completely or not at all

A delivery event from the email provider MUST be recorded together with its effects: the message status and, for a bounce or complaint, the suppression of the recipient. When any part fails, nothing of the event MUST be stored, and a repeated delivery of the same event MUST be applied in full. An event that was applied once MUST NOT be applied twice.

#### Scenario: Suppression fails while a bounce is applied

- **GIVEN** the provider reports a bounce and storing the suppression fails
- **WHEN** the provider repeats the same event
- **THEN** the message is marked as bounced and the recipient is suppressed

#### Scenario: The same event arrives twice

- **WHEN** the provider sends an event that was already applied
- **THEN** the message status and the suppression list do not change

### Requirement: A late webhook does not roll back a message status

A message status MUST only move forward through the delivery stages: sent, delayed, delivered, then a final failure (failed, bounced, complained or suppressed). An event of an earlier stage that arrives after a later one MUST NOT change the status or its error text.

#### Scenario: Delay reported after delivery

- **GIVEN** a message is marked as delivered
- **WHEN** a delivery-delayed event for it arrives late
- **THEN** the message stays delivered

### Requirement: An accepted invite shows the member as already joined

When a signed-in member of a shared budget opens an invite link of that budget that was already accepted, the page MUST show «Вы уже участник» instead of «Приглашение уже использовано». A person who is not a member MUST still see «Приглашение уже использовано» for an accepted invite.

#### Scenario: Member opens the invite they accepted

- **GIVEN** the user accepted an invite and joined the shared budget «Семья»
- **WHEN** the user opens the same invite link again
- **THEN** the page shows «Вы уже участник»

#### Scenario: Another person opens an accepted invite

- **GIVEN** an invite link of «Семья» was accepted by someone else
- **WHEN** a signed-in user who is not a member of «Семья» opens it
- **THEN** the page shows «Приглашение уже использовано»

### Requirement: Sign-in tells a wrong password from a server failure

The sign-in form MUST show «Неверный email или пароль» only when the server refused the email and password. When the sign-in fails for another reason on the server, the form MUST show «Не удалось войти. Попробуйте позже.» and MUST NOT blame the password. Too many attempts and a request that fails without a response MUST keep their own messages. The result of a sign-in MUST NOT depend on the query of the /login page: an `error` parameter left in its address MUST NOT turn a correct password into an error.

#### Scenario: Wrong password

- **WHEN** the user signs in with a wrong password
- **THEN** the form shows «Неверный email или пароль»

#### Scenario: Server failure during sign-in

- **GIVEN** the server cannot check the password because of an internal failure
- **WHEN** the user signs in
- **THEN** the form shows «Не удалось войти. Попробуйте позже.»
- **AND** «Неверный email или пароль» is not shown

#### Scenario: Correct password on a login page with an error parameter

- **GIVEN** /login is opened as `/login?error=Configuration`
- **WHEN** the user signs in with the correct email and password
- **THEN** the user is signed in and leaves /login
- **AND** «Неверный email или пароль» is not shown
