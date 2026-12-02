# Spec Delta

## ADDED Requirements

### Requirement: Database connections are encrypted with TLS

The application and the migration, migration preflight and backfill scripts MUST connect to the database over TLS and MUST NOT fall back to an unencrypted connection. Verification of the server certificate chain is not required yet; it is a planned follow-up.

#### Scenario: Application connects over TLS

- **GIVEN** `DATABASE_URL` points at the Supabase pooler
- **WHEN** the application or a database script opens a connection
- **THEN** the connection is encrypted with TLS

#### Scenario: Server without TLS

- **GIVEN** a database server that does not offer TLS
- **WHEN** the application or a database script tries to connect
- **THEN** the connection fails instead of continuing in plain text
