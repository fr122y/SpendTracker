'use server'

import { and, eq } from 'drizzle-orm'

import { auth } from '@/shared/auth'
import { db, expenses, projects } from '@/shared/db'
import {
  isValidMoneyAmount,
  normalizeMoneyAmount,
} from '@/shared/lib/money-amount'
import { assertProjectNameLength } from '@/shared/lib/text-limits'

import { isUnsavedRecordId } from './unsaved-record'

import type { Project } from '@/shared/types'

const COLORS = [
  '#10b981',
  '#3b82f6',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#f97316',
]

async function getUserId(): Promise<string> {
  const session = await auth()
  if (!session?.user?.id) {
    throw new Error('Unauthorized')
  }
  return session.user.id
}

export async function getProjects(): Promise<Project[]> {
  const userId = await getUserId()

  return db
    .select({
      id: projects.id,
      name: projects.name,
      budget: projects.budget,
      color: projects.color,
      createdAt: projects.createdAt,
    })
    .from(projects)
    .where(eq(projects.userId, userId))
}

export async function addProject(
  input: Omit<Project, 'id' | 'color' | 'createdAt'>
): Promise<Project> {
  const userId = await getUserId()
  const data = {
    ...input,
    name: input.name.trim(),
    budget: normalizeMoneyAmount(input.budget),
  }
  if (!data.name) {
    throw new Error('Project name is required')
  }
  assertProjectNameLength(data.name)
  if (!isValidMoneyAmount(data.budget)) {
    throw new Error('Project budget must be a positive finite number')
  }
  const id = crypto.randomUUID()
  const color = COLORS[Math.floor(Math.random() * COLORS.length)]
  const createdAt = new Date().toISOString()

  await db.insert(projects).values({
    id,
    userId,
    name: data.name,
    budget: data.budget,
    color,
    createdAt,
  })

  return {
    id,
    name: data.name,
    budget: data.budget,
    color,
    createdAt,
  }
}

export async function deleteProject(id: string): Promise<void> {
  const userId = await getUserId()
  if (isUnsavedRecordId(id)) return

  await db.transaction(async (tx) => {
    // The update lock waits for any transaction that holds the share lock of
    // assertProjectOwned while linking a new expense, and blocks new ones, so
    // no expense can be linked to the project after its expenses are deleted.
    const [project] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, id), eq(projects.userId, userId)))
      .for('update')
    if (!project) return

    await tx
      .delete(expenses)
      .where(and(eq(expenses.projectId, id), eq(expenses.userId, userId)))

    await tx
      .delete(projects)
      .where(and(eq(projects.id, id), eq(projects.userId, userId)))
  })
}
