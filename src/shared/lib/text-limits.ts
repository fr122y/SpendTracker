/**
 * Length limits for user-entered text that the dashboard renders in narrow
 * rows and tiles. Lengths are JavaScript string lengths (UTF-16 code units),
 * the same unit the HTML `maxLength` attribute counts, so the field and the
 * server agree. The database has no matching constraint: rows saved before
 * the limit keep their text and are truncated only on screen.
 */
export const EXPENSE_DESCRIPTION_MAX_LENGTH = 200
export const CATEGORY_NAME_MAX_LENGTH = 40
export const PROJECT_NAME_MAX_LENGTH = 80
export const SHARED_BUDGET_NAME_MAX_LENGTH = 80
/** Income allocation category (bucket) label; checked as typed, untrimmed. */
export const BUCKET_LABEL_MAX_LENGTH = 100

export const EXPENSE_DESCRIPTION_TOO_LONG_MESSAGE = `Комментарий не длиннее ${EXPENSE_DESCRIPTION_MAX_LENGTH} символов`
export const CATEGORY_NAME_TOO_LONG_MESSAGE = `Название категории не длиннее ${CATEGORY_NAME_MAX_LENGTH} символов`
export const PROJECT_NAME_TOO_LONG_MESSAGE = `Название проекта не длиннее ${PROJECT_NAME_MAX_LENGTH} символов`
export const SHARED_BUDGET_NAME_TOO_LONG_MESSAGE = `Название общего бюджета не длиннее ${SHARED_BUDGET_NAME_MAX_LENGTH} символов`

export function isExpenseDescriptionTooLong(description: string): boolean {
  return description.trim().length > EXPENSE_DESCRIPTION_MAX_LENGTH
}

export function isCategoryNameTooLong(name: string): boolean {
  return name.trim().length > CATEGORY_NAME_MAX_LENGTH
}

/**
 * Throws when a new or changed description exceeds the limit. `previous` is
 * the stored text of an edited row: an unchanged legacy description longer
 * than the limit is accepted, so editing other fields still works.
 */
export function assertExpenseDescriptionLength(
  description: string,
  previous?: string
): void {
  if (previous !== undefined && description.trim() === previous.trim()) return
  if (isExpenseDescriptionTooLong(description)) {
    throw new Error(EXPENSE_DESCRIPTION_TOO_LONG_MESSAGE)
  }
}

/** The same rule as {@link assertExpenseDescriptionLength} for categories. */
export function assertCategoryNameLength(
  name: string,
  previous?: string
): void {
  if (previous !== undefined && name.trim() === previous.trim()) return
  if (isCategoryNameTooLong(name)) {
    throw new Error(CATEGORY_NAME_TOO_LONG_MESSAGE)
  }
}

export function isProjectNameTooLong(name: string): boolean {
  return name.trim().length > PROJECT_NAME_MAX_LENGTH
}

/** Throws when a new project name exceeds the limit. */
export function assertProjectNameLength(name: string): void {
  if (isProjectNameTooLong(name)) {
    throw new Error(PROJECT_NAME_TOO_LONG_MESSAGE)
  }
}

export function isSharedBudgetNameTooLong(name: string): boolean {
  return name.trim().length > SHARED_BUDGET_NAME_MAX_LENGTH
}

/** Throws when a new shared budget name exceeds the limit. */
export function assertSharedBudgetNameLength(name: string): void {
  if (isSharedBudgetNameTooLong(name)) {
    throw new Error(SHARED_BUDGET_NAME_TOO_LONG_MESSAGE)
  }
}

/**
 * Field-level message: shown when the text is over the limit and differs from
 * the stored value, or when typing reached the limit.
 */
export function getTextLimitMessage(
  value: string,
  limit: number,
  tooLongMessage: string,
  previous?: string
): string | undefined {
  const changed = previous === undefined || value.trim() !== previous.trim()
  if (changed && value.trim().length > limit) return tooLongMessage
  if (value.length === limit) return `Достигнут лимит: ${limit} символов`
  return undefined
}
