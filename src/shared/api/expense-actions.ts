'use server'

import { and, asc, desc, eq, inArray, isNull, or } from 'drizzle-orm'

import { auth } from '@/shared/auth'
import {
  db,
  categories,
  expenses,
  sharedBudgetMembers,
  sharedBudgets,
  users,
} from '@/shared/db'
import {
  isValidMoneyAmount,
  normalizeMoneyAmount,
} from '@/shared/lib/money-amount'
import { assertExpenseDescriptionLength } from '@/shared/lib/text-limits'

import { deleteExpenseForUser } from './expense-delete'
import {
  assertCanUsePocket,
  assertValidOperationAmount,
  assertValidOperationDate,
  POCKET_TRANSFER_CATEGORY,
  POCKET_TRANSFER_EMOJI,
} from './pocket-helpers'
import {
  assertProjectCashCovers,
  assertProjectOwned,
  getProjectCashEffect,
  isProjectCashOperation,
  ProjectNotFoundError,
} from './project-helpers'
import {
  assertCanManageSharedBudgetExpense,
  assertCanUseSharedBudget,
  getSharedCategoryForExpense,
} from './shared-budget-access'
import { isUnsavedRecordId } from './unsaved-record'

import type { DeleteExpenseResult } from './expense-delete'
import type {
  AddExpenseInput,
  Expense,
  MoneyOperationType,
} from '@/shared/types'

const PROJECT_MONEY_CATEGORY = 'Проектные деньги'
const PROJECT_MONEY_EMOJI = '💼'
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MONEY_OPERATION_TYPES: readonly string[] = [
  'expense',
  'project_withdrawal',
  'project_return',
  'pocket_transfer',
] satisfies readonly MoneyOperationType[]

/** The client is not trusted to send only the types the TypeScript union names. */
function assertKnownOperationType(operationType: unknown): void {
  if (
    typeof operationType !== 'string' ||
    !MONEY_OPERATION_TYPES.includes(operationType)
  ) {
    throw new Error('Unknown operation type')
  }
}

function resolveNewExpenseId(clientId: string | undefined): string {
  if (clientId === undefined) return crypto.randomUUID()
  if (!UUID_PATTERN.test(clientId)) {
    throw new Error('Expense id must be a UUID')
  }
  return clientId.toLowerCase()
}

/**
 * Whether an expense with this id is already stored for the user. Another
 * user's row with the same id is an error, never a silent success.
 */
async function isStoredExpenseReplay(
  id: string,
  userId: string
): Promise<boolean> {
  const [existing] = await db
    .select({ userId: expenses.userId })
    .from(expenses)
    .where(eq(expenses.id, id))
  if (!existing) return false
  if (existing.userId !== userId) {
    throw new Error('Expense id is already used')
  }
  return true
}

async function getUserId(): Promise<string> {
  const session = await auth()
  if (!session?.user?.id) {
    throw new Error('Unauthorized')
  }
  return session.user.id
}

export async function getExpenses(): Promise<Expense[]> {
  const userId = await getUserId()
  const memberships = await db
    .select({ sharedBudgetId: sharedBudgetMembers.sharedBudgetId })
    .from(sharedBudgetMembers)
    .where(eq(sharedBudgetMembers.userId, userId))
  const sharedBudgetIds = memberships.map((item) => item.sharedBudgetId)
  const personalExpenseScope = and(
    eq(expenses.userId, userId),
    isNull(expenses.sharedBudgetId)
  )
  const expenseScope =
    sharedBudgetIds.length > 0
      ? or(
          personalExpenseScope,
          inArray(expenses.sharedBudgetId, sharedBudgetIds)
        )
      : personalExpenseScope

  const rows = await db
    .select({
      id: expenses.id,
      authorUserId: expenses.userId,
      authorName: users.name,
      description: expenses.description,
      amount: expenses.amount,
      date: expenses.date,
      category: expenses.category,
      emoji: expenses.emoji,
      projectId: expenses.projectId,
      pocketId: expenses.pocketId,
      sharedBudgetId: expenses.sharedBudgetId,
      sharedBudgetCategoryId: expenses.sharedBudgetCategoryId,
      sharedBudgetName: sharedBudgets.name,
      operationType: expenses.operationType,
      createdAt: expenses.createdAt,
    })
    .from(expenses)
    .leftJoin(users, eq(expenses.userId, users.id))
    .leftJoin(sharedBudgets, eq(expenses.sharedBudgetId, sharedBudgets.id))
    .where(expenseScope)
    // The journal order (compareOperationsNewestFirst): without ORDER BY,
    // rows of one day come in physical order, which changes after an UPDATE.
    .orderBy(desc(expenses.date), desc(expenses.createdAt), asc(expenses.id))

  return rows.map((row) => ({
    ...row,
    projectId: row.projectId ?? undefined,
    pocketId: row.pocketId ?? undefined,
    sharedBudgetId: row.sharedBudgetId ?? undefined,
    sharedBudgetCategoryId: row.sharedBudgetCategoryId ?? undefined,
    authorName: row.authorName ?? undefined,
    sharedBudgetName: row.sharedBudgetName ?? undefined,
    operationType: row.operationType as Expense['operationType'],
    createdAt: row.createdAt.toISOString(),
  }))
}

/**
 * The operation names a project that is not the user's or no longer exists,
 * for example one deleted in another tab. Nothing is stored.
 */
export interface ProjectNotFoundResult {
  status: 'project_not_found'
}

export type AddExpenseResult = Expense | ProjectNotFoundResult

export async function addExpense(
  input: AddExpenseInput
): Promise<AddExpenseResult> {
  const userId = await getUserId()
  const data = { ...input, amount: normalizeMoneyAmount(input.amount) }
  assertValidOperationAmount(data.amount)
  assertValidOperationDate(data.date)
  if (!data.description.trim()) {
    throw new Error('Operation comment is required')
  }
  assertExpenseDescriptionLength(data.description)
  const id = resolveNewExpenseId(data.id)
  const operationType = data.operationType ?? 'expense'
  assertKnownOperationType(operationType)
  if (data.sharedBudgetCategoryId && !data.sharedBudgetId) {
    throw new Error('Shared category requires a shared budget')
  }
  const isProjectMovement =
    operationType === 'project_withdrawal' || operationType === 'project_return'
  const isPocketTransfer = operationType === 'pocket_transfer'
  const isSharedExpense = Boolean(data.sharedBudgetId)

  if (isProjectMovement && !data.projectId) {
    throw new Error('Project operation requires projectId')
  }

  if (isPocketTransfer && !data.pocketId) {
    throw new Error('Pocket transfer requires pocketId')
  }

  if (
    data.pocketId &&
    (data.projectId || data.sharedBudgetId || isProjectMovement)
  ) {
    throw new Error(
      'Pocket operations cannot be linked to projects or shared budgets'
    )
  }

  if (isSharedExpense && (data.projectId || isProjectMovement)) {
    throw new Error('Shared expenses cannot be linked to project operations')
  }

  if (data.sharedBudgetId) {
    await assertCanUseSharedBudget(data.sharedBudgetId, userId)
  }

  if (data.pocketId) {
    await assertCanUsePocket(data.pocketId, userId)
  }

  if (isSharedExpense && !data.sharedBudgetCategoryId) {
    throw new Error('Shared expenses require a shared category')
  }

  const sharedCategory =
    isSharedExpense && data.sharedBudgetId && data.sharedBudgetCategoryId
      ? await getSharedCategoryForExpense(
          data.sharedBudgetId,
          data.sharedBudgetCategoryId,
          userId
        )
      : undefined

  let pocketCategory: { name: string; emoji: string } | undefined
  if (data.pocketId && !isPocketTransfer) {
    if (!data.category?.trim()) {
      throw new Error('Pocket purchases require a category')
    }
    const [category] = await db
      .select({ name: categories.name, emoji: categories.emoji })
      .from(categories)
      .where(
        and(eq(categories.userId, userId), eq(categories.name, data.category))
      )
    if (!category) {
      throw new Error('Pocket purchase category not found')
    }
    pocketCategory = category
  }

  if (
    !isProjectMovement &&
    !isPocketTransfer &&
    (!data.category?.trim() || !data.emoji?.trim())
  ) {
    throw new Error('Expense category and emoji are required')
  }

  const category = isPocketTransfer
    ? POCKET_TRANSFER_CATEGORY
    : (sharedCategory?.name ?? pocketCategory?.name ?? data.category!)
  const emoji = isPocketTransfer
    ? POCKET_TRANSFER_EMOJI
    : (sharedCategory?.emoji ?? pocketCategory?.emoji ?? data.emoji!)

  const values = {
    id,
    userId,
    description: data.description,
    amount: data.amount,
    date: data.date,
    category: isProjectMovement ? PROJECT_MONEY_CATEGORY : category,
    emoji: isProjectMovement ? PROJECT_MONEY_EMOJI : emoji,
    projectId: data.projectId ?? null,
    pocketId: data.pocketId ?? null,
    sharedBudgetId: data.sharedBudgetId ?? null,
    sharedBudgetCategoryId: data.sharedBudgetCategoryId ?? null,
    operationType,
  }

  const result: Expense = {
    ...data,
    id,
    category: isProjectMovement ? PROJECT_MONEY_CATEGORY : category,
    emoji: isProjectMovement ? PROJECT_MONEY_EMOJI : emoji,
    sharedBudgetId: data.sharedBudgetId,
    sharedBudgetCategoryId: data.sharedBudgetCategoryId,
    authorUserId: userId,
    operationType,
  }

  // A retried submit reuses the client id: answer with success without a
  // second row or a second project cash check.
  if (data.id !== undefined && (await isStoredExpenseReplay(id, userId))) {
    return result
  }

  let inserted: Array<{ id: string }>
  if (typeof data.projectId === 'string') {
    const projectId = data.projectId
    try {
      inserted = await db.transaction(async (transaction) => {
        if (isProjectMovement) {
          await assertProjectCashCovers(transaction, {
            userId,
            projectId,
            delta: getProjectCashEffect(operationType, data.amount),
          })
        } else {
          await assertProjectOwned(transaction, { userId, projectId })
        }
        return transaction
          .insert(expenses)
          .values(values)
          .onConflictDoNothing({ target: expenses.id })
          .returning({ id: expenses.id })
      })
    } catch (error) {
      if (error instanceof ProjectNotFoundError) {
        return { status: 'project_not_found' }
      }
      throw error
    }
  } else {
    inserted = await db
      .insert(expenses)
      .values(values)
      .onConflictDoNothing({ target: expenses.id })
      .returning({ id: expenses.id })
  }

  // A concurrent request with the same id won the insert.
  if (inserted.length === 0 && !(await isStoredExpenseReplay(id, userId))) {
    throw new Error('Expense could not be created')
  }

  return result
}

export type { DeleteExpenseResult } from './expense-delete'

/**
 * Options of `deleteExpense`. `ownerId` names the user the page made the
 * delete for; it can only refuse, never grant: the session user is still the
 * one checked against the record.
 */
export interface DeleteExpenseOptions {
  ownerId?: string | null
}

/**
 * `owner_mismatch`: the session belongs to another user than `ownerId`;
 * `unauthorized`: no session while `ownerId` was given. Nothing is deleted in
 * either case, and the page keeps the delete for its owner's next sign-in.
 */
export type DeleteExpenseActionResult =
  | DeleteExpenseResult
  | { status: 'owner_mismatch' }
  | { status: 'unauthorized' }

export async function deleteExpense(
  id: string,
  options: DeleteExpenseOptions = {}
): Promise<DeleteExpenseActionResult> {
  const expectedOwner = options?.ownerId
  if (expectedOwner) {
    const session = await auth()
    const sessionUser = session?.user?.id
    if (!sessionUser) return { status: 'unauthorized' }
    if (sessionUser !== expectedOwner) return { status: 'owner_mismatch' }
  }
  const userId = await getUserId()
  if (isUnsavedRecordId(id)) return { status: 'deleted' }
  return deleteExpenseForUser(id, userId)
}

export async function updateExpense(
  id: string,
  input: Partial<Omit<Expense, 'id'>>
): Promise<void> {
  const userId = await getUserId()
  if (isUnsavedRecordId(id)) return
  if (input.operationType !== undefined) {
    assertKnownOperationType(input.operationType)
  }
  let data =
    input.amount === undefined
      ? input
      : { ...input, amount: normalizeMoneyAmount(input.amount) }
  const [existing] = await db
    .select({
      userId: expenses.userId,
      amount: expenses.amount,
      projectId: expenses.projectId,
      pocketId: expenses.pocketId,
      sharedBudgetId: expenses.sharedBudgetId,
      sharedBudgetCategoryId: expenses.sharedBudgetCategoryId,
      operationType: expenses.operationType,
      description: expenses.description,
    })
    .from(expenses)
    .where(eq(expenses.id, id))

  if (!existing) return

  if (existing.sharedBudgetId) {
    await assertCanManageSharedBudgetExpense(existing.sharedBudgetId, userId)
  } else if (existing.userId !== userId) {
    throw new Error('Expense not found')
  }

  if (existing.pocketId) {
    await assertCanUsePocket(existing.pocketId, userId)
  }

  if (
    data.sharedBudgetId !== undefined &&
    (data.sharedBudgetId ?? null) !== (existing.sharedBudgetId ?? null)
  ) {
    throw new Error('Expense budget scope cannot be changed')
  }

  if (
    data.sharedBudgetCategoryId !== undefined &&
    (data.sharedBudgetCategoryId ?? null) !==
      (existing.sharedBudgetCategoryId ?? null)
  ) {
    throw new Error('Expense shared category cannot be changed')
  }

  if (
    existing.sharedBudgetId &&
    (data.category !== undefined || data.emoji !== undefined)
  ) {
    throw new Error('Shared expense category metadata cannot be changed')
  }

  const nextOperationType = data.operationType ?? existing.operationType
  const nextProjectId =
    data.projectId !== undefined ? data.projectId : existing.projectId
  const nextSharedBudgetId = existing.sharedBudgetId

  if (
    existing.pocketId &&
    (data.pocketId !== undefined ||
      data.operationType !== undefined ||
      data.projectId !== undefined)
  ) {
    throw new Error('Pocket operation type and link cannot be changed')
  }

  if (
    data.pocketId !== undefined &&
    (data.pocketId ?? null) !== (existing.pocketId ?? null)
  ) {
    throw new Error('Expense pocket scope cannot be changed')
  }

  if (
    existing.pocketId &&
    (nextOperationType === 'pocket_transfer' ||
      existing.operationType === 'pocket_transfer')
  ) {
    if (data.category !== undefined || data.emoji !== undefined) {
      throw new Error('Pocket transfer category metadata cannot be changed')
    }
  }

  if (data.amount !== undefined) {
    if (
      existing.pocketId &&
      existing.operationType === 'pocket_transfer' &&
      isValidMoneyAmount(data.amount, { allowZero: true })
    ) {
      // A reduced transfer is the return event; zero represents a full return.
    } else {
      assertValidOperationAmount(data.amount)
    }
  }
  if (data.date !== undefined) assertValidOperationDate(data.date)
  if (data.description !== undefined && !data.description.trim()) {
    throw new Error('Operation comment is required')
  }
  if (data.description !== undefined) {
    assertExpenseDescriptionLength(data.description, existing.description)
  }

  if (
    nextSharedBudgetId &&
    (nextProjectId || nextOperationType !== 'expense')
  ) {
    throw new Error('Shared expenses cannot be linked to project operations')
  }

  if (data.operationType === 'pocket_transfer' && !existing.pocketId) {
    throw new Error('Pocket transfer requires an existing pocket link')
  }

  if (existing.pocketId && data.category !== undefined) {
    const [category] = await db
      .select({ name: categories.name, emoji: categories.emoji })
      .from(categories)
      .where(
        and(eq(categories.userId, userId), eq(categories.name, data.category))
      )
    if (!category) {
      throw new Error('Pocket purchase category not found')
    }
    data = { ...data, category: category.name, emoji: category.emoji }
  }

  const patch: Partial<{
    description: string
    amount: number
    date: string
    category: string
    emoji: string
    projectId: string | null
    sharedBudgetCategoryId: string | null
    operationType: Expense['operationType']
  }> = {}

  if (data.description !== undefined) patch.description = data.description
  if (data.amount !== undefined) patch.amount = data.amount
  if (data.date !== undefined) patch.date = data.date
  if (data.category !== undefined) patch.category = data.category
  if (data.emoji !== undefined) patch.emoji = data.emoji
  if (data.projectId !== undefined) patch.projectId = data.projectId ?? null
  if (data.operationType !== undefined) {
    if (data.operationType !== 'expense' && !nextProjectId) {
      throw new Error('Project operation requires projectId')
    }
    patch.operationType = data.operationType
  }

  if (Object.keys(patch).length === 0) return

  const nextAmount = data.amount !== undefined ? data.amount : existing.amount
  const affectsProjectCash =
    isProjectCashOperation(existing.operationType) ||
    isProjectCashOperation(nextOperationType)

  // A plain expense moved to another project: that project must be the
  // user's and still exist.
  const linkedProjectId =
    typeof data.projectId === 'string' && data.projectId !== existing.projectId
      ? data.projectId
      : null

  if (!affectsProjectCash && linkedProjectId !== null) {
    const projectId = linkedProjectId
    await db.transaction(async (transaction) => {
      await assertProjectOwned(transaction, { userId, projectId })
      await transaction.update(expenses).set(patch).where(eq(expenses.id, id))
    })
    return
  }

  if (!affectsProjectCash) {
    await db.update(expenses).set(patch).where(eq(expenses.id, id))
    return
  }

  // Lock every affected project in a stable order so concurrent edits of the
  // same projects cannot deadlock or both pass the cash-on-hand check.
  const affectedProjectIds = [
    ...new Set(
      [existing.projectId, nextProjectId].filter((value): value is string =>
        Boolean(value)
      )
    ),
  ].sort()

  await db.transaction(async (transaction) => {
    for (const projectId of affectedProjectIds) {
      await assertProjectCashCovers(transaction, {
        userId,
        projectId,
        excludeExpenseId: id,
        delta:
          projectId === nextProjectId
            ? getProjectCashEffect(nextOperationType, nextAmount)
            : 0,
      })
    }
    await transaction.update(expenses).set(patch).where(eq(expenses.id, id))
  })
}
