# Spec Delta

## ADDED Requirements

### Requirement: Database connections are encrypted with TLS and verified

The application and the migration, migration preflight and backfill scripts MUST connect to the database over TLS and MUST NOT fall back to an unencrypted connection. They MUST verify the server certificate chain and host name against the pinned Supabase root CA and MUST refuse a connection to a server that does not present such a chain.

#### Scenario: Application connects over TLS

- **GIVEN** `DATABASE_URL` points at the Supabase pooler
- **WHEN** the application or a database script opens a connection
- **THEN** the connection is encrypted with TLS and the server certificate chain and host name are verified against the pinned Supabase root CA

#### Scenario: Server without TLS

- **GIVEN** a database server that does not offer TLS
- **WHEN** the application or a database script tries to connect
- **THEN** the connection fails instead of continuing in plain text

#### Scenario: Server certificate not issued under the pinned CA

- **GIVEN** a database server whose certificate chain does not lead to the pinned Supabase root CA, or whose certificate does not match the host name
- **WHEN** the application or a database script tries to connect
- **THEN** the connection is refused
