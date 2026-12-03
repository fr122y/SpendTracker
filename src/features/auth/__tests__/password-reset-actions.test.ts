const mockHashPassword = jest.fn()
const mockEnqueueAccountEmail = jest.fn()
const mockProcessAccountEmailOutbox = jest.fn()
const mockAfter = jest.fn((callback: () => unknown) => {
  void callback
})
const mockAuth = jest.fn()
const mockEq = jest.fn((left: unknown, right: unknown) => ['eq', left, right])
const mockAnd = jest.fn((...conditions: unknown[]) => conditions)
const mockIsNull = jest.fn((value: unknown) => ['isNull', value])
const mockGt = jest.fn((left: unknown, right: unknown) => ['gt', left, right])
const mockLte = jest.fn((left: unknown, right: unknown) => ['lte', left, right])

const mockLimit = jest.fn()
const mockWhere = jest.fn(() => ({ limit: mockLimit }))
const mockInnerJoin = jest.fn(() => ({ where: mockWhere }))
const mockFrom = jest.fn(() => ({
  innerJoin: mockInnerJoin,
  where: mockWhere,
}))
const mockSelect = jest.fn(() => ({ from: mockFrom }))

const mockUpdateWhere = jest.fn()
const mockReturning = jest.fn()
const mockUpdateSet = jest.fn(() => ({ where: mockUpdateWhere }))
const mockUpdate = jest.fn(() => ({ set: mockUpdateSet }))
const mockInsertValues = jest.fn()
const mockInsert = jest.fn(() => ({ values: mockInsertValues }))
const mockTransaction = jest.fn()
const mockConsumeRateLimit = jest.fn()
const RESET_RULE = { bucket: 'password-reset', limit: 5, windowMs: 3_600_000 }
const VERIFY_RULE = {
  bucket: 'email-verification',
  limit: 5,
  windowMs: 3_600_000,
}

jest.mock('@/shared/auth/rate-limit', () => ({
  get RATE_LIMITS() {
    return { passwordReset: RESET_RULE, emailVerification: VERIFY_RULE }
  },
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
}))

jest.mock('bcryptjs', () => ({
  __esModule: true,
  default: {
    hash: (password: string, rounds: number) =>
      mockHashPassword(password, rounds),
  },
}))

jest.mock('drizzle-orm', () => ({
  and: (...conditions: unknown[]) => mockAnd(...conditions),
  eq: (left: unknown, right: unknown) => mockEq(left, right),
  gt: (left: unknown, right: unknown) => mockGt(left, right),
  lte: (left: unknown, right: unknown) => mockLte(left, right),
  isNull: (value: unknown) => mockIsNull(value),
}))

jest.mock('@/shared/lib/account-email-outbox', () => ({
  PASSWORD_RESET_TTL_MINUTES: 15,
  EMAIL_VERIFICATION_TTL_HOURS: 24,
  enqueueAccountEmail: (...args: unknown[]) => mockEnqueueAccountEmail(...args),
  processAccountEmailOutbox: (...args: unknown[]) =>
    mockProcessAccountEmailOutbox(...args),
}))

jest.mock('next/server', () => ({
  after: (callback: () => unknown) => mockAfter(callback),
}))

const mockForgetUserSessionChecks = jest.fn()
const NEXT_VERSION = { sql: 'sessionVersion + 1' }

jest.mock('@/shared/auth', () => ({
  auth: () => mockAuth(),
  forgetUserSessionChecks: (...args: unknown[]) =>
    mockForgetUserSessionChecks(...args),
  nextSessionVersion: () => NEXT_VERSION,
}))

jest.mock('@/shared/auth/seed-defaults', () => ({
  seedUserDefaults: jest.fn(),
}))

jest.mock('@/shared/db', () => ({
  db: {
    select: () => mockSelect(),
    update: () => mockUpdate(),
    transaction: (callback: (tx: unknown) => Promise<void>) =>
      mockTransaction(callback),
  },
  passwordResetTokens: {
    id: 'passwordResetTokens.id',
    userId: 'passwordResetTokens.userId',
    tokenHash: 'passwordResetTokens.tokenHash',
    expiresAt: 'passwordResetTokens.expiresAt',
    usedAt: 'passwordResetTokens.usedAt',
    createdAt: 'passwordResetTokens.createdAt',
  },
  emailVerificationTokens: {
    id: 'emailVerificationTokens.id',
    userId: 'emailVerificationTokens.userId',
    tokenHash: 'emailVerificationTokens.tokenHash',
    expiresAt: 'emailVerificationTokens.expiresAt',
    usedAt: 'emailVerificationTokens.usedAt',
  },
  users: {
    id: 'users.id',
    email: 'users.email',
    password: 'users.password',
    emailVerified: 'users.emailVerified',
  },
}))

import {
  getCurrentEmailVerificationStatus,
  getPasswordResetTokenStatus,
  requestPasswordReset,
  resendEmailVerification,
  resetPassword,
  verifyEmail,
} from '@/shared/api/auth-actions'

describe('password reset actions', () => {
  const originalEnv = process.env
  const originalConsoleError = console.error

  beforeEach(() => {
    jest.clearAllMocks()
    process.env = { ...originalEnv, APP_ORIGIN: 'https://app.example.com' }
    console.error = jest.fn()

    mockHashPassword.mockResolvedValue('hashed-new-password')
    mockConsumeRateLimit.mockResolvedValue({ allowed: true })
    mockAuth.mockResolvedValue(null)
    mockLimit.mockResolvedValue([])
    mockEnqueueAccountEmail.mockResolvedValue(undefined)
    mockProcessAccountEmailOutbox.mockResolvedValue({
      processed: 0,
      sent: 0,
      retried: 0,
      failed: 0,
      skipped: 0,
    })
    mockReturning.mockResolvedValue([{ id: 'token-1' }])
    mockUpdateWhere.mockReturnValue({ returning: mockReturning })
    mockInsertValues.mockResolvedValue(undefined)
    mockTransaction.mockImplementation(
      async (callback: (tx: unknown) => void) => {
        return callback({
          update: mockUpdate,
          insert: mockInsert,
        })
      }
    )
  })

  it('reports current credentials email verification status', async () => {
    mockAuth.mockResolvedValueOnce({ user: { id: 'user-1' } })
    mockLimit.mockResolvedValueOnce([
      {
        email: 'user@example.com',
        password: 'hashed-password',
        emailVerified: null,
      },
    ])

    await expect(getCurrentEmailVerificationStatus()).resolves.toEqual({
      requiresVerification: true,
      email: 'user@example.com',
    })
  })

  it('does not require verification for OAuth-only or verified users', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'user-1' } })
    mockLimit
      .mockResolvedValueOnce([
        {
          email: 'oauth@example.com',
          password: null,
          emailVerified: null,
        },
      ])
      .mockResolvedValueOnce([
        {
          email: 'verified@example.com',
          password: 'hashed-password',
          emailVerified: new Date(),
        },
      ])

    await expect(getCurrentEmailVerificationStatus()).resolves.toEqual({
      requiresVerification: false,
      email: 'oauth@example.com',
    })
    await expect(getCurrentEmailVerificationStatus()).resolves.toEqual({
      requiresVerification: false,
      email: 'verified@example.com',
    })
  })

  it('resends verification email for unverified credentials users', async () => {
    mockAuth.mockResolvedValueOnce({ user: { id: 'user-1' } })
    mockLimit.mockResolvedValueOnce([
      {
        id: 'user-1',
        email: 'user@example.com',
        password: 'hashed-password',
        emailVerified: null,
      },
    ])

    const result = await resendEmailVerification()

    expect(result).toEqual({
      success: true,
      message: 'Мы отправили письмо для подтверждения email.',
    })
    expect(mockTransaction).toHaveBeenCalledTimes(1)
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        tokenHash: expect.any(String),
        expiresAt: expect.any(Date),
      })
    )
    expect(mockEnqueueAccountEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'auth.verify_email',
        to: 'user@example.com',
        userId: 'user-1',
        subject: 'Подтвердите email SmartSpend',
        text: expect.stringContaining('https://app.example.com/verify-email/'),
        html: expect.stringContaining('https://app.example.com/verify-email/'),
        idempotencyKey: expect.stringMatching(
          /^auth\.verify_email:user-1:[a-f0-9]{64}$/
        ),
      }),
      expect.objectContaining({ insert: mockInsert })
    )
    expect(mockAfter).toHaveBeenCalledTimes(1)
  })

  it('verifies a valid email token and marks it as used', async () => {
    mockLimit.mockResolvedValueOnce([
      {
        id: 'token-1',
        userId: 'user-1',
        userEmail: 'user@example.com',
        userPassword: 'hashed-password',
        userEmailVerified: null,
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
      },
    ])

    const result = await verifyEmail('token')

    expect(result).toBe('success')
    expect(mockUpdate).toHaveBeenCalledTimes(2)
    expect(mockUpdateSet).toHaveBeenCalledWith({ usedAt: expect.any(Date) })
    expect(mockUpdateSet).toHaveBeenCalledWith({
      emailVerified: expect.any(Date),
    })
    expect(mockReturning).toHaveBeenCalledWith({
      id: 'emailVerificationTokens.id',
    })
  })

  it('claims an email token only by its id while it is still unused', async () => {
    mockLimit.mockResolvedValueOnce([
      {
        id: 'token-1',
        userId: 'user-1',
        userEmail: 'user@example.com',
        userPassword: 'hashed-password',
        userEmailVerified: null,
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
      },
    ])

    await expect(verifyEmail('token')).resolves.toBe('success')

    expect(mockUpdateWhere.mock.calls[0]).toEqual([
      [
        ['eq', 'emailVerificationTokens.id', 'token-1'],
        ['isNull', 'emailVerificationTokens.usedAt'],
      ],
    ])
  })

  it('marks an already verified email token as used', async () => {
    mockLimit.mockResolvedValueOnce([
      {
        id: 'token-1',
        userId: 'user-1',
        userEmail: 'user@example.com',
        userPassword: 'hashed-password',
        userEmailVerified: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
      },
    ])

    const result = await verifyEmail('token')

    expect(result).toBe('success')
    expect(mockUpdateSet).toHaveBeenCalledWith({ usedAt: expect.any(Date) })
  })

  it('reports invalid, expired, used, and concurrent email token states', async () => {
    mockLimit
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'token-1',
          userId: 'user-1',
          userPassword: 'hashed-password',
          userEmailVerified: null,
          expiresAt: new Date(Date.now() - 60_000),
          usedAt: null,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'token-2',
          userId: 'user-1',
          userPassword: 'hashed-password',
          userEmailVerified: new Date(),
          expiresAt: new Date(Date.now() + 60_000),
          usedAt: new Date(),
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'token-3',
          userId: 'user-1',
          userPassword: 'hashed-password',
          userEmailVerified: null,
          expiresAt: new Date(Date.now() + 60_000),
          usedAt: null,
        },
      ])
    mockReturning.mockResolvedValueOnce([])

    await expect(verifyEmail('invalid')).resolves.toBe('invalid')
    await expect(verifyEmail('expired')).resolves.toBe('expired')
    await expect(verifyEmail('used')).resolves.toBe('used')
    await expect(verifyEmail('concurrent')).resolves.toBe('used')
  })

  afterEach(() => {
    process.env = originalEnv
    console.error = originalConsoleError
  })

  it('creates a token and sends reset email for credentials users', async () => {
    mockLimit.mockResolvedValueOnce([
      {
        id: 'user-1',
        email: 'USER@example.com',
        password: 'hashed-password',
      },
    ])

    const result = await requestPasswordReset({ email: 'USER@example.com' })

    expect(result.success).toBe(true)
    expect(mockTransaction).toHaveBeenCalledTimes(1)
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        tokenHash: expect.any(String),
        expiresAt: expect.any(Date),
      })
    )
    expect(mockEnqueueAccountEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'auth.reset_password',
        to: 'USER@example.com',
        userId: 'user-1',
        subject: 'Сброс пароля SmartSpend',
        text: expect.stringContaining(
          'https://app.example.com/reset-password/'
        ),
        html: expect.stringContaining(
          'https://app.example.com/reset-password/'
        ),
        idempotencyKey: expect.stringMatching(
          /^auth\.reset_password:user-1:[a-f0-9]{64}$/
        ),
      }),
      expect.objectContaining({ insert: mockInsert })
    )
    expect(mockAfter).toHaveBeenCalledTimes(1)
  })

  it('retires the user live reset tokens before issuing a new one', async () => {
    mockLimit.mockResolvedValueOnce([
      { id: 'user-1', email: 'user@example.com', password: 'hashed-password' },
    ])

    await requestPasswordReset({ email: 'user@example.com' })

    expect(mockUpdateSet).toHaveBeenCalledWith({ usedAt: expect.any(Date) })
    expect(mockUpdateWhere).toHaveBeenCalledWith([
      ['eq', 'passwordResetTokens.userId', 'user-1'],
      ['isNull', 'passwordResetTokens.usedAt'],
    ])
    expect(mockUpdateWhere.mock.invocationCallOrder[0]).toBeLessThan(
      mockInsertValues.mock.invocationCallOrder[0]
    )
  })

  it('returns neutral success without email for unknown addresses', async () => {
    mockLimit.mockResolvedValueOnce([])

    const result = await requestPasswordReset({ email: 'missing@example.com' })

    expect(result.success).toBe(true)
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockEnqueueAccountEmail).not.toHaveBeenCalled()
  })

  it('returns neutral success without email for OAuth-only users', async () => {
    mockLimit.mockResolvedValueOnce([
      {
        id: 'user-1',
        email: 'oauth@example.com',
        password: null,
      },
    ])

    const result = await requestPasswordReset({ email: 'oauth@example.com' })

    expect(result.success).toBe(true)
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockEnqueueAccountEmail).not.toHaveBeenCalled()
  })

  it('returns neutral success when production origin is missing', async () => {
    process.env = { ...originalEnv, NODE_ENV: 'production' }
    mockLimit.mockResolvedValueOnce([
      {
        id: 'user-1',
        email: 'user@example.com',
        password: 'hashed-password',
      },
    ])

    const result = await requestPasswordReset({ email: 'user@example.com' })

    expect(result.success).toBe(true)
    expect(mockEnqueueAccountEmail).not.toHaveBeenCalled()
  })

  it('reports valid token status', async () => {
    mockLimit.mockResolvedValueOnce([
      {
        id: 'token-1',
        userId: 'user-1',
        userEmail: 'user@example.com',
        userPassword: 'hashed-password',
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
      },
    ])

    await expect(getPasswordResetTokenStatus('token')).resolves.toBe('valid')
  })

  it('reports expired, used, and invalid token statuses', async () => {
    mockLimit
      .mockResolvedValueOnce([
        {
          id: 'token-1',
          userId: 'user-1',
          userEmail: 'user@example.com',
          userPassword: 'hashed-password',
          expiresAt: new Date(Date.now() - 60_000),
          usedAt: null,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'token-2',
          userId: 'user-1',
          userEmail: 'user@example.com',
          userPassword: 'hashed-password',
          expiresAt: new Date(Date.now() + 60_000),
          usedAt: new Date(),
        },
      ])
      // No newer token of the user: the link was consumed, not replaced.
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])

    await expect(getPasswordResetTokenStatus('expired')).resolves.toBe(
      'expired'
    )
    await expect(getPasswordResetTokenStatus('used')).resolves.toBe('used')
    await expect(getPasswordResetTokenStatus('invalid')).resolves.toBe(
      'invalid'
    )
  })

  it('updates password and marks token as used for valid reset', async () => {
    mockLimit.mockResolvedValueOnce([
      {
        id: 'token-1',
        userId: 'user-1',
        userEmail: 'user@example.com',
        userPassword: 'hashed-password',
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
      },
    ])

    const result = await resetPassword({
      token: 'token',
      password: 'new-password',
    })

    expect(result).toEqual({ success: true })
    expect(mockHashPassword).toHaveBeenCalledWith('new-password', 12)
    expect(mockUpdate).toHaveBeenCalledTimes(2)
    expect(mockUpdateSet).toHaveBeenCalledWith({
      usedAt: expect.any(Date),
    })
    expect(mockUpdateSet).toHaveBeenCalledWith({
      password: 'hashed-new-password',
      sessionVersion: NEXT_VERSION,
    })
    expect(mockReturning).toHaveBeenCalledWith({ id: 'passwordResetTokens.id' })
    expect(mockForgetUserSessionChecks).toHaveBeenCalledWith('user-1')
  })

  it('claims a reset token only by its id while it is still unused', async () => {
    mockLimit.mockResolvedValueOnce([
      {
        id: 'token-1',
        userId: 'user-1',
        userEmail: 'user@example.com',
        userPassword: 'hashed-password',
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
      },
    ])

    await resetPassword({ token: 'token', password: 'new-password' })

    expect(mockUpdateWhere.mock.calls[0]).toEqual([
      [
        ['eq', 'passwordResetTokens.id', 'token-1'],
        ['isNull', 'passwordResetTokens.usedAt'],
      ],
    ])
    expect(mockUpdateWhere.mock.calls[1]).toEqual([
      ['eq', 'users.id', 'user-1'],
    ])
  })

  it('rejects a reset if the token was claimed concurrently', async () => {
    mockLimit.mockResolvedValueOnce([
      {
        id: 'token-1',
        userId: 'user-1',
        userEmail: 'user@example.com',
        userPassword: 'hashed-password',
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
      },
    ])
    mockReturning.mockResolvedValueOnce([])

    const result = await resetPassword({
      token: 'token',
      password: 'new-password',
    })

    expect(result).toEqual({
      success: false,
      error: 'Ссылка уже была использована',
    })
  })

  it('rejects used, expired, invalid, and short-password resets', async () => {
    mockLimit
      .mockResolvedValueOnce([
        {
          id: 'token-1',
          userId: 'user-1',
          userEmail: 'user@example.com',
          userPassword: 'hashed-password',
          expiresAt: new Date(Date.now() + 60_000),
          usedAt: new Date(),
        },
      ])
      // No newer token of the user: the link was consumed, not replaced.
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'token-2',
          userId: 'user-1',
          userEmail: 'user@example.com',
          userPassword: 'hashed-password',
          expiresAt: new Date(Date.now() - 60_000),
          usedAt: null,
        },
      ])
      .mockResolvedValueOnce([])

    await expect(
      resetPassword({ token: 'used', password: 'new-password' })
    ).resolves.toEqual({
      success: false,
      error: 'Ссылка уже была использована',
    })
    await expect(
      resetPassword({ token: 'expired', password: 'new-password' })
    ).resolves.toEqual({
      success: false,
      error: 'Срок действия ссылки истёк',
    })
    await expect(
      resetPassword({ token: 'invalid', password: 'new-password' })
    ).resolves.toEqual({
      success: false,
      error: 'Ссылка для сброса пароля недействительна',
    })
    await expect(
      resetPassword({ token: 'token', password: 'short' })
    ).resolves.toEqual({
      success: false,
      error: 'Пароль должен содержать минимум 8 символов',
    })
    expect(mockHashPassword).not.toHaveBeenCalled()
  })

  describe('replaced links and queued emails', () => {
    const replacedResetRecord = {
      id: 'token-old',
      userId: 'user-1',
      userEmail: 'user@example.com',
      userPassword: 'hashed-password',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: new Date(),
      createdAt: new Date(Date.now() - 120_000),
    }

    it('reports a verification link replaced by a newer one as outdated', async () => {
      mockLimit.mockResolvedValueOnce([
        {
          id: 'token-old',
          userId: 'user-1',
          userPassword: 'hashed-password',
          userEmailVerified: null,
          expiresAt: new Date(Date.now() + 60_000),
          usedAt: new Date(),
        },
      ])

      await expect(verifyEmail('old')).resolves.toBe('superseded')
      expect(mockTransaction).not.toHaveBeenCalled()
    })

    it('reports a reset link replaced by a newer one as outdated', async () => {
      mockLimit
        .mockResolvedValueOnce([replacedResetRecord])
        .mockResolvedValueOnce([{ id: 'token-new' }])

      await expect(getPasswordResetTokenStatus('old')).resolves.toBe(
        'superseded'
      )
      expect(mockWhere).toHaveBeenLastCalledWith([
        ['eq', 'passwordResetTokens.userId', 'user-1'],
        ['gt', 'passwordResetTokens.createdAt', replacedResetRecord.createdAt],
        ['lte', 'passwordResetTokens.createdAt', replacedResetRecord.usedAt],
      ])
    })

    // A link used for a reset and a newer request later: the newer token was
    // created after this one was used, so it did not replace it.
    it('keeps the used message for a link used before a newer request', async () => {
      const usedThenNewerRecord = {
        ...replacedResetRecord,
        usedAt: new Date(Date.now() - 60_000),
      }
      mockLimit
        .mockResolvedValueOnce([usedThenNewerRecord])
        .mockResolvedValueOnce([])

      await expect(
        resetPassword({ token: 'used', password: 'new-password' })
      ).resolves.toEqual({
        success: false,
        error: 'Ссылка уже была использована',
      })
      expect(mockWhere).toHaveBeenLastCalledWith([
        ['eq', 'passwordResetTokens.userId', 'user-1'],
        ['gt', 'passwordResetTokens.createdAt', usedThenNewerRecord.createdAt],
        ['lte', 'passwordResetTokens.createdAt', usedThenNewerRecord.usedAt],
      ])
    })

    it('stamps a new reset token with the time it retires the older ones', async () => {
      mockLimit.mockResolvedValueOnce([
        {
          id: 'user-1',
          email: 'user@example.com',
          password: 'hashed-password',
        },
      ])

      await requestPasswordReset({ email: 'user@example.com' })

      const retiredAt = (
        mockUpdateSet.mock.calls[0] as unknown as [{ usedAt: Date }]
      )[0].usedAt
      expect(retiredAt).toBeInstanceOf(Date)
      expect(mockInsertValues).toHaveBeenCalledWith(
        expect.objectContaining({ createdAt: retiredAt })
      )
    })

    it('refuses a reset through a replaced link with the outdated-link text', async () => {
      mockLimit
        .mockResolvedValueOnce([replacedResetRecord])
        .mockResolvedValueOnce([{ id: 'token-new' }])

      await expect(
        resetPassword({ token: 'old', password: 'new-password' })
      ).resolves.toEqual({
        success: false,
        error: 'Ссылка устарела. Откройте самое свежее письмо',
      })
      expect(mockHashPassword).not.toHaveBeenCalled()
    })

    it('queues the reset email inside the transaction that issues the token', async () => {
      mockLimit.mockResolvedValueOnce([
        {
          id: 'user-1',
          email: 'user@example.com',
          password: 'hashed-password',
        },
      ])

      await requestPasswordReset({ email: 'user@example.com' })

      expect(mockEnqueueAccountEmail).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'auth.reset_password' }),
        expect.objectContaining({ insert: mockInsert, update: mockUpdate })
      )
    })

    it('queues the verification email inside the transaction that issues the token', async () => {
      mockAuth.mockResolvedValueOnce({ user: { id: 'user-1' } })
      mockLimit.mockResolvedValueOnce([
        {
          id: 'user-1',
          email: 'user@example.com',
          password: 'hashed-password',
          emailVerified: null,
        },
      ])

      await resendEmailVerification()

      expect(mockEnqueueAccountEmail).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'auth.verify_email' }),
        expect.objectContaining({ insert: mockInsert, update: mockUpdate })
      )
    })

    it('does not schedule sending when queueing the reset email fails', async () => {
      mockLimit.mockResolvedValueOnce([
        {
          id: 'user-1',
          email: 'user@example.com',
          password: 'hashed-password',
        },
      ])
      mockEnqueueAccountEmail.mockRejectedValueOnce(new Error('queue down'))

      await expect(
        requestPasswordReset({ email: 'user@example.com' })
      ).resolves.toEqual({
        success: true,
        message:
          'Если аккаунт с таким email существует, мы отправили ссылку для сброса пароля.',
      })
      expect(mockAfter).not.toHaveBeenCalled()
      expect(console.error).toHaveBeenCalledWith(
        'Password reset request failed',
        expect.any(Error)
      )
    })

    it('logs an unexpected failure while saving the new password', async () => {
      mockLimit.mockResolvedValueOnce([
        {
          id: 'token-1',
          userId: 'user-1',
          userEmail: 'user@example.com',
          userPassword: 'hashed-password',
          expiresAt: new Date(Date.now() + 60_000),
          usedAt: null,
        },
      ])
      const failure = new Error('db down')
      mockTransaction.mockRejectedValueOnce(failure)

      await expect(
        resetPassword({ token: 'token', password: 'new-password' })
      ).resolves.toEqual({
        success: false,
        error: 'Произошла ошибка. Попробуйте ещё раз',
      })
      expect(console.error).toHaveBeenCalledWith(
        'Password reset failed',
        failure
      )
    })
  })

  describe('rate limits', () => {
    const UNVERIFIED_USER = {
      id: 'user-1',
      email: 'user@example.com',
      password: 'hashed-password',
      emailVerified: null,
    }

    it('counts every reset request by the normalised email, known or unknown', async () => {
      mockLimit.mockResolvedValueOnce([])

      await requestPasswordReset({ email: 'Nobody@Example.COM' })

      expect(mockConsumeRateLimit).toHaveBeenCalledWith(
        RESET_RULE,
        'nobody@example.com'
      )
    })

    it('answers a limited reset request exactly like a successful one and writes nothing', async () => {
      mockLimit.mockResolvedValue([UNVERIFIED_USER])
      const allowed = await requestPasswordReset({ email: 'user@example.com' })
      jest.clearAllMocks()
      mockLimit.mockResolvedValue([UNVERIFIED_USER])
      mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false })

      const refused = await requestPasswordReset({ email: 'User@example.com' })

      expect(refused).toEqual(allowed)
      expect(refused).toEqual({
        success: true,
        message:
          'Если аккаунт с таким email существует, мы отправили ссылку для сброса пароля.',
      })
      expect(mockSelect).not.toHaveBeenCalled()
      expect(mockTransaction).not.toHaveBeenCalled()
      expect(mockUpdate).not.toHaveBeenCalled()
      expect(mockInsertValues).not.toHaveBeenCalled()
      expect(mockEnqueueAccountEmail).not.toHaveBeenCalled()
      expect(mockAfter).not.toHaveBeenCalled()
    })

    it('logs a counter failure and keeps the neutral answer without sending', async () => {
      const failure = new Error('db down')
      mockConsumeRateLimit.mockRejectedValueOnce(failure)
      mockLimit.mockResolvedValue([UNVERIFIED_USER])

      await expect(
        requestPasswordReset({ email: 'user@example.com' })
      ).resolves.toEqual({
        success: true,
        message:
          'Если аккаунт с таким email существует, мы отправили ссылку для сброса пароля.',
      })
      expect(console.error).toHaveBeenCalledWith(
        'Password reset request failed',
        failure
      )
      expect(mockTransaction).not.toHaveBeenCalled()
      expect(mockEnqueueAccountEmail).not.toHaveBeenCalled()
    })

    it('counts verification resends per signed-in user', async () => {
      mockAuth.mockResolvedValueOnce({ user: { id: 'user-1' } })
      mockLimit.mockResolvedValueOnce([UNVERIFIED_USER])

      await resendEmailVerification()

      expect(mockConsumeRateLimit).toHaveBeenCalledWith(VERIFY_RULE, 'user-1')
    })

    it('refuses a limited verification resend and sends nothing', async () => {
      mockAuth.mockResolvedValueOnce({ user: { id: 'user-1' } })
      mockLimit.mockResolvedValueOnce([UNVERIFIED_USER])
      mockConsumeRateLimit.mockResolvedValueOnce({ allowed: false })

      await expect(resendEmailVerification()).resolves.toEqual({
        success: false,
        error: 'Слишком много писем. Попробуйте позже',
      })
      expect(mockTransaction).not.toHaveBeenCalled()
      expect(mockInsertValues).not.toHaveBeenCalled()
      expect(mockEnqueueAccountEmail).not.toHaveBeenCalled()
    })

    it('returns the generic resend failure and logs when the counter throws', async () => {
      const failure = new Error('db down')
      mockAuth.mockResolvedValueOnce({ user: { id: 'user-1' } })
      mockLimit.mockResolvedValueOnce([UNVERIFIED_USER])
      mockConsumeRateLimit.mockRejectedValueOnce(failure)

      await expect(resendEmailVerification()).resolves.toEqual({
        success: false,
        error: 'Не удалось отправить письмо. Попробуйте ещё раз',
      })
      expect(console.error).toHaveBeenCalledWith(
        'Email verification resend failed',
        failure
      )
      expect(mockEnqueueAccountEmail).not.toHaveBeenCalled()
    })
  })
})
