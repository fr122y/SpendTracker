const mockCompare = jest.fn()
const mockLimit = jest.fn()
const mockWhere = jest.fn((condition: unknown) => {
  void condition
  return { limit: mockLimit }
})
const mockSelect = jest.fn(() => ({ from: () => ({ where: mockWhere }) }))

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
jest.mock('@auth/drizzle-adapter', () => ({ DrizzleAdapter: () => ({}) }))
jest.mock('next-auth/providers/google', () => ({}))
jest.mock('next-auth/providers/credentials', () =>
  jest.fn((config: unknown) => config)
)
jest.mock('../seed-defaults', () => ({ seedUserDefaults: jest.fn() }))
jest.mock('../account-profile', () => ({ getAccountProfile: jest.fn() }))
jest.mock('../session-store', () => ({ nextSessionVersion: jest.fn() }))
jest.mock('next-auth', () =>
  jest.fn(() => ({
    handlers: {},
    auth: jest.fn(),
    signIn: jest.fn(),
    signOut: jest.fn(),
    unstable_update: jest.fn(),
  }))
)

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
})
