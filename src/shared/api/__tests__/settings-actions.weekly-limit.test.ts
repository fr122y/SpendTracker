jest.mock('@/shared/auth', () => ({
  auth: jest.fn(),
}))

jest.mock('drizzle-orm', () => ({
  and: jest.fn((...args: unknown[]) => args),
  asc: jest.fn((value: unknown) => value),
  eq: jest.fn((...args: unknown[]) => args),
}))

jest.mock('@/shared/db', () => {
  const directUpdateReturning = jest.fn()
  const mocks = {
    insertValues: jest.fn(() => ({ onConflictDoUpdate: jest.fn() })),
    directUpdateReturning,
    directUpdateSet: jest.fn(() => ({
      where: jest.fn(() => ({ returning: directUpdateReturning })),
    })),
  }

  return {
    __mocks: mocks,
    allocationBuckets: {},
    userSettings: { userId: 'user_settings.userId' },
    weeklyBudgetLimits: {
      userId: 'weeklyBudgetLimit.userId',
      effectiveWeekStart: 'weeklyBudgetLimit.effectiveWeekStart',
      amount: 'weeklyBudgetLimit.amount',
    },
    db: {
      select: jest.fn(),
      update: jest.fn(() => ({ set: mocks.directUpdateSet })),
      transaction: jest.fn(),
      insert: jest.fn(() => ({ values: mocks.insertValues })),
    },
  }
})

import { auth } from '@/shared/auth'

import {
  getSettings,
  setWeeklyLimitForWeek,
  updateSettings,
} from '../settings-actions'

describe('weekly limit server validation', () => {
  const dbModule = jest.requireMock('@/shared/db') as {
    __mocks: {
      insertValues: jest.Mock
      directUpdateSet: jest.Mock
      directUpdateReturning: jest.Mock
    }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    dbModule.__mocks.directUpdateReturning.mockResolvedValue([
      { userId: 'user-1' },
    ])
    ;(auth as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } })
  })

  it('stores a positive limit for the client-provided Monday', async () => {
    await setWeeklyLimitForWeek('2026-10-12', 8000)

    expect(dbModule.__mocks.insertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        effectiveWeekStart: '2026-10-12',
        amount: 8000,
      })
    )
  })

  it('rounds the limit to kopecks before storing it', async () => {
    await setWeeklyLimitForWeek('2026-10-12', 8000.126)

    expect(dbModule.__mocks.insertValues).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 8000.13 })
    )
  })

  it.each([0, -100, 100_000_000.01, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects limit %p with a Russian error and stores nothing',
    async (amount) => {
      await expect(setWeeklyLimitForWeek('2026-10-12', amount)).rejects.toThrow(
        'Лимит должен быть больше 0'
      )
      expect(dbModule.__mocks.insertValues).not.toHaveBeenCalled()
    }
  )

  it.each([
    '2026-10-13',
    '2026-10-18',
    '12.10.2026',
    '2026-1-12',
    '2026-02-30',
  ])(
    'rejects week start %p that is not a Monday in YYYY-MM-DD',
    async (weekStart) => {
      await expect(setWeeklyLimitForWeek(weekStart, 8000)).rejects.toThrow(
        'понедельником'
      )
      expect(dbModule.__mocks.insertValues).not.toHaveBeenCalled()
    }
  )

  it('uses the client Monday instead of the server clock in updateSettings', async () => {
    // A user in UTC+10 on Monday morning is still on Sunday in UTC.
    jest.useFakeTimers().setSystemTime(new Date('2026-10-11T22:30:00Z'))
    try {
      await updateSettings({
        weeklyLimit: 5000,
        weeklyLimitWeekStart: '2026-10-12',
      })
    } finally {
      jest.useRealTimers()
    }

    expect(dbModule.__mocks.insertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        effectiveWeekStart: '2026-10-12',
        amount: 5000,
      })
    )
  })

  it('rejects a weekly limit in updateSettings without a client week start', async () => {
    await expect(
      updateSettings({ weeklyLimit: 5000, salaryDay: 15 })
    ).rejects.toThrow('понедельником')
    expect(dbModule.__mocks.insertValues).not.toHaveBeenCalled()
    expect(dbModule.__mocks.directUpdateSet).not.toHaveBeenCalled()
  })

  it.each([-1, 100_000_000.01, Number.NaN])(
    'rejects salary %p in updateSettings before any write',
    async (salary) => {
      await expect(updateSettings({ salary })).rejects.toThrow(
        'Доход должен быть от 0 до 100 000 000 ₽'
      )
      expect(dbModule.__mocks.directUpdateSet).not.toHaveBeenCalled()
    }
  )

  it('rejects a zero weekly limit in updateSettings before any write', async () => {
    await expect(
      updateSettings({ weeklyLimit: 0, weeklyLimitWeekStart: '2026-10-12' })
    ).rejects.toThrow('Лимит должен быть больше 0')
    expect(dbModule.__mocks.insertValues).not.toHaveBeenCalled()
  })
})

describe('getSettings weekly limit history', () => {
  const dbModule = jest.requireMock('@/shared/db') as {
    db: { select: jest.Mock }
  }

  function mockSettingsRows(
    weeklyLimit: number,
    persisted: { effectiveWeekStart: string; amount: number }[]
  ) {
    dbModule.db.select
      .mockImplementationOnce(() => ({
        from: () => ({
          where: () =>
            Promise.resolve([
              { weeklyLimit, salaryDay: 10, advanceDay: 25, salary: 0 },
            ]),
        }),
      }))
      .mockImplementationOnce(() => ({
        from: () => ({
          where: () => ({ orderBy: () => Promise.resolve(persisted) }),
        }),
      }))
  }

  beforeEach(() => {
    jest.clearAllMocks()
    ;(auth as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } })
  })

  it('keeps the default limit for weeks before the first change of a new user', async () => {
    // A new user has no baseline row: seeding writes only user_settings.
    mockSettingsRows(10000, [
      { effectiveWeekStart: '2026-10-12', amount: 8000 },
    ])

    const settings = await getSettings()

    expect(settings.weeklyLimits).toEqual([
      { effectiveWeekStart: '1970-01-05', amount: 10000 },
      { effectiveWeekStart: '2026-10-12', amount: 8000 },
    ])
  })

  it('does not add a second baseline when the history already has one', async () => {
    mockSettingsRows(10000, [
      { effectiveWeekStart: '1970-01-05', amount: 7000 },
      { effectiveWeekStart: '2026-10-12', amount: 8000 },
    ])

    const settings = await getSettings()

    expect(settings.weeklyLimits).toEqual([
      { effectiveWeekStart: '1970-01-05', amount: 7000 },
      { effectiveWeekStart: '2026-10-12', amount: 8000 },
    ])
  })

  it('uses the stored default as the only limit when there is no history', async () => {
    mockSettingsRows(12000, [])

    const settings = await getSettings()

    expect(settings.weeklyLimits).toEqual([
      { effectiveWeekStart: '1970-01-05', amount: 12000 },
    ])
    expect(settings.weeklyLimit).toBe(12000)
  })
})
