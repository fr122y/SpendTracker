# Spec Delta

## ADDED Requirements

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
