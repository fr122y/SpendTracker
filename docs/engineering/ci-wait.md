# Waiting For CI

Read this when waiting for the checks of a Pull Request.

Wait for the `e2e` check of a Pull Request with:

```sh
npm run ci:wait -- <pr-number|sha> --rerun
```

The `--` is required: without it npm takes the flags for itself.

It polls the latest E2E run of the Pull Request's head commit through `gh`,
judges it by the steps of the three shard jobs `e2e-shard k/3` rather than the
run status, prints one line per state change, and stops at a final state or
after `--timeout` minutes (default 40). Options: `--once` checks once, `--json`
prints the final state as JSON (with a `shards` list), `--expected` sets the
minutes after which a running test step of any shard counts as stuck (default 8;
a shard's test step normally takes about 3 to 4 minutes, after about 2 to 3
minutes of install and `next build`; raise it for a run with `repeat_each`),
`--interval` sets the poll seconds (default 60), `--workflow` names another
workflow.

A second Pull Request's shards sit in `queued` until the first run's shards
finish, and a docs-only Pull Request shows `running` briefly and then `passed`;
[Testing](testing.md) explains the CI slots and shard skipping. After the shards
pass, the final `e2e` job may wait for a runner; the tool reports `running` for
up to 15 minutes before `stuck-after-pass`.

| State                  | Meaning                                                                                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `waiting-run`          | No run for the commit yet: GitHub has not started the E2E workflow for it.                                                                                       |
| `queued`               | No shard is testing and a shard has not started: it waits for a runner or for its CI slot queue `e2e-slot-<n>`.                                                  |
| `running`              | The job is in progress within the expected time.                                                                                                                 |
| `stuck-running`        | A shard's test step runs longer than `--expected`: likely a real hang.                                                                                           |
| `stuck-after-pass`     | Every step of every shard passed, but GitHub has not completed a shard job or the run 3 minutes later, or the final `e2e` job has not finished 15 minutes later. |
| `passed`               | The run succeeded.                                                                                                                                               |
| `failed`               | A step failed; the tool prints the step and the last 40 lines of its log.                                                                                        |
| `cancelled-in-queue`   | Cancelled before the job started, superseded in the concurrency group.                                                                                           |
| `cancelled-after-pass` | Cancelled although every step passed: GitHub did not register the completion and the job timeout cancelled it.                                                   |
| `cancelled`            | Cancelled during the tests, usually by the job timeout.                                                                                                          |

Exit codes: `0` passed, `1` failed or cancelled, `2` still `stuck-running` at
the timeout, `3` timeout in another state (or `--once` on an unfinished run),
`4` usage or `gh` error.

Never call a run hung from its status alone; check its steps first, or run the
tool. On `stuck-after-pass` the tests have already passed: continue other work,
such as the manual Preview check. GitHub refuses to cancel or rerun the run
until it closes it; with `--rerun` the tool reruns it as soon as it is closed,
and reruns a `cancelled-in-queue` run that has no newer run for the same commit.
If it lasts, check <https://www.githubstatus.com/>.
