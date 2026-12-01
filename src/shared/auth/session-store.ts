import 'server-only'

import { eq, lt, sql } from 'drizzle-orm'

import { db, revokedSessions, users } from '@/shared/db'

export interface StoredSessionState {
  sessionVersion: number
  revoked: boolean
}

/**
 * One query: the user's session version and whether this session id was
 * revoked. `null` when the user no longer exists.
 */
export async function readSessionState(
  userId: string,
  sid: string
): Promise<StoredSessionState | null> {
  const [row] = await db
    .select({
      sessionVersion: users.sessionVersion,
      revoked: sql<boolean>`exists (select 1 from ${revokedSessions} where ${revokedSessions.sid} = ${sid})`,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  return row ?? null
}

export async function readSessionVersion(
  userId: string
): Promise<number | null> {
  const [row] = await db
    .select({ sessionVersion: users.sessionVersion })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  return row?.sessionVersion ?? null
}

/**
 * Records a signed-out session id until its absolute lifetime ends, and drops
 * rows whose sessions have ended anyway.
 */
export async function insertRevokedSession(
  sid: string,
  userId: string,
  expiresAt: Date
): Promise<void> {
  await db
    .insert(revokedSessions)
    .values({ sid, userId, expiresAt })
    .onConflictDoNothing()
  // Rows expire by the database clock, tokens by the app clock: an app clock
  // behind the database may accept a revoked token for that drift at day 90.
  // Best effort: the revocation above is recorded whatever happens here.
  try {
    await db
      .delete(revokedSessions)
      .where(lt(revokedSessions.expiresAt, sql`now()`))
  } catch (error) {
    console.error('[auth] revoked sessions cleanup failed', error)
  }
}

/** Every token of the user issued before this call stops working. */
export function nextSessionVersion() {
  return sql<number>`${users.sessionVersion} + 1`
}
