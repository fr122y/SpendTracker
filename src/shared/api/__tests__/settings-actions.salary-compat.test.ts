jest.mock('@/shared/auth', () => ({
  auth: jest.fn(),
}))

jest.mock('drizzle-orm', () => ({
  and: jest.fn((...args: unknown[]) => args),
  asc: jest.fn((value: unknown) => value),
  eq: jest.fn((...args: unknown[]) => args),
}))

jest.mock('@/shared/db', () => {
  const updateReturning = jest.fn()
  const mocks = {
    currentSettings: jest.fn(),
    legacyBuckets: jest.fn(),
    updateReturning,
    txUpdateSet: jest.fn(() => ({
      where: jest.fn(() => ({ returning: updateReturning })),
    })),
    directUpdateSet: jest.fn(() => ({
      where: jest.fn(() => ({ returning: updateReturning })),
    })),
  }
  let transactionSelectCount = 0
  const allocationBuckets = {
    id: 'allocation_bucket.id',
    userId: 'allocation_bucket.userId',
    basis: 'allocation_bucket.basis',
    percentage: 'allocation_bucket.percentage',
    amountKopecks: 'allocation_bucket.amountKopecks',
  }
  const userSettings = {
    userId: 'user_settings.userId',
    salary: 'user_settings.salary',
  }
  const tx = {
    select: jest.fn(() => {
      transactionSelectCount += 1
      const isCurrentSettingsQuery = transactionSelectCount === 1
      return {
        from: jest.fn(() => ({
          where: jest.fn(() =>
            isCurrentSettingsQuery
              ? { for: mocks.currentSettings }
              : mocks.legacyBuckets()
          ),
        })),
      }
    }),
    update: jest.fn(() => ({ set: mocks.txUpdateSet })),
  }

  return {
    __mocks: mocks,
    allocationBuckets,
    userSettings,
    weeklyBudgetLimits: {
      userId: 'weeklyBudgetLimit.userId',
      effectiveWeekStart: 'weeklyBudgetLimit.effectiveWeekStart',
    },
    db: {
      select: jest.fn(),
      update: jest.fn(() => ({ set: mocks.directUpdateSet })),
      transaction: jest.fn(
        async (callback: (transaction: typeof tx) => unknown) => {
          transactionSelectCount = 0
          return callback(tx)
        }
      ),
      insert: jest.fn(),
    },
  }
})

import { auth } from '@/shared/auth'

import { updateSettings } from '../settings-actions'

describe('updateSettings legacy allocation compatibility', () => {
  const dbModule = jest.requireMock('@/shared/db') as {
    __mocks: {
      currentSettings: jest.Mock
      legacyBuckets: jest.Mock
      txUpdateSet: jest.Mock
      directUpdateSet: jest.Mock
      updateReturning: jest.Mock
    }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    dbModule.__mocks.currentSettings.mockResolvedValue([{ salary: 80_000 }])
    dbModule.__mocks.legacyBuckets.mockResolvedValue([])
    dbModule.__mocks.updateReturning.mockResolvedValue([{ userId: 'user-1' }])
    ;(auth as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } })
  })

  it('converts legacy amounts at the old salary before changing income', async () => {
    dbModule.__mocks.legacyBuckets.mockResolvedValueOnce([
      { id: 'bucket-1', amountKopecks: 1_500_000 },
    ])

    await updateSettings({ salary: 100_000 })

    expect(dbModule.__mocks.txUpdateSet).toHaveBeenNthCalledWith(1, {
      percentage: 18.75,
      basis: 'percentage',
      amountKopecks: null,
    })
    expect(dbModule.__mocks.txUpdateSet).toHaveBeenNthCalledWith(2, {
      salary: 100_000,
    })
  })

  it('uses the first positive salary to convert legacy amounts saved before income', async () => {
    dbModule.__mocks.currentSettings.mockResolvedValueOnce([{ salary: 0 }])
    dbModule.__mocks.legacyBuckets.mockResolvedValueOnce([
      { id: 'bucket-1', amountKopecks: 1_500_000 },
    ])

    await updateSettings({ salary: 80_000 })

    expect(dbModule.__mocks.txUpdateSet).toHaveBeenNthCalledWith(1, {
      percentage: 18.75,
      basis: 'percentage',
      amountKopecks: null,
    })
    expect(dbModule.__mocks.txUpdateSet).toHaveBeenNthCalledWith(2, {
      salary: 80_000,
    })
  })

  it('keeps legacy amount rows intact if neither salary is positive', async () => {
    dbModule.__mocks.currentSettings.mockResolvedValueOnce([{ salary: 0 }])
    dbModule.__mocks.legacyBuckets.mockResolvedValueOnce([
      { id: 'bucket-1', amountKopecks: 1_500_000 },
    ])

    await expect(updateSettings({ salary: 0 })).rejects.toThrow(
      'положительного дохода'
    )
    expect(dbModule.__mocks.txUpdateSet).not.toHaveBeenCalled()
  })

  it('continues to update non-salary settings without the compatibility transaction', async () => {
    await updateSettings({ salaryDay: 15 })

    expect(dbModule.__mocks.directUpdateSet).toHaveBeenCalledWith({
      salaryDay: 15,
    })
    expect(dbModule.__mocks.txUpdateSet).not.toHaveBeenCalled()
  })

  it.each([
    { salaryDay: 0 },
    { salaryDay: 32 },
    { salaryDay: 10.5 },
    { advanceDay: 35 },
    { advanceDay: -1 },
  ])('rejects an out-of-range payday %p without updating', async (data) => {
    await expect(updateSettings(data)).rejects.toThrow('от 1 до 31')
    expect(dbModule.__mocks.directUpdateSet).not.toHaveBeenCalled()
  })

  it('fails instead of reporting success when no settings row was updated', async () => {
    dbModule.__mocks.updateReturning.mockResolvedValueOnce([])

    await expect(updateSettings({ salaryDay: 15 })).rejects.toThrow(
      'Settings row not found'
    )
  })

  it('fails the salary transaction when no settings row was updated', async () => {
    dbModule.__mocks.currentSettings.mockResolvedValueOnce([])
    dbModule.__mocks.updateReturning.mockResolvedValueOnce([])

    await expect(updateSettings({ salary: 50_000 })).rejects.toThrow(
      'Settings row not found'
    )
  })

  it('accepts payday 31 for every month', async () => {
    await updateSettings({ advanceDay: 31 })

    expect(dbModule.__mocks.directUpdateSet).toHaveBeenCalledWith({
      advanceDay: 31,
    })
  })
})

describe('updateSettings field whitelist', () => {
  const dbModule = jest.requireMock('@/shared/db') as {
    db: { update: jest.Mock; transaction: jest.Mock }
    __mocks: {
      currentSettings: jest.Mock
      legacyBuckets: jest.Mock
      txUpdateSet: jest.Mock
      directUpdateSet: jest.Mock
      updateReturning: jest.Mock
    }
  }
  const extraKeys = {
    id: 'forged-id',
    userId: 'other-user',
    createdAt: new Date('2000-01-01'),
    unknownColumn: 'x',
  }

  beforeEach(() => {
    jest.clearAllMocks()
    dbModule.__mocks.currentSettings.mockResolvedValue([{ salary: 80_000 }])
    dbModule.__mocks.legacyBuckets.mockResolvedValue([])
    dbModule.__mocks.updateReturning.mockResolvedValue([{ userId: 'user-1' }])
    ;(auth as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } })
  })

  it('drops non-whitelisted keys on the transaction branch', async () => {
    await updateSettings({
      salary: 100_000,
      salaryDay: 5,
      ...extraKeys,
    } as unknown as Parameters<typeof updateSettings>[0])

    expect(dbModule.__mocks.txUpdateSet).toHaveBeenCalledTimes(1)
    expect(dbModule.__mocks.txUpdateSet).toHaveBeenCalledWith({
      salary: 100_000,
      salaryDay: 5,
    })
  })

  it('drops non-whitelisted keys on the direct branch', async () => {
    await updateSettings({
      advanceDay: 20,
      ...extraKeys,
    } as unknown as Parameters<typeof updateSettings>[0])

    expect(dbModule.__mocks.directUpdateSet).toHaveBeenCalledTimes(1)
    expect(dbModule.__mocks.directUpdateSet).toHaveBeenCalledWith({
      advanceDay: 20,
    })
  })

  it('issues no update when only non-whitelisted keys are sent', async () => {
    await expect(
      updateSettings(
        extraKeys as unknown as Parameters<typeof updateSettings>[0]
      )
    ).resolves.toBeUndefined()

    expect(dbModule.db.update).not.toHaveBeenCalled()
    expect(dbModule.db.transaction).not.toHaveBeenCalled()
  })
})
