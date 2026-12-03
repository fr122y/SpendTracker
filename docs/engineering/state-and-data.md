# State And Data

Read this before writing a query or mutation hook, an optimistic update, or
Reatom code.

## Where State Lives

- Data stored in the database lives in TanStack Query. Hooks live in
  `src/entities/<entity>/model/queries.ts`; the one feature that owns its data,
  the dashboard layout, keeps them in
  `src/features/layout-editor/model/queries.ts`. The `queryFn` and `mutationFn`
  call
  Server Actions from `@/shared/api`, and every key comes from `queryKeys` in
  `src/shared/api/query-keys.ts`.
- Global client state that is not in the database (selected date, layout edit
  mode, calculator) lives in Reatom. Use Reatom instead of React Context for
  app state.
- Query defaults are in `src/shared/api/query-client.ts`: queries refetch on
  focus and reconnect only while no mutation is pending, so a refetch never
  overwrites an optimistic update.

## Hook Naming

- A new entity exports query and mutation hooks: `use<Things>` for a read
  (`usePockets`), `use<Verb><Thing>` for a mutation (`useCreatePocket`,
  `useSetPocketMonthBudget`). Shared-budget variants take the budget id
  (`useSharedKeywordMappings(sharedBudgetId)`).
- `use<Entity>Store` hooks (`useExpenseStore`, `useSettingsStore`,
  `useProjectStore`, `useLayoutStore` and others) are existing compatibility
  adapters over the query hooks. Keep them working; add no new
  `use<Entity>Store` hooks.
- `useSessionStore` in `src/entities/session/model/store.ts` is the one
  `use<Entity>Store` hook backed by Reatom (selected date, no persistence).
  Other Reatom state lives next to its feature:
  `src/features/layout-editor/model/edit-mode-store.ts` (`useEditMode`) and
  `src/features/calculator/model/calculator-store.ts`. Put new client state in
  a store of the slice that owns it, not in the session store.

## Optimistic Mutations

Every user-visible mutation is optimistic. Follow `useCreatePocket` and
`useRenamePocket` in `src/entities/pocket/model/queries.ts`:

- `onMutate`: `cancelQueries`, save the previous cache, write the optimistic
  value, return the previous value as context.
- `onError`: restore the previous cache and call `showMutationRollbackToast()`
  from `@/shared/lib`; skip the toast for an expected business error the form
  shows itself (for example a name conflict).
- `onSettled`: `invalidateQueries` for every key the change touches.

## Pending Ids

An optimistic record exists on the client before the server stores it. Use
`src/shared/lib/pending-ids.ts` so no request ever carries a temporary
`temp-` id or overtakes the insert:

- Create: give the record `createTempId()`, call `trackPendingId(tempId)` in
  `onMutate`; in `onSuccess` swap the id with `replaceRecordId` and call
  `pending.resolve(storedId)`; in `onError` call `pending.reject()`.
- Any later operation on a record, or a payload that refers to one: pass the
  id through `await resolveId(id)` (or `resolveIdFields` for several fields)
  inside `mutationFn`.
- When the awaited create failed, `resolveId` throws `PendingIdLostError`; in
  `onError` return early on `isPendingIdLostError(error)`, because the create
  already rolled the record back.

## Reatom

The project uses Reatom v1000 (`@reatom/core`, `@reatom/react`). v1000 has no
explicit context argument (`ctx`); context is implicit. Most published
examples show the v3/v4 API, so check the current API through context7 or
https://v1000.reatom.dev before writing Reatom code.

| Obsolete (v3/v4)              | Replacement (v1000)             |
| ----------------------------- | ------------------------------- |
| `ctx.spy(atom)`               | `atom()` inside reactive scope  |
| `ctx.get(atom)`               | `peek(atom)`                    |
| `atom(ctx, newState)`         | `atom.set(newState)`            |
| `ctx.schedule(() => promise)` | `wrap(promise)`                 |
| `reatomAsync(ctx => ...)`     | `action(async () => { ... })`   |
| `createCtx()`                 | `context.start(fn)` (SSR/tests) |

- `ReatomProvider` in `src/shared/lib/reatom/provider.tsx` starts one context
  per mounted app with `context.start()`.
- Persist an atom to `localStorage` with `reatomPersistWebStorage` from
  `@reatom/core`, as `src/features/calculator/model/calculator-store.ts` does
  (key `smartspend-calculator-v1`), instead of syncing storage in a
  `useEffect`. A component that reads such an atom during
  render loads with `ssr: false`; see
  [Architecture](architecture.md#client-only-ui).
- Reatom state does not call Server Actions: a write to the database goes
  through a TanStack Query mutation, even when it starts from a Reatom-driven
  UI.
