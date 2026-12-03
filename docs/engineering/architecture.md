# Architecture

Read this before adding a slice, a widget, an API Route, or an import that
crosses a layer.

## Layers

`src/` follows Feature-Sliced Design. Imports go from higher to lower layers:
`app` and `_pages` -> `widgets` -> `features` -> `entities` -> `shared`.
`providers` wraps the app with client providers. Slices of one layer do not
import each other, so a page composes widgets, a widget composes features and
entities, and an entity that needs data from another entity gets it as props
from the widget above (the expense log resolves pocket names and passes them
to `entities/expense`).

ESLint does not check layers: `eslint.config.mjs` has no boundaries or
restricted-import rule. Check the direction of every new import yourself.

The code has three exceptions. Keep them as they are and add no new ones:

- `features/widget-registry` imports every dashboard widget from `@/widgets/*`
  to map a `WidgetId` to its component.
- `features/mobile-widget-accordion` imports `WIDGET_REGISTRY` from
  `@/features/widget-registry`.
- `entities/category` imports `@/entities/keyword-mapping` in
  `model/use-categorize.ts` to match descriptions to categories.

## Slices And Public API

A slice exposes its public API through `index.ts`; import a slice through its
alias root (`@/entities/pocket`), not its inner files. `shared` is a set of
segments, not slices: a deep path such as `@/shared/lib/pending-ids` is fine.

A module that only server code may load starts with `import 'server-only'`
(`shared/lib/account-email*.ts`, `shared/api/shared-budget-access.ts`,
`shared/auth/*`, `shared/db/client.ts`). Keep it out of the `@/shared/lib` and
`@/shared/api` barrels, because client components import them and the build
would pull server code into the client bundle. Import it by its full path.

## Adding A Widget

A dashboard widget is registered in four places; the registry test fails until
all of them agree:

1. Add the id to the `WidgetId` union in `src/shared/types/index.ts`.
2. Add it to `ALL_WIDGET_IDS` and to a column of `DEFAULT_LAYOUT` in
   `src/shared/lib/layout-config.ts`.
3. Add an entry (component, Russian title, `lucide-react` icon) to
   `WIDGET_REGISTRY` in `src/features/widget-registry/lib/registry.tsx`.
4. Add the id to `ALL_WIDGET_IDS` in
   `src/features/widget-registry/__tests__/widget-registry.test.tsx`.

The desktop grid and the mobile accordion both render from `WIDGET_REGISTRY`,
so no other wiring is needed.

## API Routes

Backend work goes through Server Actions; see
[Forms and actions](forms-and-actions.md). The app has four API Routes under
`src/app/api`, each for a caller that cannot use a Server Action:

- `auth/[...nextauth]` — the auth framework callbacks.
- `cron/account-email-outbox` — the Vercel cron that sends queued email.
- `webhooks/resend` — delivery events from the email provider.
- `expenses/flush-deletes` — the keepalive flush of deferred expense deletes
  on page hide ([ADR 0003](../decisions/0003-expense-delete-flush-route.md)).

A new API Route is an architecture change; see
[Change flow](change-flow.md#architecture-boundaries).

## Client-Only UI

UI that reads `localStorage` during render loads through `next/dynamic` with
`{ ssr: false }`, so the server never renders a state that differs from the
client. Follow `src/_pages/dashboard/dynamic.ts` and
`src/features/calculator/dynamic.ts`: a `dynamic.ts` file next to the slice
exports `<Component>Dynamic`, cast to the original component type.

## Drag And Drop

Drag and drop uses the native HTML5 API (`draggable`, `onDragStart`,
`onDragOver`, `onDrop`) as in the layout editor; add no drag-and-drop library.

## Naming

- Components are `PascalCase` (`ExpenseCard`); files and folders are
  `kebab-case` (`expense-card.tsx`).
- Entity hook names are set in [State and data](state-and-data.md#hook-naming).
