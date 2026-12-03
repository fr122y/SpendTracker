# Testing

Read this before writing or changing a Jest test or an e2e spec.

## Jest

- Unit and UI tests live in `__tests__` folders as `*.test.ts(x)`; the shared
  setup is `src/test/setup.ts`. Form test helpers live in
  `src/features/test-utils/expense-form-helpers.tsx`.
- Prefer TDD: write or update the test before the implementation.
- A bug fix carries a regression test when technically reasonable: it fails
  without the fix and passes with it.
- Test behaviour, not implementation. Update a test when an intentional
  contract change makes it stale.

## Test Integrity

The `test-integrity` check runs the base-branch version of its script and
fails a Pull Request that deletes a test file, adds a skip or only marker
(`.skip`, `.only`, `.todo`, `.failing`, `xit`, `fit`, and the like), or lowers
the number of test cases across the existing test files it changes. Changing
tests passes. The separate removal Pull Request names the tests and the
reason; the owner merges it with the `Protect main` ruleset bypass after
confirming `verify` is green.

## Where Tests Run

The `e2e` workflow starts its own server inside the GitHub Actions runner
(`next build`, `next start` on `localhost:3000`), so CI test traffic never
spends the Vercel quota described in
[Protected operations](protected-operations.md#vercel) and
[ADR 0005](../decisions/0005-e2e-against-ci-server.md).
`playwright.config.ts` still accepts a Vercel URL in `PLAYWRIGHT_BASE_URL`;
point automated runs at `localhost` instead.

## E2E Specs

- Specs live in `e2e/` as `*.spec.ts` and import `test` and `expect` from
  `e2e/utils/test.ts`.
- A new spec gets its line in `.github/e2e-specs.txt` in the same Pull
  Request; only listed specs run in CI. The `protected-paths` check passes
  that protected file only when every added line is blank, a `#` comment, or
  a not yet listed `e2e/<name>.spec.ts` that exists in the Pull Request head,
  and no other protected path changes in the same Pull Request. Removing,
  reordering, or editing a line, or renaming or deleting the list, needs the
  owner.
- The check fails when a listed spec is missing or any of its tests is
  skipped.
- CI runs the `chromium` project only.
- Every run shares a test account that already holds data from earlier runs.
  Assert on before/after deltas and on rows the test created, never on empty
  lists, fixed totals, or row positions, and delete what the test adds, even
  on failure (the `expenses` fixture in `e2e/utils/expenses.ts` does this).

## The E2E Check

- The specs split into three shards; shard k runs under CI slot k-1 with one
  worker and that slot's own account on the development database. Slot
  accounts are CI-only. Each slot is a concurrency group `e2e-slot-<n>`, so one
  Pull Request occupies all three and a second one queues.
- The required job is `e2e`; it passes only when every shard passed. A shard
  for a superseded head commit passes without running.
- A Pull Request that changes only `docs/`, `openspec/`, or `.md` files outside
  `.github/`, `scripts/`, `e2e/`, `src/`, and `public/` runs no shards.
- Secrets, slot accounts, and the server's `CI_DATABASE_URL` and
  `CI_AUTH_SECRET` are set by the owner in the repository settings.

A proof run (`gh workflow run e2e.yml` with `ref`, `slot`, `spec`,
`repeat_each`) is a workflow dispatch and runs only on an owner command; see
[Protected operations](protected-operations.md). Local runs, sign-in, the
pockets scenario, and the proof-run options are in
[E2E Tests](../../e2e/README.md).
