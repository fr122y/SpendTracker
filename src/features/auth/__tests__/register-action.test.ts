const mockHash = jest.fn()
const mockAfter = jest.fn((callback: () => unknown) => {
  void callback
})
const mockEq = jest.fn((left: unknown, right: unknown) => ['eq', left, right])
const mockSeedUserDefaults = jest.fn()

const mockLimit = jest.fn()
const mockWhere = jest.fn(() => ({ limit: mockLimit }))
const mockFrom = jest.fn(() => ({ where: mockWhere }))
const mockSelect = jest.fn(() => ({ from: mockFrom }))

const mockInsertValues = jest.fn()
const mockInsert = jest.fn(() => ({ values: mockInsertValues }))
const mockUpdateWhere = jest.fn()
const mockUpdateSet = jest.fn(() => ({ where: mockUpdateWhere }))
const mockUpdate = jest.fn(() => ({ set: mockUpdateSet }))
const mockTransaction = jest.fn()
const mockConsumeRateLimit = jest.fn()

jest.mock('@/shared/auth/rate-limit', () => ({
  RATE_LIMITS: {},
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
}))

jest.mock('bcryptjs', () => ({
  __esModule: true,
  default: {
    hash: (password: string, rounds: number) => mockHash(password, rounds),
  },
}))

jest.mock('drizzle-orm', () => ({
  and: (...conditions: unknown[]) => conditions,
  eq: (left: unknown, right: unknown) => mockEq(left, right),
  isNull: (value: unknown) => ['isNull', value],
}))

jest.mock('@/shared/lib/account-email-outbox', () => ({
  PASSWORD_RESET_TTL_MINUTES: 15,
  EMAIL_VERIFICATION_TTL_HOURS: 24,
  enqueueAccountEmail: jest.fn(),
  processAccountEmailOutbox: jest.fn(),
}))

jest.mock('next/server', () => ({
  after: (callback: () => unknown) => mockAfter(callback),
}))

jest.mock('@/shared/auth', () => ({
  auth: jest.fn(),
}))

jest.mock('@/shared/auth/seed-defaults', () => ({
  seedUserDefaults: (tx: unknown, userId: string) =>
    mockSeedUserDefaults(tx, userId),
}))

jest.mock('@/shared/db', () => ({
  db: {
    select: () => mockSelect(),
    transaction: (callback: (tx: unknown) => Promise<void>) =>
      mockTransaction(callback),
  },
  users: {
    id: 'id',
    email: 'email',
    emailVerified: 'emailVerified',
  },
  emailVerificationTokens: {
    userId: 'emailVerificationTokens.userId',
    tokenHash: 'emailVerificationTokens.tokenHash',
    expiresAt: 'emailVerificationTokens.expiresAt',
    usedAt: 'emailVerificationTokens.usedAt',
  },
}))

import { registerUser } from '@/shared/api/auth-actions'

describe('registerUser', () => {
  beforeEach(() => {
    jest.clearAllMocks()

    mockHash.mockResolvedValue('hashed-password')
    mockLimit.mockResolvedValue([])
    mockInsertValues.mockResolvedValue(undefined)
    mockUpdateWhere.mockResolvedValue(undefined)
    mockSeedUserDefaults.mockResolvedValue(undefined)
    mockTransaction.mockImplementation(
      async (callback: (tx: unknown) => void) => {
        await callback({
          insert: mockInsert,
          update: mockUpdate,
        })
      }
    )
  })

  it('creates user and seeds defaults with valid input', async () => {
    const result = await registerUser({
      name: 'Тест',
      email: 'test@example.com',
      password: 'password123',
    })

    expect(mockHash).toHaveBeenCalledWith('password123', 12)
    expect(mockTransaction).toHaveBeenCalledTimes(2)
    expect(mockInsert).toHaveBeenCalledTimes(2)
    expect(mockSeedUserDefaults).toHaveBeenCalledTimes(1)
    expect(result).toEqual({ success: true })
  })

  it('sends the first verification email without the resend rate limit', async () => {
    await expect(
      registerUser({
        name: 'Тест',
        email: 'test@example.com',
        password: 'password123',
      })
    ).resolves.toEqual({ success: true })

    expect(mockInsert).toHaveBeenCalledTimes(2)
    expect(mockConsumeRateLimit).not.toHaveBeenCalled()
  })

  it('rejects invalid email format', async () => {
    const result = await registerUser({
      name: 'Тест',
      email: 'not-an-email',
      password: 'password123',
    })

    expect(result).toEqual({ success: false, error: 'Некорректный email' })
    expect(mockSelect).not.toHaveBeenCalled()
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  it('rejects short password', async () => {
    const result = await registerUser({
      name: 'Тест',
      email: 'test@example.com',
      password: '123',
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).toContain('минимум 8 символов')
    }
  })

  it('rejects short name', async () => {
    const result = await registerUser({
      name: 'А',
      email: 'test@example.com',
      password: 'password123',
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).toContain('минимум 2 символа')
    }
  })

  it('rejects duplicate email', async () => {
    mockLimit.mockResolvedValueOnce([{ id: 'existing-id' }])

    const result = await registerUser({
      name: 'Тест',
      email: 'test@example.com',
      password: 'password123',
    })

    expect(result).toEqual({
      success: false,
      error: 'Пользователь с таким email уже существует',
    })
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  it('returns generic error on transaction failure', async () => {
    mockTransaction.mockRejectedValueOnce(new Error('db error'))

    const result = await registerUser({
      name: 'Тест',
      email: 'test@example.com',
      password: 'password123',
    })

    expect(result).toEqual({
      success: false,
      error: 'Произошла ошибка. Попробуйте ещё раз',
    })
  })

  it('logs the failure behind the generic error', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation()
    const failure = new Error('db error')
    mockTransaction.mockRejectedValueOnce(failure)

    await registerUser({
      name: 'Тест',
      email: 'test@example.com',
      password: 'password123',
    })

    expect(consoleError).toHaveBeenCalledWith('Registration failed', failure)
    consoleError.mockRestore()
  })

  it('reads a duplicate-email code wrapped in the error cause', async () => {
    mockTransaction.mockRejectedValueOnce(
      Object.assign(new Error('Failed query'), { cause: { code: '23505' } })
    )

    await expect(
      registerUser({
        name: 'Тест',
        email: 'test@example.com',
        password: 'password123',
      })
    ).resolves.toEqual({
      success: false,
      error: 'Пользователь с таким email уже существует',
    })
  })

  it('retries once when a wrapped cause reports a dropped connection', async () => {
    mockTransaction.mockRejectedValueOnce(
      Object.assign(new Error('Failed query'), {
        cause: Object.assign(new Error('wrapper'), {
          cause: { code: 'ECONNRESET' },
        }),
      })
    )

    await expect(
      registerUser({
        name: 'Тест',
        email: 'test@example.com',
        password: 'password123',
      })
    ).resolves.toEqual({ success: true })
    // Failed attempt, then user transaction and verification-token transaction.
    expect(mockTransaction).toHaveBeenCalledTimes(3)
  })

  it('keeps the account and logs when the verification email cannot be queued', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation()
    const failure = new Error('token insert failed')
    // First transaction creates the user; the second queues the email.
    mockTransaction
      .mockImplementationOnce(async (callback: (tx: unknown) => void) => {
        await callback({ insert: mockInsert, update: mockUpdate })
      })
      .mockRejectedValueOnce(failure)

    try {
      await expect(
        registerUser({
          name: 'Тест',
          email: 'test@example.com',
          password: 'password123',
        })
      ).resolves.toEqual({ success: true })

      expect(mockTransaction).toHaveBeenCalledTimes(2)
      expect(consoleError).toHaveBeenCalledWith(
        'Email verification request failed',
        failure
      )
      expect(consoleError).not.toHaveBeenCalledWith(
        'Registration failed',
        expect.anything()
      )
    } finally {
      consoleError.mockRestore()
    }
  })

  it('normalizes email to lowercase', async () => {
    await registerUser({
      name: 'Тест',
      email: 'TEST@EXAMPLE.COM',
      password: 'password123',
    })

    expect(mockWhere).toHaveBeenCalledWith(['eq', 'email', 'test@example.com'])
    const insertedPayload = mockInsertValues.mock.calls[0][0]
    expect(insertedPayload.email).toBe('test@example.com')
  })
})
