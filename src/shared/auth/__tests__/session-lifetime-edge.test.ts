jest.mock('next-auth/providers/credentials', () => () => ({}))
jest.mock('@/shared/db', () => {
  throw new Error('the edge check must not load the database')
})
jest.mock('../session-store', () => {
  throw new Error('the edge check must not load the session store')
})

import authConfig, {
  isWithinSessionLifetime,
  SESSION_MAX_LIFETIME_MS,
} from '../config'

import type { NextAuthConfig } from 'next-auth'
import type { JWT } from 'next-auth/jwt'

const NOW = 1_800_000_000_000
const DAY = 24 * 60 * 60 * 1000

const edgeJwt = (token: JWT) =>
  (
    authConfig.callbacks.jwt as unknown as (params: {
      token: JWT
    }) => JWT | null
  )({ token })

beforeEach(() => {
  jest.useFakeTimers({ now: NOW })
})

afterEach(() => {
  jest.useRealTimers()
})

describe('isWithinSessionLifetime', () => {
  it('accepts a session younger than the limit', () => {
    expect(isWithinSessionLifetime(NOW - 89 * DAY, NOW)).toBe(true)
    expect(isWithinSessionLifetime(NOW, NOW)).toBe(true)
  })

  it('rejects a session at or past the limit', () => {
    expect(isWithinSessionLifetime(NOW - SESSION_MAX_LIFETIME_MS, NOW)).toBe(
      false
    )
    expect(isWithinSessionLifetime(NOW - 91 * DAY, NOW)).toBe(false)
  })

  it('rejects a missing or malformed creation time', () => {
    expect(isWithinSessionLifetime(undefined, NOW)).toBe(false)
    expect(isWithinSessionLifetime('1', NOW)).toBe(false)
    expect(isWithinSessionLifetime(Number.NaN, NOW)).toBe(false)
  })

  it('tolerates a small clock skew but not a creation time far ahead', () => {
    expect(isWithinSessionLifetime(NOW + 60 * 1000, NOW)).toBe(true)
    expect(isWithinSessionLifetime(NOW + DAY, NOW)).toBe(false)
  })
})

describe('edge jwt callback', () => {
  it('keeps a fresh token unchanged', () => {
    const token = { id: 'user-1', sid: 'sid-1', sv: 1, sat: NOW - DAY }

    expect(edgeJwt(token)).toBe(token)
  })

  it('drops a token without a creation time or past the limit', () => {
    expect(edgeJwt({ id: 'user-1', sid: 'sid-1', sv: 1 })).toBeNull()
    expect(
      edgeJwt({ id: 'user-1', sid: 'sid-1', sv: 1, sat: NOW - 91 * DAY })
    ).toBeNull()
  })

  it('types the session claims on the token next-auth passes in', () => {
    // Typecheck fails here when the JWT augmentation in `types.ts` does not
    // reach the JWT type next-auth uses: the claims are then `unknown`.
    type CallbackToken = Parameters<
      NonNullable<NonNullable<NextAuthConfig['callbacks']>['jwt']>
    >[0]['token']
    const token: CallbackToken = { sid: 'sid-1', sv: 2, sat: NOW }
    const sessionId: string | undefined = token.sid
    const version: number | undefined = token.sv
    const createdAt: number | undefined = token.sat

    expect([sessionId, version, createdAt]).toEqual(['sid-1', 2, NOW])
  })
})

describe('edge auth configuration', () => {
  it('registers the credentials stub as its only provider', () => {
    expect(authConfig.providers).toHaveLength(1)
  })
})
