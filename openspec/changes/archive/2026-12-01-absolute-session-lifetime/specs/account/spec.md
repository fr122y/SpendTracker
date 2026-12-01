# Spec Delta

## ADDED Requirements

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
