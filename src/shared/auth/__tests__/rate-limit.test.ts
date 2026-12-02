import { createHash } from 'node:crypto'

import { PgDialect } from 'drizzle-orm/pg-core'
import { drizzle } from 'drizzle-orm/postgres-js'

const mockInsert = jest.fn()
const mockValues = jest.fn()
const mockOnConflictDoUpdate = jest.fn()
const mockReturning = jest.fn()
const mockDelete = jest.fn()
const mockDeleteWhere = jest.fn()
const mockSelect = jest.fn()
const mockFrom = jest.fn()
const mockSelectWhere = jest.fn()
const mockLimit = jest.fn()

// postgres 4 is ESM-only and Jest here does not transform node_modules; this suite never opens a connection.
jest.mock('postgres', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('server-only', () => ({}), { virtual: true })
jest.mock('@/shared/db', () => ({
  ...jest.requireActual('@/shared/db/schema'),
  db: {
    insert: (...args: unknown[]) => mockInsert(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
    select: (...args: unknown[]) => mockSelect(...args),
  },
}))

import { rateLimitCounters } from '@/shared/db/schema'

import { RATE_LIMITS, clearRateLimit, consumeRateLimit } from '../rate-limit'

import type { SQL } from 'drizzle-orm'

const dialect = new PgDialect()
const render = (value: unknown) => dialect.sqlToQuery(value as SQL)
const NOW = Date.parse('2026-12-01T12:00:00.000Z')
const sha = (text: string) => createHash('sha256').update(text).digest('hex')

beforeEach(() => {
  jest.clearAllMocks()
  jest.spyOn(Date, 'now').mockReturnValue(NOW)
  mockInsert.mockReturnValue({ values: mockValues })
  mockValues.mockReturnValue({ onConflictDoUpdate: mockOnConflictDoUpdate })
  mockOnConflictDoUpdate.mockReturnValue({ returning: mockReturning })
  mockReturning.mockResolvedValue([{ count: 1 }])
  mockDelete.mockReturnValue({ where: mockDeleteWhere })
  mockDeleteWhere.mockResolvedValue(undefined)
  mockSelect.mockReturnValue({ from: mockFrom })
  mockFrom.mockReturnValue({ where: mockSelectWhere })
  mockSelectWhere.mockReturnValue({ limit: mockLimit })
  mockLimit.mockResolvedValue([])
})

afterEach(() => jest.restoreAllMocks())

describe('RATE_LIMITS', () => {
  it('matches the agreed limits and windows', () => {
    expect(RATE_LIMITS.login).toEqual({
      bucket: 'login',
      limit: 5,
      windowMs: 15 * 60_000,
    })
    expect(RATE_LIMITS.passwordReset).toEqual({
      bucket: 'password-reset',
      limit: 5,
      windowMs: 15 * 60_000,
    })
    expect(RATE_LIMITS.emailVerification).toEqual({
      bucket: 'email-verification',
      limit: 5,
      windowMs: 60 * 60_000,
    })
  })
})

describe('consumeRateLimit', () => {
  it('records the event with one upsert keyed by a hash, never the email', async () => {
    await consumeRateLimit(RATE_LIMITS.login, ' A@x.com ')

    expect(mockInsert).toHaveBeenCalledTimes(1)
    expect(mockInsert).toHaveBeenCalledWith(rateLimitCounters)
    expect(mockSelect).not.toHaveBeenCalled()
    const [values] = mockValues.mock.calls[0]
    expect(values).toEqual({
      key: sha('login:a@x.com'),
      count: 1,
      windowStart: new Date(NOW),
    })
    expect(JSON.stringify(values)).not.toContain('@')
    expect(mockReturning).toHaveBeenCalledTimes(1)
  })

  it('restarts the window in SQL when the stored start is older than windowMs', async () => {
    await consumeRateLimit(RATE_LIMITS.login, 'a@x.com')

    const [{ target, set }] = mockOnConflictDoUpdate.mock.calls[0]
    expect(target).toBe(rateLimitCounters.key)
    const cutoff = new Date(NOW - 15 * 60_000).toISOString()
    const count = render(set.count)
    expect(count.sql).toMatch(
      /case when "rate_limit_counter"\."windowStart" < \$1::timestamptz then 1 else "rate_limit_counter"\."count" \+ 1 end/
    )
    expect(count.params).toEqual([cutoff])
    const windowStart = render(set.windowStart)
    expect(windowStart.sql).toMatch(
      /case when .* < \$1::timestamptz then \$2::timestamptz else "rate_limit_counter"\."windowStart" end/
    )
    expect(windowStart.params).toEqual([cutoff, new Date(NOW).toISOString()])
  })

  it.each([
    [1, true],
    [5, true],
    [6, false],
    [7, false],
  ])('count %i after recording -> allowed %s', async (count, allowed) => {
    mockReturning.mockResolvedValue([{ count }])
    await expect(
      consumeRateLimit(RATE_LIMITS.login, 'a@x.com')
    ).resolves.toEqual({ allowed })
  })

  it('deletes rows whose window started more than a day ago', async () => {
    await consumeRateLimit(RATE_LIMITS.passwordReset, 'a@x.com')

    expect(mockDelete).toHaveBeenCalledWith(rateLimitCounters)
    const where = render(mockDeleteWhere.mock.calls[0][0])
    expect(where.sql).toBe('"rate_limit_counter"."windowStart" < $1')
    expect(where.params).toEqual([
      new Date(NOW - 24 * 60 * 60_000).toISOString(),
    ])
  })

  it('propagates database errors', async () => {
    mockReturning.mockRejectedValue(new Error('db down'))
    await expect(
      consumeRateLimit(RATE_LIMITS.login, 'a@x.com')
    ).rejects.toThrow('db down')
  })
})

describe('consumeRateLimit statement', () => {
  // Atomicity against a real Postgres is verified manually on the development
  // database after the migration is applied; here the captured builder calls
  // are replayed onto drizzle's offline driver to check the exact statement.
  it('is one INSERT ... ON CONFLICT (key) DO UPDATE ... RETURNING count', async () => {
    await consumeRateLimit(RATE_LIMITS.login, 'a@x.com')

    expect(mockInsert).toHaveBeenCalledTimes(1)
    const query = drizzle
      .mock()
      .insert(mockInsert.mock.calls[0][0])
      .values(mockValues.mock.calls[0][0])
      .onConflictDoUpdate(mockOnConflictDoUpdate.mock.calls[0][0])
      .returning(mockReturning.mock.calls[0][0])
      .toSQL()

    expect(query.sql.match(/insert into/g)).toHaveLength(1)
    expect(query.sql).toMatch(
      /^insert into "rate_limit_counter" \("key", "count", "windowStart"\) values \(\$1, \$2, \$3\) on conflict \("key"\) do update set "count" = case when "rate_limit_counter"\."windowStart" < \$\d+::timestamptz then 1 else "rate_limit_counter"\."count" \+ 1 end, "windowStart" = case when "rate_limit_counter"\."windowStart" < \$\d+::timestamptz then \$\d+::timestamptz else "rate_limit_counter"\."windowStart" end returning "count"$/
    )
  })
})

describe('consumeRateLimit cleanup failure', () => {
  it('still resolves with the counted result and logs the error', async () => {
    const error = new Error('lock timeout')
    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockReturning.mockResolvedValue([{ count: 6 }])
    mockDeleteWhere.mockRejectedValue(error)

    await expect(
      consumeRateLimit(RATE_LIMITS.login, 'a@x.com')
    ).resolves.toEqual({ allowed: false })
    expect(log).toHaveBeenCalledWith('[auth] rate limit cleanup failed', error)
  })
})

describe('clearRateLimit', () => {
  it('deletes the subject key in this bucket only', async () => {
    await clearRateLimit(RATE_LIMITS.login, ' A@X.com')

    const where = render(mockDeleteWhere.mock.calls[0][0])
    expect(where.sql).toBe('"rate_limit_counter"."key" = $1')
    expect(where.params).toEqual([sha('login:a@x.com')])
  })

  it('does not collide across buckets', async () => {
    await clearRateLimit(RATE_LIMITS.passwordReset, 'a@x.com')
    await clearRateLimit(RATE_LIMITS.emailVerification, 'a@x.com')

    const keys = mockDeleteWhere.mock.calls.map(([w]) => render(w).params[0])
    expect(keys).toEqual([
      sha('password-reset:a@x.com'),
      sha('email-verification:a@x.com'),
    ])
    expect(new Set([...keys, sha('login:a@x.com')]).size).toBe(3)
  })
})
