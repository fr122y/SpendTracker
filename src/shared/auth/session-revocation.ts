import 'server-only'

import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'

import { isWithinSessionLifetime, SESSION_MAX_LIFETIME_MS } from './config'
import {
  insertRevokedSession,
  readSessionState,
  readSessionVersion,
} from './session-store'

import type { JWT } from '@auth/core/jwt'

/**
 * A token is re-checked against the database at most this often on routine
 * requests, so a sign-out or password change elsewhere takes effect within
 * this window. Sensitive requests check at once.
 */
export const SESSION_RECHECK_MS = 5 * 60 * 1000

const MAX_REMEMBERED_CHECKS = 5000

/**
 * `force`: check the database now, ignoring the throttle.
 * `adopt-version`: check now and move the token to the user's current session
 * version; only the server's own password change runs in this mode, never a
 * client request.
 */
export type SessionCheckMode = 'force' | 'adopt-version'

const checkMode = new AsyncLocalStorage<SessionCheckMode>()

/** Runs `fn` so that every session check inside it uses `mode`. */
export function withSessionCheck<T>(
  mode: SessionCheckMode,
  fn: () => Promise<T>
): Promise<T> {
  return checkMode.run(mode, fn)
}

interface RememberedCheck {
  userId: string
  sessionVersion: number
  checkedAt: number
}

/**
 * Successful checks of this server instance by session id. The token's own
 * `checkedAt` is refreshed only where Auth.js can write the cookie, so this
 * keeps Server Components and Server Actions from querying on every request.
 */
const rememberedChecks = new Map<string, RememberedCheck>()

function rememberCheck(sid: string, check: RememberedCheck) {
  rememberedChecks.delete(sid)
  rememberedChecks.set(sid, check)
  if (rememberedChecks.size <= MAX_REMEMBERED_CHECKS) return
  // Map keeps insertion order: the first entries are the oldest.
  for (const key of rememberedChecks.keys()) {
    rememberedChecks.delete(key)
    if (rememberedChecks.size <= MAX_REMEMBERED_CHECKS) break
  }
}

/**
 * A token that just adopted a new version, by session id. After a Server
 * Action writes the new cookie, Next.js re-renders the page in the same
 * request, and `auth()` there still reads the old cookie from the request
 * headers. For a short time the old version of this one token is accepted on
 * this instance, so that re-render does not sign the user out.
 */
const ADOPT_GRACE_MS = 60 * 1000
const adoptedVersions = new Map<
  string,
  { fromVersion: number; toVersion: number; until: number }
>()

function isAdoptedVersion(
  sid: string,
  tokenVersion: number,
  storedVersion: number,
  now: number
): boolean {
  const adopted = adoptedVersions.get(sid)
  return (
    adopted !== undefined &&
    adopted.fromVersion === tokenVersion &&
    adopted.toVersion === storedVersion &&
    now < adopted.until
  )
}

/**
 * When the session's absolute lifetime ends: creation time (`sat`) plus the
 * limit. A token without `sat` is rejected anyway; it falls back to `now`.
 */
function lifetimeEnd(token: JWT, now: number): number {
  return (
    (typeof token.sat === 'number' ? token.sat : now) + SESSION_MAX_LIFETIME_MS
  )
}

/**
 * Sessions this instance saw rejected, until their lifetime ends: a
 * revoked session id (`sid`), or a session id with an outdated version
 * (`sid:sv`; the same id may live on with an adopted version). A known-dead
 * session is refused without a query.
 */
const rejectedSessions = new Map<string, number>()

function rememberRejected(
  token: JWT,
  now: number,
  reason: 'revoked' | 'outdated' = 'revoked'
) {
  if (typeof token.sid !== 'string') return
  rememberedChecks.delete(token.sid)
  rejectedSessions.set(
    reason === 'revoked' ? token.sid : `${token.sid}:${token.sv}`,
    lifetimeEnd(token, now)
  )
  if (rejectedSessions.size <= MAX_REMEMBERED_CHECKS) return
  for (const [sid, until] of rejectedSessions) {
    if (until <= now || rejectedSessions.size > MAX_REMEMBERED_CHECKS) {
      rejectedSessions.delete(sid)
    }
  }
}

function isRejectedKey(key: string, now: number): boolean {
  const until = rejectedSessions.get(key)
  if (until === undefined) return false
  if (until > now) return true
  rejectedSessions.delete(key)
  return false
}

function isKnownRejected(sid: string, sv: number, now: number): boolean {
  return isRejectedKey(sid, now) || isRejectedKey(`${sid}:${sv}`, now)
}

/** Drops this instance's remembered checks of one user. */
export function forgetUserSessionChecks(userId: string) {
  for (const [sid, check] of rememberedChecks) {
    if (check.userId === userId) rememberedChecks.delete(sid)
  }
}

/** For tests. */
export function resetSessionChecks() {
  rememberedChecks.clear()
  adoptedVersions.clear()
  rejectedSessions.clear()
}

function isFresh(checkedAt: unknown, now: number): boolean {
  return (
    typeof checkedAt === 'number' &&
    checkedAt <= now &&
    now - checkedAt < SESSION_RECHECK_MS
  )
}

/**
 * Gives a new token its session id, the user's current version, and its
 * creation time `sat` (ms). Renewals keep `sat`; only a new sign-in resets it.
 */
export async function issueSessionClaims(
  token: JWT,
  userId: string,
  now = Date.now()
): Promise<JWT> {
  const sessionVersion = (await readSessionVersion(userId)) ?? 0
  const sid = randomUUID()

  token.id = userId
  token.sid = sid
  token.sv = sessionVersion
  token.sat = now
  token.checkedAt = now
  rememberCheck(sid, { userId, sessionVersion, checkedAt: now })

  return token
}

/**
 * Returns the token while its session is still active, or `null` once it was
 * signed out, its version is older than the user's (password changed), or the
 * user is gone, or it is older than `SESSION_MAX_LIFETIME_MS`. Tokens issued
 * before session ids or `sat` existed are not accepted.
 */
export async function validateSessionToken(
  token: JWT,
  now = Date.now()
): Promise<JWT | null> {
  const { id: userId, sid, sv } = token

  if (
    typeof userId !== 'string' ||
    typeof sid !== 'string' ||
    typeof sv !== 'number' ||
    !isWithinSessionLifetime(token.sat, now)
  ) {
    return null
  }

  if (isKnownRejected(sid, sv, now)) return null

  const mode = checkMode.getStore()

  if (!mode) {
    if (isFresh(token.checkedAt, now)) return token
    const remembered = rememberedChecks.get(sid)
    if (
      remembered?.userId === userId &&
      remembered.sessionVersion === sv &&
      isFresh(remembered.checkedAt, now)
    ) {
      return token
    }
  }

  let state
  try {
    state = await readSessionState(userId, sid)
  } catch (error) {
    // A database outage must not sign everyone out; the next request checks
    // again because nothing was marked as checked.
    console.error('[auth] session check failed', error)
    return token
  }

  if (!state || state.revoked) {
    rememberRejected(token, now)
    return null
  }

  if (mode === 'adopt-version') {
    if (state.sessionVersion !== sv) {
      adoptedVersions.set(sid, {
        fromVersion: sv,
        toVersion: state.sessionVersion,
        until: now + ADOPT_GRACE_MS,
      })
    }
    token.sv = state.sessionVersion
  } else if (state.sessionVersion !== sv) {
    if (isAdoptedVersion(sid, sv, state.sessionVersion, now)) return token
    rememberRejected(token, now, 'outdated')
    return null
  }

  token.checkedAt = now
  rememberCheck(sid, {
    userId,
    sessionVersion: state.sessionVersion,
    checkedAt: now,
  })

  return token
}

/**
 * Ends the token's session on the server: its id is revoked until the
 * session's absolute lifetime ends, which no renewal can outlive.
 */
export async function revokeSession(
  token: JWT | null | undefined,
  now = Date.now()
): Promise<void> {
  if (!token || typeof token.sid !== 'string' || typeof token.id !== 'string') {
    return
  }

  const expiresAt = new Date(lifetimeEnd(token, now))

  // Marked only after the write: a failed revocation leaves the session
  // valid on every instance, this one included.
  await insertRevokedSession(token.sid, token.id, expiresAt)
  adoptedVersions.delete(token.sid)
  rememberRejected(token, now)
}
