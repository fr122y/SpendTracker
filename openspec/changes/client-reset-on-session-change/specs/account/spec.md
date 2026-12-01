# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: No data of the previous user stays in the tab after sign-out

After a voluntary sign-out the tab MUST keep no data of the signed-out user in memory, including cached queries, client stores, pending ids and in-memory drafts. A voluntary sign-out MUST also clear persisted form drafts; an expired session MUST keep them.

#### Scenario: Another user signs in in the same tab

- **GIVEN** user A is signed in and has seen the dashboard
- **WHEN** A presses «Выйти» and user B signs in in the same tab
- **THEN** B sees none of A's expenses, categories, pockets or drafts
