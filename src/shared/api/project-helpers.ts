import { and, eq } from 'drizzle-orm'

import { db, expenses, projects } from '@/shared/db'
import { rublesToKopecks } from '@/shared/lib/allocation'

import type { MoneyOperationType } from '@/shared/types'

export const PROJECT_RETURN_EXCEEDS_CASH_ERROR =
  'Project return exceeds cash on hand'

/**
 * The project is not the user's or no longer exists. `addExpense` turns it
 * into `{ status: 'project_not_found' }`, because Production strips the
 * message of an error thrown by a Server Action.
 */
export class ProjectNotFoundError extends Error {
  constructor() {
    super('Project not found')
    this.name = 'ProjectNotFoundError'
  }
}

type ProjectTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

interface ProjectCashOperation {
  id: string
  amount: number
  operationType: MoneyOperationType | string | null
}

/**
 * Effect of one operation on the project's cash on hand: a withdrawal adds
 * money to the user's hands, a return takes it back to the project.
 */
export function getProjectCashEffect(
  operationType: MoneyOperationType | string | null | undefined,
  amount: number
): number {
  if (operationType === 'project_withdrawal') return amount
  if (operationType === 'project_return') return -amount
  return 0
}

export function isProjectCashOperation(
  operationType: MoneyOperationType | string | null | undefined
): boolean {
  return (
    operationType === 'project_withdrawal' || operationType === 'project_return'
  )
}

/** A signed ruble amount as integer kopecks, so sums of amounts are exact. */
function toSignedKopecks(rubles: number): number {
  return Math.sign(rubles) * rublesToKopecks(Math.abs(rubles))
}

function getProjectCashBalanceKopecks(
  operations: ProjectCashOperation[],
  excludeExpenseId?: string
): number {
  return operations.reduce(
    (sum, operation) =>
      operation.id === excludeExpenseId
        ? sum
        : sum +
          toSignedKopecks(
            getProjectCashEffect(operation.operationType, operation.amount)
          ),
    0
  )
}

/**
 * Cash on hand in rubles. It is summed in integer kopecks: adding ruble
 * floats drifts (0.7 + 0.1 is 0.7999…), and the drift would reject a return
 * of exactly the whole cash on hand.
 */
export function getProjectCashBalance(
  operations: ProjectCashOperation[],
  excludeExpenseId?: string
): number {
  return getProjectCashBalanceKopecks(operations, excludeExpenseId) / 100
}

async function lockOwnedProject(
  transaction: ProjectTransaction,
  { userId, projectId }: { userId: string; projectId: string },
  strength: 'share' | 'update'
): Promise<void> {
  const [project] = await transaction
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .for(strength)

  if (!project) {
    throw new ProjectNotFoundError()
  }
}

/**
 * Rejects a project that is not the user's or no longer exists. The share
 * lock keeps the project from being deleted until the transaction that links
 * an expense to it commits.
 */
export async function assertProjectOwned(
  transaction: ProjectTransaction,
  project: { userId: string; projectId: string }
): Promise<void> {
  await lockOwnedProject(transaction, project, 'share')
}

/**
 * Locks the user's project row and rejects a change that would make the
 * project's cash on hand (withdrawn minus returned) negative.
 */
export async function assertProjectCashCovers(
  transaction: ProjectTransaction,
  {
    userId,
    projectId,
    excludeExpenseId,
    delta,
  }: {
    userId: string
    projectId: string
    excludeExpenseId?: string
    delta: number
  }
): Promise<void> {
  await lockOwnedProject(transaction, { userId, projectId }, 'update')

  const operations = await transaction
    .select({
      id: expenses.id,
      amount: expenses.amount,
      operationType: expenses.operationType,
    })
    .from(expenses)
    .where(and(eq(expenses.projectId, projectId), eq(expenses.userId, userId)))

  if (
    getProjectCashBalanceKopecks(operations, excludeExpenseId) +
      toSignedKopecks(delta) <
    0
  ) {
    throw new Error(PROJECT_RETURN_EXCEEDS_CASH_ERROR)
  }
}
