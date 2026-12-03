# Database

Read this before changing the schema, writing a migration, or running a
command against a database.

## Environments

| Environment                   | Database                         | Schema changes |
| ----------------------------- | -------------------------------- | -------------- |
| Local checkout (`.env.local`) | development (`spendtracker-dev`) | agent or owner |
| Vercel Preview, every branch  | development (`spendtracker-dev`) | agent or owner |
| Vercel Production (`main`)    | production                       | owner only     |

- A checkout holds only the development connection string. The production one
  lives in the Vercel Production environment and the GitHub `production`
  environment. When a command asks for production credentials, stop: see
  [Protected operations](protected-operations.md).
- Merging into `main` deploys the code to production at once; the schema
  follows only when the owner runs the migration.

## Schema Change Flow

1. Edit `src/shared/db/schema.ts` by hand and write the matching migration
   `drizzle/NNNN_<slug>.sql` with the next number.
2. Apply it to the development database with `npm run db:migrate`.
3. Verify the change on the Pull Request's Vercel Preview.
4. State in the Pull Request the exact pending migration filenames and whether
   the new code still works on the old schema.
5. The owner applies the migration to production by dispatching the
   `DB Migration` workflow and approving its `production` environment
   (`expected_pending_migrations` must name exactly the pending files;
   `preflight_only` inspects without applying), and decides its order
   relative to the merge.

`npm run db:push` bypasses the migration ledger; it is in
[Protected operations](protected-operations.md). `npm run db:generate` is not used: `drizzle/meta` holds snapshots only
for 0000 and 0001, so `drizzle-kit generate` would diff against a stale schema.

## Writing A Migration

`scripts/db-migrate-runner.mjs` sends each file plus its ledger `INSERT` as one
simple query, which Postgres runs as one implicit transaction: the file and
its row in `__drizzle_migrations` commit together or not at all. Its header
comment holds the full reasoning (pooler stalls, timeouts, retries).

- Keep every statement legal inside a transaction block.
  `CREATE INDEX CONCURRENTLY`, `VACUUM`, `ALTER TYPE ... ADD VALUE` on older
  servers, and your own `BEGIN`/`COMMIT` fail;
  such a change needs a separate step the owner applies by hand.
- Make every statement safe to rerun (`IF NOT EXISTS`, `DROP ... IF EXISTS`,
  guarded `DO` blocks): a retry or a partial manual fix may run the file
  again.
- Open the file with a `--` comment that says what the migration does and why
  (see `0016`, `0019`, `0021`).
- Separate statements with `--> statement-breakpoint`, as the existing files
  do.
- A new table gets `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` in the same
  file, with no policies: the app connects as `postgres`, which owns the
  tables and bypasses RLS, while the Supabase API roles must see nothing.
  `scripts/__tests__/migrations-rls.test.js` fails a later migration that
  creates a table without it.

## Connection Settings

The app connects through the Supabase Supavisor pooler in transaction mode,
and every client verifies TLS against the pinned Supabase root CA.

- App code uses `db` from `src/shared/db/client.ts`. Scripts take TLS options
  from `dbSsl` in `scripts/lib/db-ssl.mjs`. Create a new `postgres(...)` client
  only with those TLS options: `scripts/__tests__/db-tls.test.js` checks every
  file that calls `postgres(`.
- Keep `prepare: false`: named prepared statements do not survive between
  transactions on the pooler.
- The runner sends parameter-free queries: with `prepare: false`, a
  parameterised query stalls on the pooler.
- The CA lives in `certs/supabase-root-2021-ca.crt` and as a constant in
  `src/shared/db/supabase-root-ca.ts`. A rotation replaces both together; the
  steps are in `certs/README.md`.
