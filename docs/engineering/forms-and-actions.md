# Forms and Actions

Read this before writing a form or a Server Action, or sending an email.

Optimistic mutations, `temp-` ids on the client, and `resolveId` belong to
[State and data](state-and-data.md); this guide covers the server side of a
write and the form around it.

## Start of a Server Action

Each actions file in `src/shared/api/` has its own private `getUserId()`: it
calls `auth()` and throws `Error('Unauthorized')` when the session has no
user. It is a copy per file, not a shared helper; a new actions file copies
the same function. An action that acts for a signed-in user calls it first:

1. `const userId = await getUserId()` — before any read or write.
2. `isUnsavedRecordId(id)` (`src/shared/api/unsaved-record.ts`) for every
   record id argument. A `temp-` id names no stored row, so the action
   answers without an error and changes nothing: a read returns an empty
   result, a delete or archive does nothing, a write returns `null` or
   `{ status: 'unsaved_record' }` (`UnsavedRecordResult`). A thrown error
   would reach the client as an HTTP 500.
3. Validate the input (amounts and dates: [Money and dates](money-and-dates.md)).
4. Write, under a row lock when the rule spans rows.

`auth-actions.ts` has no `getUserId()`: sign-in, registration, and password
reset run without a session. `getSharedBudgetInvitePreview`
(`shared-budget-invite-actions.ts`) is the public preview of an invite by
token and runs without a session too. `deleteExpense` with an `ownerId` checks the
session itself first and returns `unauthorized` or `owner_mismatch`, so a
delete deferred across sign-out reaches only its owner.

## Result shape

- An expected business outcome is a returned `{ status: ... }` object, typed
  as a union, so the client can explain it: `name_conflict` from
  `createPocket`, `renamePocket`, `restorePocket`; `project_cash_negative`
  from `deleteExpense` (`expense-actions.ts`, produced by
  `deleteExpenseForUser` in `expense-delete.ts`); `project_not_found` from
  `addExpense` for a project deleted elsewhere (`ProjectNotFoundError` from
  `project-helpers.ts`, caught around the insert); invite acceptance states.
- Production replaces the message of an error thrown by a Server Action, so
  the client cannot tell causes apart by `error.message`. A cause the user
  must see comes back as a status; the mutation hook turns it into a typed
  client error (`PocketNameConflictError`, `ProjectCashNegativeError`,
  `ProjectNotFoundError` in `src/entities/expense/model/queries.ts`).
- A missing session and invalid input throw. Forms never send invalid input,
  so a throw there means a bug or a forged call.

## Repeated submits

The forms of the dashboard features (add expense, pockets, projects,
categories) wrap their submit in `useSubmitLock()`
(`src/shared/lib/hooks/use-submit-lock.ts`); a new form that creates or
changes a record does the same. The lock lives in a ref, so a second click
that lands before React re-renders is ignored; a `disabled` flag read from
state does not catch it. The edit-expense dialog, the auth forms, and the
account forms have no lock.

The server side is the client UUID: `addExpense` accepts an optional `id`.
A repeat with the same id stores nothing new and returns the operation
(`onConflictDoNothing` plus `isStoredExpenseReplay`); the same id on another
user's row throws `Expense id is already used`. `pocket-operation-form.tsx`
keeps one id in a ref across retries of the same operation; `expense-form.tsx`
creates a new id per submit.

## Drafts

`useFormDraft(formKey, field, initial, { input? })`
(`src/shared/lib/hooks/use-form-draft.ts`) is `useState` that survives a
remount on rotation or a layout switch. Drafts live in memory under
`<formKey>:<field>`. Pass `input: true` for typed text: it feeds
`hasUnsavedFormInput()`, which drives the leave-page warning in
`src/providers/unsaved-changes-guard.tsx`. Before a form clears itself on
submit, call `holdSubmittedDraft(formKey)` and call the function it returns
once the save succeeds; until then the submitted values can return to the
form after a re-login.

## Failed requests and session expiry

The rollback toast in a mutation `onError` is part of the mutation pattern in
[State and data](state-and-data.md). It and every other failed request go
through `handleRequestFailure(onOther?)` (`src/shared/lib/session-expiry.ts`):
when
the session is gone, drafts are saved to `sessionStorage`, the user sees
«Сессия истекла — войдите снова» and lands on
`/login?callbackUrl=…&reason=session-expired`; otherwise `onOther` runs.
Query errors go through the same function from `src/shared/api/query-client.ts`.
A form that reports errors itself calls `handleRequestFailure` with its own
`onOther`.

## Pocket names

Forms and pocket actions compare names with `src/shared/lib/pocket-name.ts`
(`getPocketNameKey`, `findPocketNameConflict`): trimmed, case-insensitive.
Use it on both sides so the form and the server agree.

## Account email

Every account email goes through `enqueueAccountEmail`
(`src/shared/lib/account-email-outbox.ts`). The outbox row carries a typed
`type`, text and HTML bodies, and an `idempotencyKey` (for example
`auth.verify_email:<userId>:<tokenHash>`), so a retry never sends twice.
Build the bodies with `src/shared/lib/account-email-templates.ts`.

`processAccountEmailOutbox` sends the queued rows through `sendAccountEmail`
(Resend), skips suppressed addresses, and retries. It runs from the daily
Vercel cron `src/app/api/cron/account-email-outbox/route.ts` (guarded by
`CRON_SECRET`) and, right after an enqueue, from `after()` in
`auth-actions.ts`. `sendAccountEmail` is the outbox's transport: call
`enqueueAccountEmail` from actions, never `sendAccountEmail` or Resend.

The email modules are server-only and import directly by path, outside the
`@/shared/lib` barrel; see [Architecture](architecture.md).
