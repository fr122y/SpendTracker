const mockReadSessionState = jest.fn()
const mockReadSessionVersion = jest.fn()
const mockInsertRevokedSession = jest.fn()
const mockUnstableUpdate = jest.fn()
const mockAuth = jest.fn()
interface CapturedConfig {
  callbacks: {
    jwt: (params: Record<string, unknown>) => Promise<JWT | null>
  }
  events: { signOut: (message: { token: JWT | null }) => Promise<void> }
}

jest.mock('server-only', () => ({}), { virtual: true })
jest.mock('@/shared/db', () => ({ db: {} }))
jest.mock('@auth/drizzle-adapter', () => ({ DrizzleAdapter: () => ({}) }))
jest.mock('next-auth/providers/google', () => ({}))
jest.mock('next-auth/providers/credentials', () => () => ({}))
jest.mock('../seed-defaults', () => ({ seedUserDefaults: jest.fn() }))
jest.mock('../account-profile', () => ({ getAccountProfile: jest.fn() }))
jest.mock('../session-store', () => ({
  readSessionState: (...args: unknown[]) => mockReadSessionState(...args),
  readSessionVersion: (...args: unknown[]) => mockReadSessionVersion(...args),
  insertRevokedSession: (...args: unknown[]) =>
    mockInsertRevokedSession(...args),
  nextSessionVersion: jest.fn(),
}))
jest.mock('next-auth', () => {
  class CredentialsSignin extends Error {
    code = 'credentials'
  }
  return Object.assign(
    jest.fn(() => ({
      handlers: {},
      auth: (...args: unknown[]) => mockAuth(...args),
      signIn: jest.fn(),
      signOut: jest.fn(),
      unstable_update: (...args: unknown[]) => mockUnstableUpdate(...args),
    })),
    { CredentialsSignin }
  )
})

import NextAuth from 'next-auth'

import { SESSION_MAX_LIFETIME_MS } from '../config'
import {
  authFresh,
  keepCurrentSessionAfterVersionBump,
  revokeCurrentSession,
} from '../index'
import {
  resetSessionChecks,
  SESSION_RECHECK_MS,
  validateSessionToken,
  withSessionCheck,
} from '../session-revocation'

import type { JWT } from '@auth/core/jwt'

const capturedConfig = (NextAuth as unknown as jest.Mock).mock
  .calls[0][0] as CapturedConfig

const jwt = (params: Record<string, unknown>) =>
  capturedConfig.callbacks.jwt(params)

const NOW = 1_800_000_000_000
const DAY = 24 * 60 * 60 * 1000

function staleToken(overrides: Partial<JWT> = {}): JWT {
  return {
    id: 'user-1',
    sid: 'sid-1',
    sv: 2,
    sat: NOW - DAY,
    checkedAt: NOW - SESSION_RECHECK_MS - 1,
    ...overrides,
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.useFakeTimers({ now: NOW })
  resetSessionChecks()
  mockReadSessionVersion.mockResolvedValue(2)
  mockReadSessionState.mockResolvedValue({ sessionVersion: 2, revoked: false })
})

afterEach(() => {
  jest.useRealTimers()
})

describe('jwt callback', () => {
  it('gives a signed-in token a new session id and the current version', async () => {
    const first = await jwt({ token: {}, user: { id: 'user-1' } })
    const second = await jwt({ token: {}, user: { id: 'user-1' } })

    expect(first).toMatchObject({ id: 'user-1', sv: 2, checkedAt: NOW })
    expect(typeof first?.sid).toBe('string')
    expect(first?.sid).not.toBe(second?.sid)
    expect(mockReadSessionVersion).toHaveBeenCalledWith('user-1')
  })

  it('does not query while the last check is younger than the window', async () => {
    const token = staleToken({ checkedAt: NOW - SESSION_RECHECK_MS + 1000 })

    await expect(jwt({ token })).resolves.toBe(token)
    expect(mockReadSessionState).not.toHaveBeenCalled()
  })

  it('re-checks a stale token once and then trusts the remembered check', async () => {
    const token = staleToken()

    await expect(jwt({ token })).resolves.toMatchObject({ checkedAt: NOW })
    await jwt({ token: staleToken() })

    expect(mockReadSessionState).toHaveBeenCalledTimes(1)
    expect(mockReadSessionState).toHaveBeenCalledWith('user-1', 'sid-1')
  })

  it('ends a signed-out session', async () => {
    mockReadSessionState.mockResolvedValue({ sessionVersion: 2, revoked: true })

    await expect(jwt({ token: staleToken() })).resolves.toBeNull()
  })

  it('ends a session older than the last password change', async () => {
    mockReadSessionState.mockResolvedValue({
      sessionVersion: 3,
      revoked: false,
    })

    await expect(jwt({ token: staleToken() })).resolves.toBeNull()
  })

  it('ends a session of a deleted user', async () => {
    mockReadSessionState.mockResolvedValue(null)

    await expect(jwt({ token: staleToken() })).resolves.toBeNull()
  })

  it('does not accept a token issued before session ids existed', async () => {
    await expect(jwt({ token: { id: 'user-1' } })).resolves.toBeNull()
  })

  it('keeps the session when the database cannot be reached', async () => {
    mockReadSessionState.mockRejectedValue(new Error('timeout'))
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const token = staleToken()

    await expect(jwt({ token })).resolves.toBe(token)
  })

  it('checks a fresh token at once for a sensitive request', async () => {
    mockReadSessionState.mockResolvedValue({ sessionVersion: 2, revoked: true })
    const token = staleToken({ checkedAt: NOW - 1000 })

    await expect(
      withSessionCheck('force', () => validateSessionToken(token))
    ).resolves.toBeNull()
  })

  it('ignores a client-sent session version on update', async () => {
    mockReadSessionState.mockResolvedValue({
      sessionVersion: 3,
      revoked: false,
    })

    await expect(
      jwt({ token: staleToken(), trigger: 'update', session: { sv: 3 } })
    ).resolves.toBeNull()
  })
})

describe('re-check window', () => {
  it('queries again once the remembered check is older than the window', async () => {
    await jwt({ token: staleToken() })
    jest.setSystemTime(NOW + SESSION_RECHECK_MS - 1)
    await jwt({ token: staleToken() })
    expect(mockReadSessionState).toHaveBeenCalledTimes(1)

    jest.setSystemTime(NOW + SESSION_RECHECK_MS + 1)
    mockReadSessionState.mockResolvedValue({ sessionVersion: 2, revoked: true })

    await expect(jwt({ token: staleToken() })).resolves.toBeNull()
    expect(mockReadSessionState).toHaveBeenCalledTimes(2)
  })

  it('refuses a revoked session again without a query', async () => {
    mockReadSessionState.mockResolvedValue({ sessionVersion: 2, revoked: true })
    await jwt({ token: staleToken() })

    await expect(
      jwt({ token: staleToken({ checkedAt: NOW - 1000 }) })
    ).resolves.toBeNull()
    expect(mockReadSessionState).toHaveBeenCalledTimes(1)
  })

  it('refuses an outdated version again but not the adopted one', async () => {
    mockReadSessionState.mockResolvedValue({
      sessionVersion: 3,
      revoked: false,
    })
    await jwt({ token: staleToken() })

    await expect(
      jwt({ token: staleToken({ checkedAt: NOW - 1000 }) })
    ).resolves.toBeNull()
    await expect(jwt({ token: staleToken({ sv: 3 }) })).resolves.not.toBeNull()
  })

  it('refuses a signed-out session on this instance at once', async () => {
    const token = staleToken({ checkedAt: NOW - 1000 })
    await capturedConfig.events.signOut({ token })

    await expect(jwt({ token })).resolves.toBeNull()
    expect(mockReadSessionState).not.toHaveBeenCalled()
  })
})

describe('authFresh', () => {
  it('runs auth() with the immediate check', async () => {
    let modeSeen: unknown
    mockAuth.mockImplementation(async () => {
      modeSeen = await validateSessionToken(
        staleToken({ checkedAt: NOW - 1000 })
      )
      return { user: { id: 'user-1' } }
    })

    await authFresh()

    expect(mockReadSessionState).toHaveBeenCalledTimes(1)
    expect(modeSeen).not.toBeNull()
  })
})

describe('keepCurrentSessionAfterVersionBump', () => {
  it('moves the current token to the new version', async () => {
    mockReadSessionState.mockResolvedValue({
      sessionVersion: 3,
      revoked: false,
    })
    let updated: JWT | null = null
    mockUnstableUpdate.mockImplementation(async () => {
      updated = await jwt({
        token: staleToken({ checkedAt: NOW - 1000 }),
        trigger: 'update',
        session: {},
      })
    })

    await keepCurrentSessionAfterVersionBump('user-1')

    expect(updated).toMatchObject({ sid: 'sid-1', sv: 3, checkedAt: NOW })
  })

  it('accepts the old cookie of the same token briefly, for the page re-render', async () => {
    mockReadSessionState.mockResolvedValue({
      sessionVersion: 3,
      revoked: false,
    })
    mockUnstableUpdate.mockImplementation(async () => {
      await jwt({ token: staleToken(), trigger: 'update', session: {} })
    })
    await keepCurrentSessionAfterVersionBump('user-1')

    await expect(
      withSessionCheck('force', () => validateSessionToken(staleToken()))
    ).resolves.not.toBeNull()
    await expect(
      withSessionCheck('force', () =>
        validateSessionToken(staleToken({ sid: 'other-device' }))
      )
    ).resolves.toBeNull()

    jest.setSystemTime(NOW + 61_000)
    await expect(
      withSessionCheck('force', () => validateSessionToken(staleToken()))
    ).resolves.toBeNull()
  })

  it('does not revive a signed-out session', async () => {
    mockReadSessionState.mockResolvedValue({ sessionVersion: 3, revoked: true })
    let updated: JWT | null | undefined
    mockUnstableUpdate.mockImplementation(async () => {
      updated = await jwt({
        token: staleToken(),
        trigger: 'update',
        session: {},
      })
    })

    await keepCurrentSessionAfterVersionBump('user-1')

    expect(updated).toBeNull()
  })
})

describe('signOut event', () => {
  it('revokes the session id until its absolute lifetime ends, not the token exp', async () => {
    const exp = Math.floor(NOW / 1000) + 3600
    const sat = NOW - 10 * DAY

    await capturedConfig.events.signOut({ token: staleToken({ exp, sat }) })

    expect(mockInsertRevokedSession).toHaveBeenCalledWith(
      'sid-1',
      'user-1',
      new Date(sat + SESSION_MAX_LIFETIME_MS)
    )
  })

  it('forgets the remembered check, so the next request is rejected', async () => {
    await jwt({ token: staleToken() })
    mockReadSessionState.mockResolvedValue({ sessionVersion: 2, revoked: true })

    await capturedConfig.events.signOut({ token: staleToken() })

    await expect(jwt({ token: staleToken() })).resolves.toBeNull()
  })

  it('does nothing for a token without a session id', async () => {
    await capturedConfig.events.signOut({ token: { id: 'user-1' } })

    expect(mockInsertRevokedSession).not.toHaveBeenCalled()
  })
})

describe('revokeCurrentSession', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    mockAuth.mockImplementation(async () => {
      await jwt({ token: staleToken() })
      return { user: { id: 'user-1' } }
    })
  })

  afterEach(() => {
    jest.mocked(console.error).mockRestore()
  })

  it('records the current session id as revoked', async () => {
    await revokeCurrentSession()

    expect(mockReadSessionState).toHaveBeenCalledTimes(1)
    expect(mockInsertRevokedSession).toHaveBeenCalledTimes(1)
    expect(mockInsertRevokedSession).toHaveBeenCalledWith(
      'sid-1',
      'user-1',
      new Date(NOW - DAY + SESSION_MAX_LIFETIME_MS)
    )
  })

  it('retries once after a failed write', async () => {
    mockInsertRevokedSession
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce(undefined)

    await expect(revokeCurrentSession()).resolves.toBeUndefined()

    expect(mockInsertRevokedSession).toHaveBeenCalledTimes(2)
    expect(mockInsertRevokedSession.mock.calls[1][0]).toBe('sid-1')
  })

  it('throws after the retry also fails', async () => {
    mockInsertRevokedSession.mockRejectedValue(new Error('db down'))

    await expect(revokeCurrentSession()).rejects.toThrow('db down')

    expect(mockInsertRevokedSession).toHaveBeenCalledTimes(2)
  })

  it('needs nothing when the session is already gone', async () => {
    mockReadSessionState.mockResolvedValue({ sessionVersion: 2, revoked: true })

    await expect(revokeCurrentSession()).resolves.toBeUndefined()

    expect(mockInsertRevokedSession).not.toHaveBeenCalled()
  })

  it('leaves the session valid on this instance when the write fails', async () => {
    mockInsertRevokedSession.mockRejectedValue(new Error('db down'))

    await expect(revokeCurrentSession()).rejects.toThrow('db down')

    await expect(
      withSessionCheck('force', () => validateSessionToken(staleToken()))
    ).resolves.not.toBeNull()
  })

  it('rejects the session at once after a failure followed by a success', async () => {
    mockInsertRevokedSession
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce(undefined)

    await revokeCurrentSession()

    mockReadSessionState.mockClear()
    await expect(jwt({ token: staleToken() })).resolves.toBeNull()
    expect(mockReadSessionState).not.toHaveBeenCalled()
  })

  it('a repeated revocation by the signOut event is harmless', async () => {
    mockInsertRevokedSession.mockResolvedValue(undefined)
    await revokeCurrentSession()

    await expect(
      capturedConfig.events.signOut({ token: staleToken() })
    ).resolves.toBeUndefined()
  })
})

describe('absolute session lifetime', () => {
  it('is 90 days', () => {
    expect(SESSION_MAX_LIFETIME_MS).toBe(90 * DAY)
  })

  it('stamps the creation time at sign-in and keeps it through renewals', async () => {
    const signedIn = await jwt({ token: {}, user: { id: 'user-1' } })
    expect(signedIn?.sat).toBe(NOW)

    jest.setSystemTime(NOW + 30 * DAY)
    const renewed = await jwt({ token: { ...signedIn, iat: 1 } })
    jest.setSystemTime(NOW + 60 * DAY)
    const updated = await jwt({
      token: { ...renewed },
      trigger: 'update',
      session: { user: { name: 'New' }, sat: NOW + 60 * DAY },
    })

    expect(renewed?.sat).toBe(NOW)
    expect(updated?.sat).toBe(NOW)
  })

  it('accepts a session 89 days old and rejects one 91 days old', async () => {
    await expect(
      validateSessionToken(staleToken({ sat: NOW - 89 * DAY }), NOW)
    ).resolves.not.toBeNull()
    await expect(
      jwt({ token: staleToken({ sid: 'sid-2', sat: NOW - 91 * DAY }) })
    ).resolves.toBeNull()
  })

  it('rejects a session exactly at the limit without a query', async () => {
    await expect(
      jwt({ token: staleToken({ sat: NOW - SESSION_MAX_LIFETIME_MS }) })
    ).resolves.toBeNull()
    expect(mockReadSessionState).not.toHaveBeenCalled()
  })

  it('rejects an expired session even inside the re-check window', async () => {
    const token = staleToken({ sat: NOW - 91 * DAY, checkedAt: NOW })

    await expect(jwt({ token })).resolves.toBeNull()
  })

  it('rejects a token with a session id but no creation time', async () => {
    const legacy = staleToken({ checkedAt: NOW })
    delete legacy.sat

    await expect(jwt({ token: legacy })).resolves.toBeNull()
    expect(mockReadSessionState).not.toHaveBeenCalled()
  })

  it('remembers a rejected session until its absolute lifetime ends', async () => {
    const sat = NOW - 10 * DAY
    mockReadSessionState.mockResolvedValue({ sessionVersion: 2, revoked: true })
    await jwt({ token: staleToken({ sat, exp: Math.floor(NOW / 1000) + 60 }) })
    mockReadSessionState.mockResolvedValue({
      sessionVersion: 2,
      revoked: false,
    })

    jest.setSystemTime(NOW + 79 * DAY)
    await expect(
      validateSessionToken(staleToken({ sat }), NOW + 79 * DAY)
    ).resolves.toBeNull()
    expect(mockReadSessionState).toHaveBeenCalledTimes(1)
  })
})
