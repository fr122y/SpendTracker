const mockCompare = jest.fn()
const mockLimit = jest.fn()
const mockWhere = jest.fn((condition: unknown) => {
  void condition
  return { limit: mockLimit }
})
const mockSelect = jest.fn(() => ({ from: () => ({ where: mockWhere }) }))
const mockConsumeRateLimit = jest.fn()
const mockClearRateLimit = jest.fn()
const LOGIN_RULE = { bucket: 'login', limit: 5, windowMs: 900_000 }

interface CredentialsConfig {
  authorize: (credentials: Record<string, unknown> | undefined) => unknown
}

jest.mock('server-only', () => ({}), { virtual: true })
jest.mock('bcryptjs', () => ({
  __esModule: true,
  default: {
    compare: (...args: unknown[]) => mockCompare(...args),
  },
}))
jest.mock('drizzle-orm', () => ({
  eq: (left: unknown, right: unknown) => ['eq', left, right],
}))
jest.mock('@/shared/db', () => ({
  db: { select: () => mockSelect() },
  users: { email: 'users.email' },
}))
jest.mock('next-auth/providers/credentials', () =>
  jest.fn((config: unknown) => config)
)
jest.mock('../account-profile', () => ({ getAccountProfile: jest.fn() }))
jest.mock('../session-store', () => ({ nextSessionVersion: jest.fn() }))
jest.mock('../rate-limit', () => ({
  get RATE_LIMITS() {
    return { login: LOGIN_RULE }
  },
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
  clearRateLimit: (...args: unknown[]) => mockClearRateLimit(...args),
}))
jest.mock('next-auth', () => {
  class CredentialsSignin extends Error {
    code = 'credentials'
  }
  return Object.assign(
    jest.fn(() => ({
      handlers: {},
      auth: jest.fn(),
      signIn: jest.fn(),
      signOut: jest.fn(),
      unstable_update: jest.fn(),
    })),
    { CredentialsSignin }
  )
})

import NextAuth, { CredentialsSignin } from 'next-auth'
import Credentials from 'next-auth/providers/credentials'

import '../index'

// `config.ts` registers an edge stub first; the Node provider is the last call.
const credentialsCalls = (Credentials as unknown as jest.Mock).mock.calls
const { authorize } = credentialsCalls[
  credentialsCalls.length - 1
][0] as CredentialsConfig

const STORED_USER = {
  id: 'user-1',
  name: 'Илья',
  email: 'user@example.com',
  image: null,
  password: 'stored-hash',
  sessionVersion: 3,
}

beforeEach(() => {
  jest.clearAllMocks()
  mockLimit.mockResolvedValue([STORED_USER])
  mockCompare.mockResolvedValue(true)
  mockConsumeRateLimit.mockResolvedValue({ allowed: true })
  mockClearRateLimit.mockResolvedValue(undefined)
})

describe('Credentials authorize', () => {
  it('looks the user up by the trimmed lower-cased email', async () => {
    await authorize({ email: '  User@Example.COM ', password: 'secret-1' })

    expect(mockWhere).toHaveBeenCalledWith([
      'eq',
      'users.email',
      'user@example.com',
    ])
  })

  it.each([
    ['missing email', { password: 'secret-1' }],
    ['blank email', { email: '   ', password: 'secret-1' }],
    ['missing password', { email: 'user@example.com' }],
    ['empty password', { email: 'user@example.com', password: '' }],
    ['no credentials', undefined],
  ])('returns null for %s without a lookup', async (_label, credentials) => {
    await expect(authorize(credentials)).resolves.toBeNull()

    expect(mockSelect).not.toHaveBeenCalled()
    expect(mockCompare).not.toHaveBeenCalled()
  })

  it('returns null for an unknown user', async () => {
    mockLimit.mockResolvedValueOnce([])

    await expect(
      authorize({ email: 'user@example.com', password: 'secret-1' })
    ).resolves.toBeNull()
    expect(mockCompare).not.toHaveBeenCalled()
  })

  it('returns null for a user without a password hash', async () => {
    mockLimit.mockResolvedValueOnce([{ ...STORED_USER, password: null }])

    await expect(
      authorize({ email: 'user@example.com', password: 'secret-1' })
    ).resolves.toBeNull()
    expect(mockCompare).not.toHaveBeenCalled()
  })

  it('returns null for a wrong password', async () => {
    mockCompare.mockResolvedValueOnce(false)

    await expect(
      authorize({ email: 'user@example.com', password: 'wrong-1' })
    ).resolves.toBeNull()
    expect(mockCompare).toHaveBeenCalledWith('wrong-1', 'stored-hash')
  })

  it('returns only the public user fields for a correct password', async () => {
    await expect(
      authorize({ email: 'user@example.com', password: 'secret-1' })
    ).resolves.toEqual({
      id: 'user-1',
      name: 'Илья',
      email: 'user@example.com',
      image: null,
    })
    expect(mockCompare).toHaveBeenCalledWith('secret-1', 'stored-hash')
  })

  describe('sign-in limit', () => {
    const originalConsoleError = console.error

    beforeEach(() => {
      console.error = jest.fn()
    })

    afterEach(() => {
      console.error = originalConsoleError
    })

    it('counts the attempt by the normalised email before the lookup and bcrypt', async () => {
      mockCompare.mockResolvedValueOnce(false)

      await authorize({ email: '  User@Example.COM ', password: 'wrong-1' })

      expect(mockConsumeRateLimit).toHaveBeenCalledTimes(1)
      expect(mockConsumeRateLimit).toHaveBeenCalledWith(
        LOGIN_RULE,
        'user@example.com'
      )
      const consumedAt = mockConsumeRateLimit.mock.invocationCallOrder[0]
      expect(consumedAt).toBeLessThan(mockSelect.mock.invocationCallOrder[0])
      expect(consumedAt).toBeLessThan(mockCompare.mock.invocationCallOrder[0])
    })

    it.each([
      ['an unknown email', () => mockLimit.mockResolvedValueOnce([])],
      [
        'a user without a password hash',
        () =>
          mockLimit.mockResolvedValueOnce([{ ...STORED_USER, password: null }]),
      ],
      ['a wrong password', () => mockCompare.mockResolvedValueOnce(false)],
    ])('counts %s exactly once and does not clear', async (_label, arrange) => {
      arrange()

      await expect(
        authorize({ email: 'user@example.com', password: 'secret-1' })
      ).resolves.toBeNull()
      expect(mockConsumeRateLimit).toHaveBeenCalledTimes(1)
      expect(mockClearRateLimit).not.toHaveBeenCalled()
    })

    it('lets five attempts reach bcrypt and refuses the sixth before any lookup, even with the right password', async () => {
      let count = 0
      mockConsumeRateLimit.mockImplementation(async () => ({
        allowed: ++count <= 5,
      }))
      mockCompare.mockResolvedValue(false)

      for (let attempt = 1; attempt <= 5; attempt += 1) {
        await expect(
          authorize({ email: 'user@example.com', password: 'wrong-1' })
        ).resolves.toBeNull()
      }
      expect(mockCompare).toHaveBeenCalledTimes(5)

      jest.clearAllMocks()
      mockCompare.mockResolvedValue(true)

      const sixth = authorize({
        email: 'USER@example.com ',
        password: 'secret-1',
      })

      await expect(sixth).rejects.toBeInstanceOf(CredentialsSignin)
      await expect(sixth).rejects.toMatchObject({ code: 'rate_limited' })
      expect(mockSelect).not.toHaveBeenCalled()
      expect(mockCompare).not.toHaveBeenCalled()
      expect(mockClearRateLimit).not.toHaveBeenCalled()
    })

    it('refuses a limited unknown email the same way', async () => {
      mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false })

      await expect(
        authorize({ email: 'nobody@example.com', password: 'secret-1' })
      ).rejects.toMatchObject({ code: 'rate_limited' })
      expect(mockSelect).not.toHaveBeenCalled()
    })

    it('clears the counter after a correct password', async () => {
      await expect(
        authorize({ email: 'user@example.com', password: 'secret-1' })
      ).resolves.toMatchObject({ id: 'user-1' })
      expect(mockClearRateLimit).toHaveBeenCalledWith(
        LOGIN_RULE,
        'user@example.com'
      )
    })

    it('does not count blank credentials', async () => {
      await authorize({ email: 'user@example.com', password: '' })

      expect(mockConsumeRateLimit).not.toHaveBeenCalled()
    })

    it('fails closed with the generic refusal when counting throws', async () => {
      const failure = new Error('db down')
      mockConsumeRateLimit.mockRejectedValueOnce(failure)

      await expect(
        authorize({ email: 'user@example.com', password: 'secret-1' })
      ).resolves.toBeNull()
      expect(mockSelect).not.toHaveBeenCalled()
      expect(mockCompare).not.toHaveBeenCalled()
      expect(console.error).toHaveBeenCalledWith(
        '[auth] sign-in rate limit failed',
        failure
      )
    })

    it('still signs in and logs when clearing the counter throws after a correct password', async () => {
      const failure = new Error('db down')
      mockClearRateLimit.mockRejectedValueOnce(failure)

      await expect(
        authorize({ email: 'user@example.com', password: 'secret-1' })
      ).resolves.toEqual({
        id: 'user-1',
        name: 'Илья',
        email: 'user@example.com',
        image: null,
      })
      expect(console.error).toHaveBeenCalledWith(
        '[auth] sign-in rate limit failed',
        failure
      )
    })
  })
})

describe('Node auth configuration', () => {
  const config = (NextAuth as unknown as jest.Mock).mock.calls[0][0] as {
    providers: unknown[]
    adapter?: unknown
    callbacks: Record<string, unknown>
    events: Record<string, unknown>
  }

  it('signs in with the credentials provider only and keeps no database adapter', () => {
    expect(config.providers).toHaveLength(1)
    expect(config.providers[0]).toHaveProperty('authorize', authorize)
    expect(config.adapter).toBeUndefined()
  })

  it('has no OAuth sign-in callback and no createUser seeding event', () => {
    expect(config.callbacks.signIn).toBeUndefined()
    expect(config.events.createUser).toBeUndefined()
  })
})
