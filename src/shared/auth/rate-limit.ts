import 'server-only'

import { createHash } from 'node:crypto'

import { eq, lt, sql } from 'drizzle-orm'

import { db, rateLimitCounters } from '@/shared/db'

export type RateLimitRule = {
  readonly bucket: 'login' | 'password-reset' | 'email-verification'
  readonly limit: number
  readonly windowMs: number
}

const MINUTE_MS = 60 * 1000

export const RATE_LIMITS: {
  readonly login: RateLimitRule
  readonly passwordReset: RateLimitRule
  readonly emailVerification: RateLimitRule
} = {
  login: { bucket: 'login', limit: 5, windowMs: 15 * MINUTE_MS },
  passwordReset: {
    bucket: 'password-reset',
    limit: 5,
    // Must not exceed the reset link lifetime (15 min): a longer window leaves the address with no valid link once the last one expires.
    windowMs: 15 * MINUTE_MS,
  },
  emailVerification: {
    bucket: 'email-verification',
    limit: 5,
    windowMs: 60 * MINUTE_MS,
  },
}

/** Rows whose window started earlier than this are dropped on the next consume. */
const RETENTION_MS = 24 * 60 * MINUTE_MS

/**
 * All window maths uses the application clock (`Date.now()`): the window
 * start and cutoffs are passed to SQL as parameters, so the database clock is
 * never compared with an application timestamp.
 */
function rateLimitKey(rule: RateLimitRule, subject: string): string {
  return createHash('sha256')
    .update(`${rule.bucket}:${subject.trim().toLowerCase()}`)
    .digest('hex')
}

/**
 * Records one event with a single atomic upsert; a window older than
 * `windowMs` restarts at 1. Upsert errors propagate to the caller; the
 * expired-row cleanup is best-effort.
 */
export async function consumeRateLimit(
  rule: RateLimitRule,
  subject: string
): Promise<{ allowed: boolean }> {
  const nowMs = Date.now()
  const now = new Date(nowMs)
  const cutoff = new Date(nowMs - rule.windowMs).toISOString()
  const expired = sql`${rateLimitCounters.windowStart} < ${cutoff}::timestamptz`

  const [row] = await db
    .insert(rateLimitCounters)
    .values({ key: rateLimitKey(rule, subject), count: 1, windowStart: now })
    .onConflictDoUpdate({
      target: rateLimitCounters.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimitCounters.count} + 1 end`,
        windowStart: sql`case when ${expired} then ${now.toISOString()}::timestamptz else ${rateLimitCounters.windowStart} end`,
      },
    })
    .returning({ count: rateLimitCounters.count })

  // Best-effort cleanup: a failed delete must not fail a counted request.
  try {
    await db
      .delete(rateLimitCounters)
      .where(lt(rateLimitCounters.windowStart, new Date(nowMs - RETENTION_MS)))
  } catch (error) {
    console.error('[auth] rate limit cleanup failed', error)
  }

  return { allowed: (row?.count ?? 1) <= rule.limit }
}

/** Forgets the subject's events in this bucket. */
export async function clearRateLimit(
  rule: RateLimitRule,
  subject: string
): Promise<void> {
  await db
    .delete(rateLimitCounters)
    .where(eq(rateLimitCounters.key, rateLimitKey(rule, subject)))
}
