jest.mock('@/shared/auth', () => ({
  auth: jest.fn(),
}))

jest.mock('drizzle-orm', () => ({
  and: jest.fn(() => ({})),
  asc: jest.fn((column: string) => `${column} asc`),
  desc: jest.fn((column: string) => `${column} desc`),
  eq: jest.fn(() => ({})),
  inArray: jest.fn(() => ({})),
  isNull: jest.fn(() => ({})),
  or: jest.fn(() => ({})),
}))

jest.mock('../shared-budget-access', () => ({
  assertCanManageSharedBudgetExpense: jest.fn(),
  assertCanUseSharedBudget: jest.fn(),
  getSharedCategoryForExpense: jest.fn(),
}))

jest.mock('../pocket-helpers', () => ({
  assertCanUsePocket: jest.fn(),
  assertValidOperationAmount: jest.fn(),
  assertValidOperationDate: jest.fn(),
  POCKET_TRANSFER_CATEGORY: 'Перевод из кармана',
  POCKET_TRANSFER_EMOJI: '↗️',
}))

jest.mock('@/shared/db', () => {
  // insert(...).values(...).onConflictDoNothing(...).returning(...)
  const insertResult = (values: { id: string }) => ({
    onConflictDoNothing: () => ({
      returning: () => Promise.resolve([{ id: values.id }]),
    }),
  })
  const mocks = {
    deleteWhere: jest.fn(),
    expenseOrderBy: jest.fn(),
    insertValues: jest.fn(insertResult),
    membershipWhere: jest.fn(),
    categoryWhere: jest.fn(),
    expenseWhere: jest.fn(),
    updateSet: jest.fn(),
    updateWhere: jest.fn(),
  }

  const membershipSelect = {
    from: jest.fn(() => ({
      where: mocks.membershipWhere,
    })),
  }
  // getExpenses: select(...).from(...).leftJoin(...).leftJoin(...)
  // .where(...).orderBy(...) resolves to the rows expenseWhere returns.
  const expenseSelect = {
    from: jest.fn(() => ({
      leftJoin: jest.fn(() => ({
        leftJoin: jest.fn(() => ({
          where: (...where: unknown[]) => ({
            orderBy: (...order: unknown[]) => {
              mocks.expenseOrderBy(...order)
              return mocks.expenseWhere(...where)
            },
          }),
        })),
      })),
      where: mocks.expenseWhere,
    })),
  }

  const db = {
    select: jest
      .fn()
      .mockImplementationOnce(() => membershipSelect)
      .mockImplementation(() => expenseSelect),
    insert: jest.fn(() => ({
      values: mocks.insertValues,
    })),
    delete: jest.fn(() => ({
      where: mocks.deleteWhere,
    })),
    update: jest.fn(() => ({
      set: mocks.updateSet,
    })),
  }

  mocks.updateSet.mockReturnValue({ where: mocks.updateWhere })

  return {
    __mocks: mocks,
    db,
    expenses: {
      id: 'expense.id',
      userId: 'expense.userId',
      description: 'expense.description',
      amount: 'expense.amount',
      date: 'expense.date',
      category: 'expense.category',
      emoji: 'expense.emoji',
      projectId: 'expense.projectId',
      pocketId: 'expense.pocketId',
      sharedBudgetId: 'expense.sharedBudgetId',
      sharedBudgetCategoryId: 'expense.sharedBudgetCategoryId',
      operationType: 'expense.operationType',
      createdAt: 'expense.createdAt',
    },
    categories: {
      userId: 'category.userId',
      name: 'category.name',
      emoji: 'category.emoji',
    },
    sharedBudgetMembers: {
      sharedBudgetId: 'member.sharedBudgetId',
      userId: 'member.userId',
    },
    sharedBudgets: {
      id: 'sharedBudget.id',
      name: 'sharedBudget.name',
    },
    users: {
      id: 'user.id',
      name: 'user.name',
    },
  }
})

import { auth } from '@/shared/auth'

import {
  addExpense,
  deleteExpense,
  getExpenses,
  updateExpense,
} from '../expense-actions'
import { assertCanUsePocket } from '../pocket-helpers'
import {
  assertCanManageSharedBudgetExpense,
  assertCanUseSharedBudget,
  getSharedCategoryForExpense,
} from '../shared-budget-access'

describe('expense-actions shared budget access', () => {
  const dbModule = jest.requireMock('@/shared/db') as {
    db: { select: jest.Mock }
    __mocks: {
      deleteWhere: jest.Mock
      expenseOrderBy: jest.Mock
      expenseWhere: jest.Mock
      insertValues: jest.Mock
      membershipWhere: jest.Mock
      categoryWhere: jest.Mock
      updateSet: jest.Mock
      updateWhere: jest.Mock
    }
  }

  const makeMembershipSelect = () => ({
    from: jest.fn(() => ({ where: dbModule.__mocks.membershipWhere })),
  })

  const makeExpenseSelect = () => ({
    from: jest.fn(() => ({
      leftJoin: jest.fn(() => ({
        leftJoin: jest.fn(() => ({
          where: (...where: unknown[]) => ({
            orderBy: (...order: unknown[]) => {
              dbModule.__mocks.expenseOrderBy(...order)
              return dbModule.__mocks.expenseWhere(...where)
            },
          }),
        })),
      })),
      where: dbModule.__mocks.expenseWhere,
    })),
  })

  beforeEach(() => {
    jest.clearAllMocks()
    ;(auth as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } })

    dbModule.db.select.mockReset()
    dbModule.db.select.mockImplementation(makeExpenseSelect)
  })

  it('returns personal expenses plus shared expenses from memberships', async () => {
    dbModule.db.select
      .mockImplementationOnce(makeMembershipSelect)
      .mockImplementation(makeExpenseSelect)
    dbModule.__mocks.membershipWhere.mockResolvedValueOnce([
      { sharedBudgetId: 'shared-1' },
    ])
    dbModule.__mocks.expenseWhere.mockResolvedValueOnce([
      {
        id: 'personal-1',
        authorUserId: 'user-1',
        authorName: 'Ilya',
        description: 'Личный расход',
        amount: 500,
        date: '2026-06-15',
        category: 'Еда',
        emoji: '☕',
        projectId: null,
        sharedBudgetId: null,
        sharedBudgetCategoryId: null,
        sharedBudgetName: null,
        operationType: 'expense',
        createdAt: new Date('2026-06-15T09:00:00.000Z'),
      },
      {
        id: 'shared-expense-1',
        authorUserId: 'user-2',
        authorName: 'Partner',
        description: 'Общий расход',
        amount: 1200,
        date: '2026-06-15',
        category: 'Продукты',
        emoji: '🛒',
        projectId: null,
        sharedBudgetId: 'shared-1',
        sharedBudgetCategoryId: 'shared-category-1',
        sharedBudgetName: 'Общий бюджет',
        operationType: 'expense',
        createdAt: new Date('2026-06-15T08:00:00.000Z'),
      },
    ])

    const result = await getExpenses()

    expect(result).toEqual([
      expect.objectContaining({
        id: 'personal-1',
        sharedBudgetId: undefined,
      }),
      expect.objectContaining({
        id: 'shared-expense-1',
        authorUserId: 'user-2',
        sharedBudgetId: 'shared-1',
        sharedBudgetCategoryId: 'shared-category-1',
        sharedBudgetName: 'Общий бюджет',
      }),
    ])
  })

  it('returns rows in journal order with their creation time', async () => {
    dbModule.db.select
      .mockImplementationOnce(makeMembershipSelect)
      .mockImplementation(makeExpenseSelect)
    dbModule.__mocks.membershipWhere.mockResolvedValueOnce([])
    dbModule.__mocks.expenseWhere.mockResolvedValueOnce([
      {
        id: 'personal-1',
        authorUserId: 'user-1',
        authorName: 'Ilya',
        description: 'Личный расход',
        amount: 500,
        date: '2026-06-15',
        category: 'Еда',
        emoji: '☕',
        projectId: null,
        pocketId: null,
        sharedBudgetId: null,
        sharedBudgetCategoryId: null,
        sharedBudgetName: null,
        operationType: 'expense',
        createdAt: new Date('2026-06-15T09:30:00.000Z'),
      },
    ])

    await expect(getExpenses()).resolves.toEqual([
      expect.objectContaining({
        id: 'personal-1',
        createdAt: '2026-06-15T09:30:00.000Z',
      }),
    ])
    expect(dbModule.__mocks.expenseOrderBy).toHaveBeenCalledWith(
      'expense.date desc',
      'expense.createdAt desc',
      'expense.id asc'
    )
  })

  it('requires membership before adding a shared expense', async () => {
    ;(getSharedCategoryForExpense as jest.Mock).mockResolvedValueOnce({
      name: 'Общие продукты',
      emoji: '🛒',
    })

    await addExpense({
      description: 'Общий расход',
      amount: 900,
      date: '2026-06-15',
      category: 'Личная категория не используется',
      emoji: '❌',
      sharedBudgetId: 'shared-1',
      sharedBudgetCategoryId: 'shared-category-1',
    })

    expect(assertCanUseSharedBudget).toHaveBeenCalledWith('shared-1', 'user-1')
    expect(getSharedCategoryForExpense).toHaveBeenCalledWith(
      'shared-1',
      'shared-category-1',
      'user-1'
    )
    expect(dbModule.__mocks.insertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        sharedBudgetId: 'shared-1',
        sharedBudgetCategoryId: 'shared-category-1',
        userId: 'user-1',
        category: 'Общие продукты',
        emoji: '🛒',
      })
    )
  })

  it('rejects shared expenses without a shared category', async () => {
    await expect(
      addExpense({
        description: 'Общий расход',
        amount: 900,
        date: '2026-06-15',
        category: 'Еда',
        emoji: '☕',
        sharedBudgetId: 'shared-1',
      })
    ).rejects.toThrow('Shared expenses require a shared category')

    expect(getSharedCategoryForExpense).not.toHaveBeenCalled()
    expect(dbModule.__mocks.insertValues).not.toHaveBeenCalled()
  })

  it('rejects a shared category without a shared budget before writing', async () => {
    await expect(
      addExpense({
        description: 'Личный расход',
        amount: 900,
        date: '2026-06-15',
        category: 'Еда',
        emoji: '☕',
        sharedBudgetCategoryId: 'shared-category-1',
      })
    ).rejects.toThrow('Shared category requires a shared budget')

    expect(getSharedCategoryForExpense).not.toHaveBeenCalled()
    expect(dbModule.__mocks.insertValues).not.toHaveBeenCalled()
  })

  it('rejects an unknown operation type on creation before writing', async () => {
    await expect(
      addExpense({
        description: 'Доход',
        amount: 900,
        date: '2026-06-15',
        category: 'Еда',
        emoji: '☕',
        operationType: 'income' as never,
      })
    ).rejects.toThrow('Unknown operation type')

    expect(dbModule.__mocks.insertValues).not.toHaveBeenCalled()
  })

  it('rejects an unknown operation type on update before writing', async () => {
    await expect(
      updateExpense('expense-1', { operationType: 'income' as never })
    ).rejects.toThrow('Unknown operation type')

    expect(dbModule.__mocks.updateSet).not.toHaveBeenCalled()
  })

  it('rejects a 201-character description with a Russian message', async () => {
    await expect(
      addExpense({
        description: 'а'.repeat(201),
        amount: 100,
        date: '2026-06-15',
        category: 'Еда',
        emoji: '🍔',
      })
    ).rejects.toThrow('Комментарий не длиннее 200 символов')

    expect(dbModule.__mocks.insertValues).not.toHaveBeenCalled()
  })

  it('rejects a changed description over the limit on update', async () => {
    dbModule.__mocks.expenseWhere.mockResolvedValueOnce([
      {
        userId: 'user-1',
        projectId: null,
        sharedBudgetId: null,
        sharedBudgetCategoryId: null,
        operationType: 'expense',
        description: 'Кофе',
      },
    ])

    await expect(
      updateExpense('expense-1', { description: 'б'.repeat(201) })
    ).rejects.toThrow('Комментарий не длиннее 200 символов')
    expect(dbModule.__mocks.updateSet).not.toHaveBeenCalled()
  })

  it('keeps an unchanged legacy description longer than the limit', async () => {
    const legacy = 'в'.repeat(500)
    dbModule.__mocks.expenseWhere.mockResolvedValueOnce([
      {
        userId: 'user-1',
        projectId: null,
        sharedBudgetId: null,
        sharedBudgetCategoryId: null,
        operationType: 'expense',
        description: legacy,
      },
    ])

    await updateExpense('expense-1', { description: legacy, amount: 10 })

    expect(dbModule.__mocks.updateSet).toHaveBeenCalledWith(
      expect.objectContaining({ description: legacy, amount: 10 })
    )
  })

  it('rejects project operations linked to a shared budget', async () => {
    await expect(
      addExpense({
        description: 'Нельзя',
        amount: 900,
        date: '2026-06-15',
        category: 'Проектные деньги',
        emoji: '💼',
        operationType: 'project_withdrawal',
        projectId: 'project-1',
        sharedBudgetId: 'shared-1',
      })
    ).rejects.toThrow('Shared expenses cannot be linked to project operations')

    expect(assertCanUseSharedBudget).not.toHaveBeenCalled()
  })

  it('stores a pocket transfer as a non-expense operation with system metadata', async () => {
    const result = await addExpense({
      description: 'Вернул часть денег на расходы',
      amount: 1500,
      date: '2026-06-15',
      pocketId: 'pocket-1',
      operationType: 'pocket_transfer',
    })

    expect(assertCanUsePocket).toHaveBeenCalledWith('pocket-1', 'user-1')
    expect(dbModule.__mocks.insertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        pocketId: 'pocket-1',
        operationType: 'pocket_transfer',
        category: 'Перевод из кармана',
        emoji: '↗️',
        projectId: null,
        sharedBudgetId: null,
      })
    )
    expect(result).toMatchObject({
      pocketId: 'pocket-1',
      operationType: 'pocket_transfer',
      category: 'Перевод из кармана',
      emoji: '↗️',
    })
  })

  it('validates and stores a pocket purchase with the user category', async () => {
    dbModule.db.select.mockImplementationOnce(() => ({
      from: jest.fn(() => ({
        where: dbModule.__mocks.categoryWhere,
      })),
    }))
    dbModule.__mocks.categoryWhere.mockResolvedValueOnce([
      { name: 'Продукты', emoji: '🛒' },
    ])

    const result = await addExpense({
      description: 'Покупка из продуктового',
      amount: 540,
      date: '2026-06-15',
      category: 'Продукты',
      emoji: '❌',
      pocketId: 'pocket-1',
    })

    expect(dbModule.__mocks.insertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        pocketId: 'pocket-1',
        category: 'Продукты',
        emoji: '🛒',
        operationType: 'expense',
      })
    )
    expect(result.category).toBe('Продукты')
    expect(result.emoji).toBe('🛒')
  })

  it('round-trips the pocket link and transfer type from getExpenses', async () => {
    dbModule.db.select
      .mockImplementationOnce(makeMembershipSelect)
      .mockImplementation(makeExpenseSelect)
    dbModule.__mocks.membershipWhere.mockResolvedValueOnce([])
    dbModule.__mocks.expenseWhere.mockResolvedValueOnce([
      {
        id: 'transfer-1',
        authorUserId: 'user-1',
        authorName: 'Ilya',
        description: 'Перевод',
        amount: 500,
        date: '2026-06-15',
        category: 'Перевод из кармана',
        emoji: '↗️',
        projectId: null,
        pocketId: 'pocket-1',
        sharedBudgetId: null,
        sharedBudgetCategoryId: null,
        sharedBudgetName: null,
        operationType: 'pocket_transfer',
        createdAt: new Date('2026-06-15T09:00:00.000Z'),
      },
    ])

    await expect(getExpenses()).resolves.toEqual([
      expect.objectContaining({
        id: 'transfer-1',
        pocketId: 'pocket-1',
        operationType: 'pocket_transfer',
      }),
    ])
  })

  it('rejects a pocket link mixed with project or shared-budget scope before writing', async () => {
    await expect(
      addExpense({
        description: 'Несовместимая операция',
        amount: 100,
        date: '2026-06-15',
        category: 'Еда',
        emoji: '🍲',
        pocketId: 'pocket-1',
        projectId: 'project-1',
      })
    ).rejects.toThrow(
      'Pocket operations cannot be linked to projects or shared budgets'
    )

    expect(assertCanUsePocket).not.toHaveBeenCalled()
    expect(dbModule.__mocks.insertValues).not.toHaveBeenCalled()
  })

  it('allows a member to update a shared expense', async () => {
    dbModule.__mocks.expenseWhere.mockResolvedValueOnce([
      {
        userId: 'user-2',
        projectId: null,
        sharedBudgetId: 'shared-1',
        sharedBudgetCategoryId: 'shared-category-1',
        operationType: 'expense',
      },
    ])

    await updateExpense('expense-1', { amount: 1000 })

    expect(assertCanManageSharedBudgetExpense).toHaveBeenCalledWith(
      'shared-1',
      'user-1'
    )
    expect(dbModule.__mocks.updateSet).toHaveBeenCalledWith({ amount: 1000 })
  })

  it('lets the pocket owner reduce a transfer without converting its operation type', async () => {
    dbModule.__mocks.expenseWhere.mockResolvedValueOnce([
      {
        userId: 'user-1',
        projectId: null,
        pocketId: 'pocket-1',
        sharedBudgetId: null,
        sharedBudgetCategoryId: null,
        operationType: 'pocket_transfer',
      },
    ])

    await updateExpense('transfer-1', { amount: 0, date: '2026-06-16' })

    expect(assertCanUsePocket).toHaveBeenCalledWith('pocket-1', 'user-1')
    expect(dbModule.__mocks.updateSet).toHaveBeenCalledWith({
      amount: 0,
      date: '2026-06-16',
    })
  })

  it('prevents direct category metadata updates for shared expenses', async () => {
    dbModule.__mocks.expenseWhere.mockResolvedValueOnce([
      {
        userId: 'user-2',
        projectId: null,
        sharedBudgetId: 'shared-1',
        sharedBudgetCategoryId: 'shared-category-1',
        operationType: 'expense',
      },
    ])

    await expect(
      updateExpense('expense-1', { category: 'Личная', emoji: '❌' })
    ).rejects.toThrow('Shared expense category metadata cannot be changed')

    expect(dbModule.__mocks.updateSet).not.toHaveBeenCalled()
  })

  it('prevents non-authors from deleting private expenses', async () => {
    dbModule.__mocks.expenseWhere.mockResolvedValueOnce([
      {
        userId: 'user-2',
        sharedBudgetId: null,
      },
    ])

    await expect(deleteExpense('expense-1')).rejects.toThrow(
      'Expense not found'
    )
    expect(dbModule.__mocks.deleteWhere).not.toHaveBeenCalled()
  })

  it('rejects an amount change for an operation of an archived pocket', async () => {
    dbModule.__mocks.expenseWhere.mockResolvedValueOnce([
      {
        userId: 'user-1',
        projectId: null,
        pocketId: 'pocket-1',
        sharedBudgetId: null,
        sharedBudgetCategoryId: null,
        operationType: 'expense',
      },
    ])
    ;(assertCanUsePocket as jest.Mock).mockRejectedValueOnce(
      new Error('Pocket is archived')
    )

    await expect(updateExpense('purchase-1', { amount: 900 })).rejects.toThrow(
      'Pocket is archived'
    )
    expect(dbModule.__mocks.updateSet).not.toHaveBeenCalled()
  })

  describe('updateExpense of a pocket operation', () => {
    const pocketPurchase = {
      userId: 'user-1',
      amount: 540,
      projectId: null,
      pocketId: 'pocket-1',
      sharedBudgetId: null,
      sharedBudgetCategoryId: null,
      operationType: 'expense',
      description: 'Покупка',
    }

    const mockCategoryLookup = (
      rows: Array<{ name: string; emoji: string }>
    ) => {
      dbModule.db.select
        .mockImplementationOnce(makeExpenseSelect)
        .mockImplementationOnce(() => ({
          from: jest.fn(() => ({ where: dbModule.__mocks.categoryWhere })),
        }))
      dbModule.__mocks.expenseWhere.mockResolvedValueOnce([pocketPurchase])
      dbModule.__mocks.categoryWhere.mockResolvedValueOnce(rows)
    }

    it('stores the name and emoji of the user category, not the client emoji', async () => {
      mockCategoryLookup([{ name: 'Продукты', emoji: '🛒' }])

      await updateExpense('purchase-1', { category: 'Продукты', emoji: '❌' })

      expect(dbModule.__mocks.categoryWhere).toHaveBeenCalledTimes(1)
      expect(dbModule.__mocks.updateSet).toHaveBeenCalledWith({
        category: 'Продукты',
        emoji: '🛒',
      })
    })

    it('looks the category up among the categories of the signed-in user', async () => {
      const drizzle = jest.requireMock('drizzle-orm') as {
        and: jest.Mock
        eq: jest.Mock
      }
      drizzle.and.mockImplementation((...conditions: unknown[]) => ({
        and: conditions,
      }))
      drizzle.eq.mockImplementation((column: unknown, value: unknown) => ({
        eq: [column, value],
      }))
      mockCategoryLookup([{ name: 'Продукты', emoji: '🛒' }])

      try {
        await updateExpense('purchase-1', { category: 'Продукты' })
      } finally {
        drizzle.and.mockImplementation(() => ({}))
        drizzle.eq.mockImplementation(() => ({}))
      }

      expect(dbModule.__mocks.categoryWhere).toHaveBeenCalledWith({
        and: [
          { eq: ['category.userId', 'user-1'] },
          { eq: ['category.name', 'Продукты'] },
        ],
      })
    })

    it('rejects a category the user does not have before writing', async () => {
      mockCategoryLookup([])

      await expect(
        updateExpense('purchase-1', { category: 'Нет такой', emoji: '❌' })
      ).rejects.toThrow('Pocket purchase category not found')
      expect(dbModule.__mocks.updateSet).not.toHaveBeenCalled()
    })

    it.each([
      ['the pocket link', { pocketId: 'pocket-2' }],
      ['the operation type', { operationType: 'project_return' as const }],
      ['the project link', { projectId: 'project-1' }],
    ])('rejects a change of %s before writing', async (_label, patch) => {
      dbModule.__mocks.expenseWhere.mockResolvedValueOnce([pocketPurchase])

      await expect(updateExpense('purchase-1', patch)).rejects.toThrow(
        'Pocket operation type and link cannot be changed'
      )
      expect(dbModule.__mocks.updateSet).not.toHaveBeenCalled()
    })

    it('rejects category metadata on a pocket transfer before writing', async () => {
      dbModule.__mocks.expenseWhere.mockResolvedValueOnce([
        { ...pocketPurchase, operationType: 'pocket_transfer' },
      ])

      await expect(
        updateExpense('transfer-1', { category: 'Продукты' })
      ).rejects.toThrow('Pocket transfer category metadata cannot be changed')
      expect(dbModule.__mocks.updateSet).not.toHaveBeenCalled()
    })

    it('rejects turning an operation without a pocket into a pocket transfer', async () => {
      dbModule.__mocks.expenseWhere.mockResolvedValueOnce([
        { ...pocketPurchase, pocketId: null },
      ])

      await expect(
        updateExpense('expense-1', { operationType: 'pocket_transfer' })
      ).rejects.toThrow('Pocket transfer requires an existing pocket link')
      expect(dbModule.__mocks.updateSet).not.toHaveBeenCalled()
    })
  })

  it('rejects deleting an operation of an archived pocket', async () => {
    dbModule.__mocks.expenseWhere.mockResolvedValueOnce([
      { userId: 'user-1', sharedBudgetId: null, pocketId: 'pocket-1' },
    ])
    ;(assertCanUsePocket as jest.Mock).mockRejectedValueOnce(
      new Error('Pocket is archived')
    )

    await expect(deleteExpense('purchase-1')).rejects.toThrow(
      'Pocket is archived'
    )
    expect(assertCanUsePocket).toHaveBeenCalledWith('pocket-1', 'user-1')
    expect(dbModule.__mocks.deleteWhere).not.toHaveBeenCalled()
  })
})
