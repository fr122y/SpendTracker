# Money and Dates

Read this when code parses, stores, rounds, or displays an amount or a date.

## Amounts

An amount is rubles with kopecks as a JS `number` with at most two decimals:
`1500.5` is 1 500,50 ₽. It is not kopecks and not a minor unit. Columns use
the `money()` helper in `src/shared/db/schema.ts`, `numeric(12,2)` in
`mode: 'number'`; a new money column uses it too.

The ruble helpers live in `src/shared/lib/money-amount.ts`:

- Input: `parseAmountInput(raw, { allowZero?, max? })` turns what the user
  typed into a value rounded to kopecks or a Russian error. Spaces and NBSP
  are thousands separators, `,` or `.` is the decimal separator, and
  `+ - * / ( )` expressions are evaluated. Any leftover character makes the
  whole input invalid: there is no partial parse.
- Server: `normalizeMoneyAmount(value)` rounds to kopecks, then
  `isValidMoneyAmount(value, { allowZero?, max? })` accepts a finite amount in
  `(0, MAX_MONEY_AMOUNT]`. Rounding first makes the server store what the form
  parser would. `MAX_MONEY_AMOUNT` is 100 000 000 for forms and actions alike.
- Rounding: `roundToKopecks`.
- Display: `formatMoney` (`1 234 ₽`, `350,50 ₽`) and `formatMoneyNumber`;
  `formatAmountInput` for an editable field (`1500,50`, no thousands
  separator). The calculator (`features/calculator/lib/expression.ts`) keeps
  its own rounding and formatting of results.

## Income allocation in kopecks

`src/shared/lib/allocation.ts` is the one place with integer kopecks:
`rublesToKopecks`, `calculateAllocation`, `getBucketAmountKopecks`,
`formatKopecks`, `formatEditableKopecks`. Splitting income by percentages in
floating rubles loses kopecks, so the split runs on integers. A bucket stores
its percentage; the money is derived from income each time. A legacy bucket
saved by amount (`basis: 'amount'`, `amountKopecks`) is converted to a
percentage when its list is next saved (`bucket-actions.ts`).

## Calendar dates

A calendar date (expense `date`, `effectiveWeekStart` of weekly limits) is a
`text` column holding `YYYY-MM-DD`. String comparison orders such dates, and
`getEffectiveWeeklyLimit` relies on it.

- From a `Date` to a string: `formatDate(date)` from `@/shared/lib`
  (`finance-selectors.ts`). It reads local year, month, and day, so the
  user's selected day is the day stored. Forms pass
  `formatDate(selectedDate)`.
- Server validation: `assertValidOperationDate` (`pocket-helpers.ts`, used by
  expense actions) checks the format and that the date exists;
  `isWeekStartDate` checks a Monday for weekly limits.
- A month is `YYYY-MM` text: `period` of pocket month budgets, with a
  database check on the format.
- Weeks run Monday to Sunday: `getWeekBoundaries(date)`. A weekly limit takes
  effect from its week onward; a later week uses the latest earlier record.
- The selected day (`selectedDateAtom` in `entities/session`) is a local
  `Date` at the start of the day.
- Payday: the setting is a day 1–31 (`isValidPaydayDay`);
  `getPaydayInMonth(day, year, month)` in `src/shared/lib/payday.ts` gives
  `min(day, daysInMonth)`, and weekends are not shifted.

## Time zone

The code assumes the browser's local zone; no `timeZone` option is passed
anywhere in `src`. Instants (`createdAt`, `expiresAt`, `archivedAt`) are
Postgres `timestamp` columns in `mode: 'date'`; `revokedSessions.expiresAt` and `rateLimitCounters.windowStart` are
the only `timestamptz` columns. Display uses `ru-RU` formatting.

Known limitation: several readers parse a stored date with
`new Date('YYYY-MM-DD')`, which is UTC midnight, and then read local fields
(`getMonthlyExpenses` in `finance-selectors.ts`, the daily chart, the weekly
budget labels), so west of Greenwich a date reads as the day before.
