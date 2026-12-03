jest.mock('server-only', () => ({}), { virtual: true })

jest.mock('@/shared/auth', () => ({
  auth: jest.fn(),
}))

jest.mock('drizzle-orm', () => ({
  and: jest.fn(() => ({})),
  asc: jest.fn(() => ({})),
  eq: jest.fn(() => ({})),
  inArray: jest.fn(() => ({})),
  isNull: jest.fn(() => ({})),
}))

jest.mock('@/shared/db', () => {
  const mocks = {
    insertValues: jest.fn(),
    orderBy: jest.fn(),
    selectWhere: jest.fn(),
    txInsertValues: jest.fn(),
    txUpdateSet: jest.fn(),
    txUpdateWhere: jest.fn(),
    updateSet: jest.fn(),
    updateWhere: jest.fn(),
  }

  const makeSelect = () => ({
    from: jest.fn(() => ({
      innerJoin: jest.fn(() => ({
        where: mocks.selectWhere,
      })),
      where: mocks.selectWhere,
    })),
  })

  const db = {
    select: jest.fn(makeSelect),
    insert: jest.fn(() => ({
      values: mocks.insertValues,
    })),
    update: jest.fn(() => ({
      set: mocks.updateSet,
    })),
    transaction: jest.fn(async (callback) =>
      callback({
        insert: jest.fn(() => ({
          values: mocks.txInsertValues,
        })),
        update: jest.fn(() => ({
          set: mocks.txUpdateSet,
        })),
      })
    ),
  }

  mocks.updateSet.mockReturnValue({ where: mocks.updateWhere })
  mocks.txUpdateSet.mockReturnValue({ where: mocks.txUpdateWhere })

  return {
    __mocks: mocks,
    db,
    categories: {
      userId: 'category.userId',
      name: 'category.name',
      emoji: 'category.emoji',
    },
    sharedBudgetCategories: {
      id: 'sharedCategory.id',
      sharedBudgetId: 'sharedCategory.sharedBudgetId',
      name: 'sharedCategory.name',
      emoji: 'sharedCategory.emoji',
    },
    sharedBudgetMembers: {
      sharedBudgetId: 'member.sharedBudgetId',
      userId: 'member.userId',
      role: 'member.role',
      isActive: 'member.isActive',
      joinedAt: 'member.joinedAt',
    },
    sharedBudgets: {
      id: 'sharedBudget.id',
      name: 'sharedBudget.name',
      createdByUserId: 'sharedBudget.createdByUserId',
      archivedAt: 'sharedBudget.archivedAt',
      createdAt: 'sharedBudget.createdAt',
    },
    sharedBudgetWeeklyLimits: {
      id: 'limit.id',
      sharedBudgetId: 'limit.sharedBudgetId',
      effectiveWeekStart: 'limit.effectiveWeekStart',
      amount: 'limit.amount',
    },
    users: {
      id: 'user.id',
      name: 'user.name',
      email: 'user.email',
    },
  }
})

import { auth } from '@/shared/auth'

import { getSharedCategoryForExpense } from '../shared-budget-access'
import {
  archiveSharedBudget,
  createSharedBudget,
  setActiveSharedBudget,
  setSharedWeeklyLimitForWeek,
} from '../shared-budget-actions'

describe('shared-budget-actions', () => {
  const dbModule = jest.requireMock('@/shared/db') as {
    __mocks: {
      orderBy: jest.Mock
      selectWhere: jest.Mock
      txInsertValues: jest.Mock
      txUpdateSet: jest.Mock
      txUpdateWhere: jest.Mock
    }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    ;(auth as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } })
  })

  it('creates a shared budget with owner membership and initial limit', async () => {
    dbModule.__mocks.selectWhere
      .mockResolvedValueOnce([
        { name: 'Продукты', emoji: '🛒' },
        { name: 'Кафе', emoji: '☕' },
      ])
      .mockReturnValueOnce({ orderBy: dbModule.__mocks.orderBy })
      .mockResolvedValueOnce([
        {
          sharedBudgetId: 'shared-1',
          userId: 'user-1',
          name: 'Ilya',
          email: 'ilya@example.com',
          role: 'owner',
          isActive: true,
          joinedAt: new Date('2026-06-15T00:00:00.000Z'),
        },
      ])
      .mockReturnValueOnce({ orderBy: dbModule.__mocks.orderBy })
    dbModule.__mocks.orderBy
      .mockResolvedValueOnce([
        {
          id: 'shared-1',
          name: 'Общий бюджет',
          createdByUserId: 'user-1',
          archivedAt: null,
          createdAt: new Date('2026-06-15T00:00:00.000Z'),
          role: 'owner',
          isActive: true,
        },
      ])
      .mockResolvedValueOnce([
        {
          sharedBudgetId: 'shared-1',
          effectiveWeekStart: '2026-06-15',
          amount: 8000,
        },
      ])

    const result = await createSharedBudget({
      name: '  Общий бюджет  ',
      initialWeeklyLimit: 8000,
      effectiveWeekStart: '2026-06-15',
    })

    expect(dbModule.__mocks.txUpdateSet).toHaveBeenCalledWith({
      isActive: false,
    })
    expect(dbModule.__mocks.txInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Общий бюджет',
        createdByUserId: 'user-1',
      })
    )
    expect(dbModule.__mocks.txInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'owner',
        isActive: true,
        userId: 'user-1',
      })
    )
    expect(dbModule.__mocks.txInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        effectiveWeekStart: '2026-06-15',
        amount: 8000,
      })
    )
    expect(dbModule.__mocks.txInsertValues).toHaveBeenCalledWith([
      expect.objectContaining({
        sharedBudgetId: expect.any(String),
        name: 'Продукты',
        emoji: '🛒',
      }),
      expect.objectContaining({
        sharedBudgetId: expect.any(String),
        name: 'Кафе',
        emoji: '☕',
      }),
    ])
    expect(result).toEqual(
      expect.objectContaining({
        name: 'Общий бюджет',
        role: 'owner',
        isActive: true,
      })
    )
  })

  it('rejects archive when the current user is only a member', async () => {
    dbModule.__mocks.selectWhere.mockResolvedValueOnce([
      { role: 'member', archivedAt: null },
    ])

    await expect(archiveSharedBudget('shared-1')).rejects.toThrow(
      'Only the shared budget owner can perform this action'
    )
  })

  it('switches active shared budget for the current user', async () => {
    dbModule.__mocks.selectWhere.mockResolvedValueOnce([
      { role: 'member', archivedAt: null },
    ])

    await setActiveSharedBudget('shared-1')

    expect(dbModule.__mocks.txUpdateSet).toHaveBeenCalledWith({
      isActive: false,
    })
    expect(dbModule.__mocks.txUpdateSet).toHaveBeenCalledWith({
      isActive: true,
    })
  })

  it.each([0, -100, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects creating a shared budget with limit %p before any write',
    async (initialWeeklyLimit) => {
      const { db } = jest.requireMock('@/shared/db') as {
        db: { select: jest.Mock; insert: jest.Mock; transaction: jest.Mock }
      }

      await expect(
        createSharedBudget({
          name: 'Семья',
          initialWeeklyLimit,
          effectiveWeekStart: '2026-10-12',
        })
      ).rejects.toThrow('Лимит должен быть больше 0')
      expect(db.select).not.toHaveBeenCalled()
      expect(db.insert).not.toHaveBeenCalled()
      expect(db.transaction).not.toHaveBeenCalled()
    }
  )

  it.each([0, -100, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects editing a shared weekly limit to %p before any write',
    async (amount) => {
      const { db } = jest.requireMock('@/shared/db') as {
        db: { select: jest.Mock; insert: jest.Mock }
      }

      await expect(
        setSharedWeeklyLimitForWeek('shared-1', '2026-10-12', amount)
      ).rejects.toThrow('Лимит должен быть больше 0')
      expect(db.select).not.toHaveBeenCalled()
      expect(db.insert).not.toHaveBeenCalled()
    }
  )

  it.each(['', '2026-10-13', '2026-10-12T00:00:00Z', 'понедельник'])(
    'rejects creating a shared budget from week start %p before any write',
    async (effectiveWeekStart) => {
      const { db } = jest.requireMock('@/shared/db') as {
        db: { select: jest.Mock; insert: jest.Mock; transaction: jest.Mock }
      }

      await expect(
        createSharedBudget({
          name: 'Семья',
          initialWeeklyLimit: 10_000,
          effectiveWeekStart,
        })
      ).rejects.toThrow(
        'Начало недели должно быть понедельником в формате ГГГГ-ММ-ДД'
      )
      expect(db.select).not.toHaveBeenCalled()
      expect(db.transaction).not.toHaveBeenCalled()
    }
  )

  it.each(['', '2026-10-13'])(
    'rejects editing a shared weekly limit from week start %p before any read',
    async (effectiveWeekStart) => {
      const { db } = jest.requireMock('@/shared/db') as {
        db: { select: jest.Mock; insert: jest.Mock }
      }

      await expect(
        setSharedWeeklyLimitForWeek('shared-1', effectiveWeekStart, 10_000)
      ).rejects.toThrow(
        'Начало недели должно быть понедельником в формате ГГГГ-ММ-ДД'
      )
      expect(db.select).not.toHaveBeenCalled()
      expect(db.insert).not.toHaveBeenCalled()
    }
  )

  it('rejects an 81-character shared budget name before any write', async () => {
    const { db } = jest.requireMock('@/shared/db') as {
      db: { select: jest.Mock; transaction: jest.Mock }
    }

    await expect(
      createSharedBudget({
        name: ` ${'с'.repeat(81)} `,
        initialWeeklyLimit: 10_000,
        effectiveWeekStart: '2026-10-12',
      })
    ).rejects.toThrow('Название общего бюджета не длиннее 80 символов')
    expect(db.select).not.toHaveBeenCalled()
    expect(db.transaction).not.toHaveBeenCalled()
  })
})

describe('shared-budget-access getSharedCategoryForExpense', () => {
  const dbModule = jest.requireMock('@/shared/db') as {
    __mocks: { selectWhere: jest.Mock }
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('resolves category metadata for a shared expense after membership check', async () => {
    dbModule.__mocks.selectWhere
      .mockResolvedValueOnce([{ role: 'member', archivedAt: null }])
      .mockResolvedValueOnce([{ name: 'Общие продукты', emoji: '🛒' }])

    const result = await getSharedCategoryForExpense(
      'shared-1',
      'shared-category-1',
      'user-1'
    )

    expect(dbModule.__mocks.selectWhere).toHaveBeenCalledTimes(2)
    expect(result).toEqual({ name: 'Общие продукты', emoji: '🛒' })
  })

  it('rejects non-members before reading the category', async () => {
    dbModule.__mocks.selectWhere.mockResolvedValueOnce([])

    await expect(
      getSharedCategoryForExpense('shared-1', 'shared-category-1', 'user-2')
    ).rejects.toThrow('Shared budget not found')
    expect(dbModule.__mocks.selectWhere).toHaveBeenCalledTimes(1)
  })

  it('rejects archived shared budgets', async () => {
    dbModule.__mocks.selectWhere.mockResolvedValueOnce([
      { role: 'member', archivedAt: new Date('2026-06-15T00:00:00.000Z') },
    ])

    await expect(
      getSharedCategoryForExpense('shared-1', 'shared-category-1', 'user-1')
    ).rejects.toThrow('Shared budget is archived')
  })

  it('rejects missing, archived, or foreign shared categories for expenses', async () => {
    dbModule.__mocks.selectWhere
      .mockResolvedValueOnce([{ role: 'member', archivedAt: null }])
      .mockResolvedValueOnce([])

    await expect(
      getSharedCategoryForExpense('shared-1', 'shared-category-2', 'user-1')
    ).rejects.toThrow('Shared category not found')
  })
})
