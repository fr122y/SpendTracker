# Change Flow

Read this when starting a non-trivial change: it covers scope, context, the
plan, and the OpenSpec sequence.

## Scope

Out of scope for a change: neighboring bugs, renames, unrelated formatting,
dependency updates, and abstractions for later needs. Commit meaningful
changes as you go unless the owner asks for work in progress.

## Context Before Changes

Before changing existing behavior, read the nearby code, its tests, and the
targeted history of the affected paths:

```bash
git log --oneline -- <path>
git log -p -- <path>
git blame <file>
```

A commit's `Change:` trailer leads to the OpenSpec proposal that explains why
the code exists; see [Trailers](change-request.md#trailers). Check history
before removing an unusual condition or workaround, simplifying error
handling, or changing auth, caching, or the server/client boundary.

## Plan

For non-trivial work, write a short plan before editing: expected behavior,
affected parts, verification, main risks, and what is out of scope. Keep it
proportional to the task.

## Minimal Change

Make the smallest change that fully solves the task. A complete fix keeps
types and errors honest (no `any`, assertions, or suppressions added to make
checks pass), reuses an existing shared helper instead of copying code, and
carries the regression test that [Testing](testing.md) asks for.

## Architecture Boundaries

A change to a public API, the data schema, a production dependency, auth
semantics, or layer responsibilities is stated in the Pull Request with its
reason, alternatives, and rollout consequences. Record an ADR in
`docs/decisions/` (next free number, format of
[0001](../decisions/0001-record-decisions.md)) only when the decision is
durable and architectural; ordinary implementation choices get none.

## OpenSpec Sequence

The vault task register owns tasks, their status, and next steps. An OpenSpec
change describes one scoped piece of work; its `tasks.md` is that change's
checklist, not a copy of the backlog.

1. A change that alters observable behavior, an API, a schema, security, or
   architecture starts with `$openspec-propose`: proposal, design when needed,
   spec delta, and tasks.
2. Substantive work that leaves requirements unchanged still gets a change,
   with `skip_specs: true` in its `.openspec.yaml` and no spec delta. Typo,
   formatting, and mechanical fixes need no change.
3. Implement with `$openspec-apply-change`, keeping the spec delta aligned
   with the behavior and tests.
4. After the Pull Request is merged and its checks are confirmed, archive the
   change with `$openspec-archive-change` in a separate follow-up Pull Request.

Every commit of the work, the archive commit included, names the change in
its `Change:` trailer; see [Trailers](change-request.md#trailers).

The generated skills in `.agents/skills/openspec-*/` call the project-local
CLI as `npx --no-install openspec`. After `openspec init` or a skill
regeneration, review the generated diff and reapply that prefix to the CLI
calls; keep the files otherwise intact and do not install the CLI globally.

## Before Reporting Ready

- `git diff main...HEAD --stat` lists only files of this task.
- The spec delta, ADRs, and `docs/context/OPEN_QUESTIONS.md` reflect the
  change where it affects them.
- No debug code, temporary files, or commented-out code remain.
