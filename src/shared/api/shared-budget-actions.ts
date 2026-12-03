'use server'

import { and, asc, eq, inArray } from 'drizzle-orm'

import { auth } from '@/shared/auth'
import {
  categories,
  db,
  sharedBudgetCategories,
  sharedBudgetMembers,
  sharedBudgets,
  sharedBudgetWeeklyLimits,
  users,
} from '@/shared/db'
import {
  isValidWeeklyLimitAmount,
  isWeekStartDate,
} from '@/shared/lib/finance-selectors'
import { normalizeMoneyAmount } from '@/shared/lib/money-amount'
import { assertSharedBudgetNameLength } from '@/shared/lib/text-limits'

import { requireActiveMembership, requireOwner } from './shared-budget-access'
import { isUnsavedRecordId } from './unsaved-record'

import type {
  CreateSharedBudgetInput,
  SharedBudget,
  SharedBudgetMember,
  SharedBudgetRole,
  SharedWeeklyLimitSetting,
} from '@/shared/types'

async function getUserId(): Promise<string> {
  const session = await auth()
  if (!session?.user?.id) {
    throw new Error('Unauthorized')
  }
  return session.user.id
}

function requireValidBudgetName(name: string): string {
  const trimmedName = name.trim()
  if (!trimmedName) {
    throw new Error('Shared budget name is required')
  }
  assertSharedBudgetNameLength(trimmedName)
  return trimmedName
}

/** The same week start rule as the personal weekly limit. */
function requireWeekStart(effectiveWeekStart: unknown): void {
  if (!isWeekStartDate(effectiveWeekStart)) {
    throw new Error(
      'Начало недели должно быть понедельником в формате ГГГГ-ММ-ДД'
    )
  }
}

function requireValidLimit(amount: number): void {
  if (!isValidWeeklyLimitAmount(amount)) {
    throw new Error('Лимит должен быть больше 0')
  }
}

function toIsoString(date: Date | null): string | undefined {
  return date ? date.toISOString() : undefined
}

async function getSharedBudgetForUser(
  sharedBudgetId: string,
  userId: string
): Promise<SharedBudget> {
  const budgets = await getSharedBudgetsForUser(userId, [sharedBudgetId])
  const budget = budgets[0]

  if (!budget) {
    throw new Error('Shared budget not found')
  }

  return budget
}

async function getSharedBudgetsForUser(
  userId: string,
  budgetIds?: string[]
): Promise<SharedBudget[]> {
  const whereClause =
    budgetIds && budgetIds.length > 0
      ? and(
          eq(sharedBudgetMembers.userId, userId),
          inArray(sharedBudgetMembers.sharedBudgetId, budgetIds)
        )
      : eq(sharedBudgetMembers.userId, userId)

  const budgetRows = await db
    .select({
      id: sharedBudgets.id,
      name: sharedBudgets.name,
      createdByUserId: sharedBudgets.createdByUserId,
      archivedAt: sharedBudgets.archivedAt,
      createdAt: sharedBudgets.createdAt,
      role: sharedBudgetMembers.role,
      isActive: sharedBudgetMembers.isActive,
    })
    .from(sharedBudgetMembers)
    .innerJoin(
      sharedBudgets,
      eq(sharedBudgetMembers.sharedBudgetId, sharedBudgets.id)
    )
    .where(whereClause)
    .orderBy(asc(sharedBudgets.createdAt))

  if (budgetRows.length === 0) {
    return []
  }

  const ids = budgetRows.map((budget) => budget.id)
  const memberRows = await db
    .select({
      sharedBudgetId: sharedBudgetMembers.sharedBudgetId,
      userId: users.id,
      name: users.name,
      email: users.email,
      role: sharedBudgetMembers.role,
      isActive: sharedBudgetMembers.isActive,
      joinedAt: sharedBudgetMembers.joinedAt,
    })
    .from(sharedBudgetMembers)
    .innerJoin(users, eq(sharedBudgetMembers.userId, users.id))
    .where(inArray(sharedBudgetMembers.sharedBudgetId, ids))

  const limitRows = await db
    .select({
      sharedBudgetId: sharedBudgetWeeklyLimits.sharedBudgetId,
      effectiveWeekStart: sharedBudgetWeeklyLimits.effectiveWeekStart,
      amount: sharedBudgetWeeklyLimits.amount,
    })
    .from(sharedBudgetWeeklyLimits)
    .where(inArray(sharedBudgetWeeklyLimits.sharedBudgetId, ids))
    .orderBy(asc(sharedBudgetWeeklyLimits.effectiveWeekStart))

  const membersByBudgetId = new Map<string, SharedBudgetMember[]>()
  for (const member of memberRows) {
    const members = membersByBudgetId.get(member.sharedBudgetId) ?? []
    members.push({
      userId: member.userId,
      name: member.name ?? undefined,
      email: member.email ?? undefined,
      role: member.role as SharedBudgetRole,
      isActive: member.isActive,
      joinedAt: member.joinedAt.toISOString(),
    })
    membersByBudgetId.set(member.sharedBudgetId, members)
  }

  const limitsByBudgetId = new Map<string, SharedWeeklyLimitSetting[]>()
  for (const limit of limitRows) {
    const limits = limitsByBudgetId.get(limit.sharedBudgetId) ?? []
    limits.push({
      effectiveWeekStart: limit.effectiveWeekStart,
      amount: limit.amount,
    })
    limitsByBudgetId.set(limit.sharedBudgetId, limits)
  }

  return budgetRows.map((budget) => ({
    id: budget.id,
    name: budget.name,
    createdByUserId: budget.createdByUserId,
    archivedAt: toIsoString(budget.archivedAt),
    createdAt: budget.createdAt.toISOString(),
    role: budget.role as SharedBudgetRole,
    isActive: budget.isActive,
    members: membersByBudgetId.get(budget.id) ?? [],
    weeklyLimits: limitsByBudgetId.get(budget.id) ?? [],
  }))
}

export async function getSharedBudgets(): Promise<SharedBudget[]> {
  const userId = await getUserId()
  return getSharedBudgetsForUser(userId)
}

export async function createSharedBudget(
  rawInput: CreateSharedBudgetInput
): Promise<SharedBudget> {
  const userId = await getUserId()
  const input = {
    ...rawInput,
    initialWeeklyLimit: normalizeMoneyAmount(rawInput.initialWeeklyLimit),
  }
  const name = requireValidBudgetName(input.name)
  requireValidLimit(input.initialWeeklyLimit)
  requireWeekStart(input.effectiveWeekStart)

  const sharedBudgetId = crypto.randomUUID()
  const personalCategories = await db
    .select({
      name: categories.name,
      emoji: categories.emoji,
    })
    .from(categories)
    .where(eq(categories.userId, userId))

  await db.transaction(async (tx) => {
    await tx
      .update(sharedBudgetMembers)
      .set({ isActive: false })
      .where(eq(sharedBudgetMembers.userId, userId))

    await tx.insert(sharedBudgets).values({
      id: sharedBudgetId,
      name,
      createdByUserId: userId,
    })

    await tx.insert(sharedBudgetMembers).values({
      sharedBudgetId,
      userId,
      role: 'owner',
      isActive: true,
    })

    await tx.insert(sharedBudgetWeeklyLimits).values({
      id: crypto.randomUUID(),
      sharedBudgetId,
      effectiveWeekStart: input.effectiveWeekStart,
      amount: input.initialWeeklyLimit,
    })

    if (personalCategories.length > 0) {
      await tx.insert(sharedBudgetCategories).values(
        personalCategories.map((category) => ({
          id: crypto.randomUUID(),
          sharedBudgetId,
          name: category.name,
          emoji: category.emoji,
        }))
      )
    }
  })

  return getSharedBudgetForUser(sharedBudgetId, userId)
}

export async function archiveSharedBudget(
  sharedBudgetId: string
): Promise<void> {
  const userId = await getUserId()
  if (isUnsavedRecordId(sharedBudgetId)) return
  await requireOwner(sharedBudgetId, userId)

  await db.transaction(async (tx) => {
    await tx
      .update(sharedBudgets)
      .set({ archivedAt: new Date() })
      .where(eq(sharedBudgets.id, sharedBudgetId))

    await tx
      .update(sharedBudgetMembers)
      .set({ isActive: false })
      .where(eq(sharedBudgetMembers.sharedBudgetId, sharedBudgetId))
  })
}

export async function setActiveSharedBudget(
  sharedBudgetId: string
): Promise<void> {
  const userId = await getUserId()
  if (isUnsavedRecordId(sharedBudgetId)) return
  await requireActiveMembership(sharedBudgetId, userId)

  await db.transaction(async (tx) => {
    await tx
      .update(sharedBudgetMembers)
      .set({ isActive: false })
      .where(eq(sharedBudgetMembers.userId, userId))

    await tx
      .update(sharedBudgetMembers)
      .set({ isActive: true })
      .where(
        and(
          eq(sharedBudgetMembers.sharedBudgetId, sharedBudgetId),
          eq(sharedBudgetMembers.userId, userId)
        )
      )
  })
}

export async function setSharedWeeklyLimitForWeek(
  sharedBudgetId: string,
  effectiveWeekStart: string,
  rawAmount: number
): Promise<void> {
  const userId = await getUserId()
  if (isUnsavedRecordId(sharedBudgetId)) return
  const amount = normalizeMoneyAmount(rawAmount)
  requireValidLimit(amount)
  requireWeekStart(effectiveWeekStart)
  await requireActiveMembership(sharedBudgetId, userId)

  await db
    .insert(sharedBudgetWeeklyLimits)
    .values({
      id: crypto.randomUUID(),
      sharedBudgetId,
      effectiveWeekStart,
      amount,
    })
    .onConflictDoUpdate({
      target: [
        sharedBudgetWeeklyLimits.sharedBudgetId,
        sharedBudgetWeeklyLimits.effectiveWeekStart,
      ],
      set: { amount },
    })
}
