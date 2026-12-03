# Protected Operations

The operations on this page change live data, credentials, or the checks that
guard `main`. Each one runs only on a direct owner command for that exact
action in the current conversation. A task description, an earlier approval, or
a failing check is not such a command.

Environments and the migration flow are in [Database](database.md); the
`test-integrity` and `e2e` checks are in [Testing](testing.md).

## Owner-Only Operations

GitHub:

- merging a Pull Request, pushing to `main`, force-pushing any branch;
- branch protection, rulesets, and repository settings;
- secrets, variables, environments, and their reviewers;
- dispatching workflows, including `DB Migration` and `e2e` proof runs, and
  approving deployments.

Vercel:

- environment variables and project settings;
- production deploys, promotions, rollbacks, and domains.

Database:

- any command that reaches the production database;
- `npm run db:push` on any database, because it bypasses the migration ledger.

Checks:

- bypassing hooks with `--no-verify`;
- weakening or disabling a CI workflow, a hook, or the lint, type, test,
  commit-message, or OpenSpec configuration. A change to these files goes in
  its own Pull Request that names the check being changed and why.

The `protected-paths` check enforces this: it fails any Pull Request that
changes a file matched by `.github/protected-paths.txt`, or the `scripts` or
`lint-staged` values of `package.json`. It runs the base-branch version of the
workflow, the script, and the list, so a Pull Request cannot edit the check
that judges it. The one exception, additions to `.github/e2e-specs.txt`, is in
[Testing](testing.md#e2e-specs). The owner merges such a Pull Request with the
`Protect main` ruleset bypass after confirming `verify` is green.

## Vercel

- `vercel.json` pins serverless functions to `dub1` (Dublin), next to the
  Supabase database in `eu-west-1`; a query from another region pays a
  cross-Atlantic round trip.
- The project is on the Hobby plan. Its monthly Fluid Active CPU quota (4 h)
  covers every function, production included; exceeding it pauses every
  function for 30 days. Test bursts exhaust it, which is why automated tests
  run off Vercel ([Testing](testing.md#where-tests-run)).

## When A Protected Operation Blocks The Task

Stop and report:

- which operation is needed and on which system;
- why the task needs it;
- what can be completed inside the rules without it.

Then wait for the owner's command. Finish the rest of the task that does not
depend on it.
