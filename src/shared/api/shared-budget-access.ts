import 'server-only'

import { and, eq, isNull } from 'drizzle-orm'

import {
  db,
  sharedBudgetCategories,
  sharedBudgetMembers,
  sharedBudgets,
} from '@/shared/db'

import type { SharedBudgetRole } from '@/shared/types'

// Permission checks take a caller-supplied userId, so they must never live in
// a 'use server' module: every export there is a client-callable Server Action.

async function requireMembership(
  sharedBudgetId: string,
  userId: string
): Promise<{
  role: SharedBudgetRole
  archivedAt: Date | null
}> {
  const [membership] = await db
    .select({
      role: sharedBudgetMembers.role,
      archivedAt: sharedBudgets.archivedAt,
    })
    .from(sharedBudgetMembers)
    .innerJoin(
      sharedBudgets,
      eq(sharedBudgetMembers.sharedBudgetId, sharedBudgets.id)
    )
    .where(
      and(
        eq(sharedBudgetMembers.sharedBudgetId, sharedBudgetId),
        eq(sharedBudgetMembers.userId, userId)
      )
    )

  if (!membership) {
    throw new Error('Shared budget not found')
  }

  return {
    role: membership.role as SharedBudgetRole,
    archivedAt: membership.archivedAt,
  }
}

export async function requireActiveMembership(
  sharedBudgetId: string,
  userId: string
): Promise<{ role: SharedBudgetRole }> {
  const membership = await requireMembership(sharedBudgetId, userId)

  if (membership.archivedAt) {
    throw new Error('Shared budget is archived')
  }

  return { role: membership.role }
}

export async function requireOwner(sharedBudgetId: string, userId: string) {
  const membership = await requireMembership(sharedBudgetId, userId)

  if (membership.role !== 'owner') {
    throw new Error('Only the shared budget owner can perform this action')
  }

  return membership
}

export async function assertCanUseSharedBudget(
  sharedBudgetId: string,
  userId: string
): Promise<void> {
  await requireActiveMembership(sharedBudgetId, userId)
}

export async function assertCanManageSharedBudgetExpense(
  sharedBudgetId: string,
  userId: string
): Promise<void> {
  await requireMembership(sharedBudgetId, userId)
}

export async function getSharedCategoryForExpense(
  sharedBudgetId: string,
  categoryId: string,
  userId: string
): Promise<{ name: string; emoji: string }> {
  await assertCanUseSharedBudget(sharedBudgetId, userId)

  const [category] = await db
    .select({
      name: sharedBudgetCategories.name,
      emoji: sharedBudgetCategories.emoji,
    })
    .from(sharedBudgetCategories)
    .where(
      and(
        eq(sharedBudgetCategories.id, categoryId),
        eq(sharedBudgetCategories.sharedBudgetId, sharedBudgetId),
        isNull(sharedBudgetCategories.archivedAt)
      )
    )

  if (!category) {
    throw new Error('Shared category not found')
  }

  return category
}
