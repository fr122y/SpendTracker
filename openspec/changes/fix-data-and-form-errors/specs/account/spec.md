# Spec Delta

## ADDED Requirements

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
