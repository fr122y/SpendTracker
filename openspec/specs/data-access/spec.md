# data-access Specification

## Purpose

Таблицы приложения в схеме `public` закрыты от ролей Supabase API (`anon`, `authenticated`): RLS включён, права отозваны, новые таблицы включают RLS в своей миграции. Приложение и скрипты работы с базой подключаются только по TLS с проверкой цепочки сертификата и имени хоста по закреплённому корневому CA Supabase.

## Requirements

### Requirement: Application tables are not reachable through Supabase API roles

Every table in schema `public` that exists when the migration runs, and every table created there by a later migration, MUST have row level security enabled, and the Supabase API roles `anon` and `authenticated` MUST hold no privileges on tables or sequences in schema `public`. The role the application connects as MUST NOT grant these roles privileges on tables, sequences or functions it creates later. The application MUST keep full access to its data. A table created outside the migrations, for example by another role in the Supabase dashboard, is not covered.

#### Scenario: API role cannot read application data

- **GIVEN** the migrations are applied
- **WHEN** a request runs as `anon` or `authenticated` against a table in schema `public`
- **THEN** it is refused for lack of privileges, and even with a privilege granted it returns no rows

#### Scenario: Application keeps working

- **GIVEN** the migrations are applied
- **WHEN** a user signs in and records an expense
- **THEN** the application reads and writes data as before

### Requirement: New tables enable row level security in their migration

A migration that creates a table in schema `public` MUST enable row level security on that table in the same migration file.

#### Scenario: Migration adds a table without RLS

- **GIVEN** a new migration file that creates a table and does not enable row level security on it
- **WHEN** the unit tests run
- **THEN** the migration guard test fails and names the table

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

### Requirement: Show a load error instead of empty data

When the first load of operations, projects, settings, savings categories or expense categories fails and no data has been shown yet, every widget that reads them (the journal, the analysis, the daily chart, projects, the calendar, the weekly budget, the savings editor and the category manager) MUST show a message «Не удалось загрузить …» naming what failed, announced as an alert, instead of an empty list, zero totals or default settings. While settings failed to load, a control that saves settings MUST NOT be editable and MUST save nothing. While savings categories failed to load, the savings editor MUST NOT offer to add a category and MUST save nothing, because saving replaces all of the user's savings categories with the list it sends. While categories failed to load, the category manager MUST NOT show the add form. A failed background refresh after data was shown MUST keep the shown data.

#### Scenario: Operations fail to load

- **GIVEN** the user has operations
- **WHEN** the dashboard opens and the operation request fails
- **THEN** the journal, the analysis, the daily chart and the calendar show «Не удалось загрузить …» as an alert
- **AND** none of them shows an empty list or a zero total

#### Scenario: Settings fail to load

- **WHEN** the dashboard opens and the settings request fails
- **THEN** no widget shows the default weekly limit or default paydays as the user's settings
- **AND** no settings value is saved by leaving a field

#### Scenario: Background refresh fails

- **GIVEN** the journal shows the user's operations
- **WHEN** a background refresh of operations fails
- **THEN** the journal keeps showing the same operations

#### Scenario: Savings categories fail to load

- **GIVEN** the user has savings categories
- **WHEN** the savings editor opens and the savings request fails
- **THEN** «Не удалось загрузить накопления.» is shown as an alert instead of the list
- **AND** «Добавить категорию» is not shown, and no savings categories are saved

#### Scenario: Categories fail to load in the category manager

- **GIVEN** the user has categories
- **WHEN** the category manager opens and the category request fails
- **THEN** «Не удалось загрузить категории.» is shown as an alert instead of the list
- **AND** the form to add a category is not shown
