import {
  getMonthlyExpenses,
  getDailyExpenses,
  getDailyOperations,
  getDailyExpenseTotal,
  getPocketMonthSummary,
  getScopedExpenses,
  getScopedOperations,
  getCategoryStats,
  getPersonalExpenses,
  getProjectExpenses,
  getProjectCashOnHand,
  getProjectOperations,
  getProjectSpent,
  getWeeklyBudgetCoverage,
  getSharedWeeklyBudgetCoverage,
  getEffectiveWeeklyLimit,
  getWeekBoundaries,
  getWeeklyBudgetSummary,
  isValidWeeklyLimitAmount,
  isWeekStartDate,
} from '../finance-selectors'

import type { Expense } from '@/shared/types'

const mockExpenses: Expense[] = [
  {
    id: '1',
    description: 'Молоко',
    amount: 100,
    date: '2024-01-15',
    category: 'Продукты',
    emoji: '🛒',
  },
  {
    id: '2',
    description: 'Хлеб',
    amount: 50,
    date: '2024-01-15',
    category: 'Продукты',
    emoji: '🛒',
  },
  {
    id: '3',
    description: 'Метро',
    amount: 200,
    date: '2024-01-16',
    category: 'Транспорт',
    emoji: '🚌',
  },
  {
    id: '4',
    description: 'Кино',
    amount: 500,
    date: '2024-01-20',
    category: 'Развлечения',
    emoji: '🎬',
  },
  {
    id: '5',
    description: 'Такси',
    amount: 300,
    date: '2024-02-01',
    category: 'Транспорт',
    emoji: '🚌',
  },
  {
    id: '6',
    description: 'Материалы',
    amount: 700,
    date: '2024-01-16',
    category: 'Ремонт',
    emoji: '🔨',
    projectId: 'project-1',
  },
  {
    id: '7',
    description: 'Взял на материалы',
    amount: 1000,
    date: '2024-01-15',
    category: 'Проектные деньги',
    emoji: '💼',
    projectId: 'project-1',
    operationType: 'project_withdrawal',
  },
  {
    id: '8',
    description: 'Вернул остаток',
    amount: 100,
    date: '2024-01-17',
    category: 'Проектные деньги',
    emoji: '💼',
    projectId: 'project-1',
    operationType: 'project_return',
  },
]

describe('getMonthlyExpenses', () => {
  it('should return expenses for the specified month', () => {
    const date = new Date('2024-01-15')
    const result = getMonthlyExpenses(mockExpenses, date)

    expect(result).toHaveLength(5)
    expect(result.every((e) => e.date.startsWith('2024-01'))).toBe(true)
  })

  it('should return empty array if no expenses in month', () => {
    const date = new Date('2024-03-15')
    const result = getMonthlyExpenses(mockExpenses, date)

    expect(result).toHaveLength(0)
  })

  it('includes pocket purchases in analytics but excludes transfers', () => {
    const expenses: Expense[] = [
      {
        id: 'pocket-purchase',
        description: 'Покупка из кармана',
        amount: 1200,
        date: '2024-01-15',
        category: 'Дом',
        emoji: '🏠',
        pocketId: 'pocket-1',
      },
      {
        id: 'pocket-transfer',
        description: 'Перевод из кармана',
        amount: 800,
        date: '2024-01-16',
        category: 'Перевод',
        emoji: '↘️',
        pocketId: 'pocket-1',
        operationType: 'pocket_transfer',
      },
    ]

    expect(getMonthlyExpenses(expenses, new Date('2024-01-15'))).toEqual([
      expenses[0],
    ])
    expect(getCategoryStats(expenses, new Date('2024-01-15'))).toMatchObject([
      { name: 'Дом', value: 1200 },
    ])
  })
})

describe('month boundaries', () => {
  const boundaryExpense = (
    id: string,
    date: string,
    amount = 100
  ): Expense => ({
    id,
    description: id,
    amount,
    date,
    category: id,
    emoji: '🧾',
  })

  const boundaryExpenses: Expense[] = [
    boundaryExpense('dec-31', '2025-12-31'),
    boundaryExpense('jan-01', '2026-01-01'),
    boundaryExpense('jan-31', '2026-01-31'),
    boundaryExpense('feb-01', '2026-02-01'),
    boundaryExpense('jan-01-prev-year', '2025-01-01'),
  ]

  it('keeps the first and last day of the month and drops the neighbours', () => {
    const result = getMonthlyExpenses(boundaryExpenses, new Date(2026, 0, 15))

    expect(result.map((expense) => expense.id)).toEqual(['jan-01', 'jan-31'])
  })

  it('selects the same month regardless of the selected day', () => {
    expect(
      getMonthlyExpenses(boundaryExpenses, new Date(2026, 0, 1)).map(
        (expense) => expense.id
      )
    ).toEqual(['jan-01', 'jan-31'])
    expect(
      getMonthlyExpenses(boundaryExpenses, new Date(2026, 0, 31)).map(
        (expense) => expense.id
      )
    ).toEqual(['jan-01', 'jan-31'])
  })

  it('counts category stats only inside the selected month', () => {
    const stats = getCategoryStats(boundaryExpenses, new Date(2026, 0, 31))

    expect(stats.map((stat) => stat.name).sort()).toEqual(['jan-01', 'jan-31'])
    expect(stats.every((stat) => stat.percent === 50)).toBe(true)
  })

  it('keeps 29 February of a leap year in February only', () => {
    const expenses: Expense[] = [
      boundaryExpense('feb-29', '2024-02-29', 400),
      boundaryExpense('mar-01', '2024-03-01'),
      boundaryExpense('feb-28-next-year', '2025-02-28'),
    ]

    expect(
      getMonthlyExpenses(expenses, new Date(2024, 1, 29)).map(
        (expense) => expense.id
      )
    ).toEqual(['feb-29'])
    expect(getCategoryStats(expenses, new Date(2024, 1, 10))).toMatchObject([
      { name: 'feb-29', value: 400, percent: 100 },
    ])
  })

  describe('west of Greenwich', () => {
    // Jest cannot change the time zone of a running process, so the local
    // date getters are moved to a clock five hours behind UTC, as in New York
    // in winter. There a date-only string parsed as UTC midnight reads as the
    // evening of the day before.
    beforeEach(() => {
      const behindUtc = (date: Date) =>
        new Date(date.getTime() - 5 * 60 * 60 * 1000)

      jest.spyOn(Date.prototype, 'getFullYear').mockImplementation(function (
        this: Date
      ) {
        return behindUtc(this).getUTCFullYear()
      })
      jest.spyOn(Date.prototype, 'getMonth').mockImplementation(function (
        this: Date
      ) {
        return behindUtc(this).getUTCMonth()
      })
      jest.spyOn(Date.prototype, 'getDate').mockImplementation(function (
        this: Date
      ) {
        return behindUtc(this).getUTCDate()
      })
    })

    afterEach(() => {
      jest.restoreAllMocks()
    })

    it('keeps an expense on the first of the month in that month', () => {
      const expenses: Expense[] = [
        boundaryExpense('jan-31', '2026-01-31'),
        boundaryExpense('feb-01', '2026-02-01', 300),
        boundaryExpense('feb-28', '2026-02-28'),
        boundaryExpense('mar-01', '2026-03-01'),
      ]
      const selectedDate = new Date(2026, 1, 15)

      expect(
        getMonthlyExpenses(expenses, selectedDate).map((expense) => expense.id)
      ).toEqual(['feb-01', 'feb-28'])
      expect(getCategoryStats(expenses, selectedDate)).toMatchObject([
        { name: 'feb-01', value: 300, percent: 75 },
        { name: 'feb-28', value: 100, percent: 25 },
      ])
    })
  })
})

describe('getPocketMonthSummary', () => {
  const purchase: Expense = {
    id: 'purchase',
    description: 'Покупка',
    amount: 4000,
    date: '2024-01-31',
    category: 'Дом',
    emoji: '🏠',
    pocketId: 'pocket-1',
  }
  const transfer: Expense = {
    id: 'transfer',
    description: 'Перевод',
    amount: 7000,
    date: '2024-01-15',
    category: 'Перевод',
    emoji: '↘️',
    pocketId: 'pocket-1',
    operationType: 'pocket_transfer',
  }

  it("sums this pocket's selected-month purchases and transfers", () => {
    const result = getPocketMonthSummary(
      [
        purchase,
        transfer,
        { ...purchase, id: 'next-month', date: '2024-02-01', amount: 500 },
        { ...purchase, id: 'other-pocket', pocketId: 'pocket-2' },
      ],
      'pocket-1',
      new Date('2024-01-20'),
      10000
    )

    expect(result).toEqual({
      purchases: [purchase],
      transfers: [transfer],
      purchaseTotal: 4000,
      transferTotal: 7000,
      used: 11000,
      remaining: -1000,
    })
  })

  it('moves an edited operation into its new month without carrying usage', () => {
    const movedTransfer = { ...transfer, date: '2024-02-01' }
    const expenses = [purchase, movedTransfer]

    expect(
      getPocketMonthSummary(expenses, 'pocket-1', new Date('2024-01-20'), 10000)
        .used
    ).toBe(4000)
    expect(
      getPocketMonthSummary(expenses, 'pocket-1', new Date('2024-02-20'), 10000)
        .used
    ).toBe(7000)
  })
})

describe('getDailyExpenses', () => {
  it('should return expenses for the specified date', () => {
    const date = new Date('2024-01-15')
    const result = getDailyExpenses(mockExpenses, date)

    expect(result).toHaveLength(2)
    expect(result.every((e) => e.date === '2024-01-15')).toBe(true)
  })

  it('should return empty array if no expenses on date', () => {
    const date = new Date('2024-01-01')
    const result = getDailyExpenses(mockExpenses, date)

    expect(result).toHaveLength(0)
  })
})

describe('daily operation selectors', () => {
  it('should return all operations for the specified date', () => {
    const date = new Date('2024-01-15')
    const result = getDailyOperations(mockExpenses, date)

    expect(result).toHaveLength(3)
    expect(result.map((item) => item.id)).toEqual(['1', '2', '7'])
  })

  it('should sum only real expenses for the specified date', () => {
    const date = new Date('2024-01-15')
    const result = getDailyExpenseTotal(mockExpenses, date)

    expect(result).toBe(150)
  })
})

describe('expense scope selectors', () => {
  const scopedExpenses: Expense[] = [
    ...mockExpenses,
    {
      id: 'shared-expense',
      description: 'Общие продукты',
      amount: 400,
      date: '2024-01-16',
      category: 'Продукты',
      emoji: '🛒',
      sharedBudgetId: 'shared-budget-1',
    },
    {
      id: 'shared-operation',
      description: 'Общая операция',
      amount: 100,
      date: '2024-01-16',
      category: 'Общее',
      emoji: '🤝',
      sharedBudgetId: 'shared-budget-1',
      operationType: 'project_withdrawal',
    },
  ]

  it('returns all visible real expenses for all scope', () => {
    expect(
      getScopedExpenses(scopedExpenses, 'all').map((item) => item.id)
    ).toEqual(['1', '2', '3', '4', '5', '6', 'shared-expense'])
  })

  it('keeps project expenses and excludes shared expenses for personal scope', () => {
    expect(
      getScopedExpenses(scopedExpenses, 'personal').map((item) => item.id)
    ).toEqual(['1', '2', '3', '4', '5', '6'])
  })

  it('returns only shared real expenses for shared scope', () => {
    expect(
      getScopedExpenses(scopedExpenses, 'shared').map((item) => item.id)
    ).toEqual(['shared-expense'])
  })

  it('filters operations by shared scope without dropping movement operations', () => {
    expect(
      getScopedOperations(scopedExpenses, 'shared').map((item) => item.id)
    ).toEqual(['shared-expense', 'shared-operation'])
  })
})

describe('getCategoryStats', () => {
  it('should return category statistics for the month sorted by value', () => {
    const date = new Date('2024-01-15')
    const result = getCategoryStats(mockExpenses, date)

    expect(result).toHaveLength(4)
    // Should be sorted by value descending
    expect(result[0].name).toBe('Ремонт')
    expect(result[0].value).toBe(700)
    expect(result[1].name).toBe('Развлечения')
    expect(result[1].value).toBe(500)
    expect(result[2].name).toBe('Транспорт')
    expect(result[2].value).toBe(200)
    expect(result[3].name).toBe('Продукты')
    expect(result[3].value).toBe(150)
  })

  it('should split personal and project values inside category stats', () => {
    const date = new Date('2024-01-15')
    const result = getCategoryStats(mockExpenses, date)
    const projectCategory = result.find((item) => item.name === 'Ремонт')

    expect(projectCategory).toMatchObject({
      value: 700,
      personalValue: 0,
      projectValue: 700,
    })
  })

  it('should split personal, shared, and project values inside category stats', () => {
    const date = new Date('2024-01-15')
    const result = getCategoryStats(
      [
        {
          id: 'personal-food',
          description: 'Личные продукты',
          amount: 100,
          date: '2024-01-15',
          category: 'Продукты',
          emoji: '🛒',
        },
        {
          id: 'shared-food',
          description: 'Общие продукты',
          amount: 200,
          date: '2024-01-15',
          category: 'Продукты',
          emoji: '🛒',
          sharedBudgetId: 'shared-budget-1',
        },
        {
          id: 'project-food',
          description: 'Проектные продукты',
          amount: 300,
          date: '2024-01-15',
          category: 'Продукты',
          emoji: '🛒',
          projectId: 'project-1',
        },
      ],
      date
    )

    expect(result).toEqual([
      {
        name: 'Продукты',
        value: 600,
        personalValue: 100,
        sharedValue: 200,
        projectValue: 300,
        emoji: '🛒',
        percent: 100,
      },
    ])
  })

  it('should filter category stats by personal scope', () => {
    const date = new Date('2024-01-15')
    const result = getCategoryStats(
      [
        {
          id: 'personal-food',
          description: 'Личные продукты',
          amount: 100,
          date: '2024-01-15',
          category: 'Продукты',
          emoji: '🛒',
        },
        {
          id: 'shared-food',
          description: 'Общие продукты',
          amount: 200,
          date: '2024-01-15',
          category: 'Продукты',
          emoji: '🛒',
          sharedBudgetId: 'shared-budget-1',
        },
      ],
      date,
      'personal'
    )

    expect(result[0]).toMatchObject({
      value: 100,
      personalValue: 100,
      sharedValue: 0,
    })
  })

  it('should filter category stats by shared scope', () => {
    const date = new Date('2024-01-15')
    const result = getCategoryStats(
      [
        {
          id: 'personal-food',
          description: 'Личные продукты',
          amount: 100,
          date: '2024-01-15',
          category: 'Продукты',
          emoji: '🛒',
        },
        {
          id: 'shared-food',
          description: 'Общие продукты',
          amount: 200,
          date: '2024-01-15',
          category: 'Продукты',
          emoji: '🛒',
          sharedBudgetId: 'shared-budget-1',
        },
      ],
      date,
      'shared'
    )

    expect(result[0]).toMatchObject({
      value: 200,
      personalValue: 0,
      sharedValue: 200,
    })
  })

  it('should calculate correct percentages', () => {
    const date = new Date('2024-01-15')
    const result = getCategoryStats(mockExpenses, date)

    const total = 1550 // 700 + 500 + 200 + 150
    expect(result[0].percent).toBeCloseTo((700 / total) * 100)
    expect(result[1].percent).toBeCloseTo((500 / total) * 100)
    expect(result[2].percent).toBeCloseTo((200 / total) * 100)
    expect(result[3].percent).toBeCloseTo((150 / total) * 100)
  })

  it('should include emoji in results', () => {
    const date = new Date('2024-01-15')
    const result = getCategoryStats(mockExpenses, date)

    expect(result[0].emoji).toBe('🔨')
    expect(result[1].emoji).toBe('🎬')
    expect(result[2].emoji).toBe('🚌')
    expect(result[3].emoji).toBe('🛒')
  })
})

describe('project and personal expense selectors', () => {
  it('should return only personal expenses', () => {
    const result = getPersonalExpenses([
      ...mockExpenses,
      {
        id: 'shared-1',
        description: 'Общие продукты',
        amount: 400,
        date: '2024-01-16',
        category: 'Продукты',
        emoji: '🛒',
        sharedBudgetId: 'shared-budget-1',
      },
    ])

    expect(result).toHaveLength(5)
    expect(result.every((expense) => !expense.projectId)).toBe(true)
    expect(result.every((expense) => !expense.sharedBudgetId)).toBe(true)
  })

  it('should return expenses for the specified project', () => {
    const result = getProjectExpenses(mockExpenses, 'project-1')

    expect(result).toHaveLength(1)
    expect(result[0].id).toBe('6')
  })

  it('should return all operations for the specified project', () => {
    const result = getProjectOperations(mockExpenses, 'project-1')

    expect(result.map((item) => item.id)).toEqual(['6', '7', '8'])
  })

  it('should calculate project spent from expenses only', () => {
    const result = getProjectSpent(mockExpenses, 'project-1')

    expect(result).toBe(700)
  })

  it('should calculate project cash on hand from withdrawals and returns', () => {
    const result = getProjectCashOnHand(mockExpenses, 'project-1')

    expect(result).toBe(900)
  })

  it('counts cash on hand in kopecks, so the whole of it can be returned', () => {
    const operation = (
      id: string,
      amount: number,
      operationType: Expense['operationType']
    ): Expense => ({
      id,
      description: 'Проектные деньги',
      amount,
      date: '2026-06-15',
      category: 'Проектные деньги',
      emoji: '💼',
      projectId: 'project-9',
      operationType,
    })

    // 0.7 + 0.1 is 0.7999999999999999 in floats.
    expect(
      getProjectCashOnHand(
        [
          operation('w1', 0.7, 'project_withdrawal'),
          operation('w2', 0.1, 'project_withdrawal'),
        ],
        'project-9'
      )
    ).toBe(0.8)
    expect(
      getProjectCashOnHand(
        [
          operation('w1', 0.3, 'project_withdrawal'),
          operation('r1', 0.1, 'project_return'),
          operation('r2', 0.2, 'project_return'),
        ],
        'project-9'
      )
    ).toBe(0)
  })
})

describe('getWeeklyBudgetCoverage', () => {
  const baseExpense = {
    date: '2024-01-16',
    category: 'Продукты',
    emoji: '🛒',
  }

  const personalExpense = (amount: number): Expense => ({
    id: `personal-${amount}`,
    description: 'Личный расход',
    amount,
    ...baseExpense,
  })

  const projectWithdrawal = (
    id: string,
    projectId: string,
    amount: number,
    date = '2024-01-15'
  ): Expense => ({
    id,
    description: 'Взял из проекта',
    amount,
    date,
    category: 'Проектные деньги',
    emoji: '💼',
    projectId,
    operationType: 'project_withdrawal',
  })

  const projectReturn = (
    id: string,
    projectId: string,
    amount: number,
    date = '2024-01-17'
  ): Expense => ({
    id,
    description: 'Вернул в проект',
    amount,
    date,
    category: 'Проектные деньги',
    emoji: '💼',
    projectId,
    operationType: 'project_return',
  })

  const pocketTransfer = (
    id: string,
    pocketId: string,
    amount: number,
    date = '2024-01-15'
  ): Expense => ({
    id,
    description: 'Перевод из кармана',
    amount,
    date,
    category: 'Перевод',
    emoji: '↘️',
    pocketId,
    operationType: 'pocket_transfer',
  })

  const pocketPurchase = (amount: number): Expense => ({
    id: 'pocket-purchase',
    description: 'Покупка из кармана',
    amount,
    date: '2024-01-16',
    category: 'Дом',
    emoji: '🏠',
    pocketId: 'pocket-1',
  })

  it('does not use project coverage while personal spending is below limit', () => {
    const result = getWeeklyBudgetCoverage(
      [personalExpense(9000), projectWithdrawal('w1', 'project-1', 3000)],
      new Date('2024-01-15'),
      10000
    )

    expect(result.personalCovered).toBe(9000)
    expect(result.projectTopUp).toBe(3000)
    expect(result.projectCovered).toBe(0)
    expect(result.uncovered).toBe(0)
  })

  it('uses project top-up for spending over the personal limit', () => {
    const result = getWeeklyBudgetCoverage(
      [personalExpense(11500), projectWithdrawal('w1', 'project-1', 3000)],
      new Date('2024-01-15'),
      10000
    )

    expect(result.personalCovered).toBe(10000)
    expect(result.projectCovered).toBe(1500)
    expect(result.uncovered).toBe(0)
  })

  it('reports uncovered spending after personal limit and top-ups are spent', () => {
    const result = getWeeklyBudgetCoverage(
      [personalExpense(14000), projectWithdrawal('w1', 'project-1', 3000)],
      new Date('2024-01-15'),
      10000
    )

    expect(result.personalCovered).toBe(10000)
    expect(result.projectCovered).toBe(3000)
    expect(result.uncovered).toBe(1000)
  })

  it('allocates project coverage by withdrawal date', () => {
    const result = getWeeklyBudgetCoverage(
      [
        personalExpense(14500),
        projectWithdrawal('late', 'project-2', 3000, '2024-01-17'),
        projectWithdrawal('early', 'project-1', 2000, '2024-01-15'),
      ],
      new Date('2024-01-15'),
      10000
    )

    expect(result.projectSegments.map((segment) => segment.projectId)).toEqual([
      'project-1',
      'project-2',
    ])
    expect(result.projectSegments.map((segment) => segment.covered)).toEqual([
      2000, 2500,
    ])
  })

  it('keeps project ordering based on first withdrawal when a return is earlier', () => {
    const result = getWeeklyBudgetCoverage(
      [
        personalExpense(11000),
        projectReturn('project-a-return', 'project-a', 100, '2024-01-15'),
        projectWithdrawal(
          'project-a-withdrawal',
          'project-a',
          1000,
          '2024-01-17'
        ),
        projectWithdrawal(
          'project-b-withdrawal',
          'project-b',
          1000,
          '2024-01-16'
        ),
      ],
      new Date('2024-01-15'),
      10000
    )

    expect(result.projectSegments.map((segment) => segment.projectId)).toEqual([
      'project-b',
      'project-a',
    ])
    expect(result.projectSegments.map((segment) => segment.covered)).toEqual([
      1000, 0,
    ])
  })

  it('allocates overspend across pocket and project sources in movement order', () => {
    const result = getWeeklyBudgetCoverage(
      [
        pocketTransfer('pocket-early', 'pocket-1', 2000, '2024-01-15'),
        projectWithdrawal('project-middle', 'project-1', 3000, '2024-01-15'),
        pocketTransfer('pocket-late', 'pocket-2', 3000, '2024-01-16'),
        personalExpense(15000),
        projectReturn('project-return', 'project-1', 1000),
      ],
      new Date('2024-01-15'),
      10000
    )

    expect(result.personalSpent).toBe(15000)
    expect(result.projectTopUp).toBe(2000)
    expect(result.pocketTopUp).toBe(5000)
    expect(result.projectCovered).toBe(2000)
    expect(result.pocketCovered).toBe(3000)
    expect(result.totalAvailable).toBe(17000)
    expect(result.uncovered).toBe(0)
    expect(result.pocketSegments).toEqual([
      {
        pocketId: 'pocket-1',
        available: 2000,
        covered: 2000,
        transferred: 2000,
      },
      {
        pocketId: 'pocket-2',
        available: 3000,
        covered: 1000,
        transferred: 3000,
      },
    ])
  })

  it('shows no overrun when float sums equal the limit', () => {
    // 0.1 + 0.2 is 0.30000000000000004 in floats.
    const result = getWeeklyBudgetCoverage(
      [
        { ...personalExpense(0.1), id: 'a' },
        { ...personalExpense(0.2), id: 'b' },
      ],
      new Date('2024-01-15'),
      0.3
    )

    expect(result.personalSpent).toBe(0.3)
    expect(result.uncovered).toBe(0)
    expect(getWeeklyBudgetSummary(result)).toMatchObject({
      spent: 0.3,
      remaining: 0,
      overBudget: 0,
    })
  })

  it('finds the first movement of a source regardless of the list order', () => {
    const newestFirst = [
      personalExpense(13000),
      {
        ...projectWithdrawal('project-1-late', 'project-1', 1000, '2024-01-17'),
        createdAt: '2024-01-17T10:00:00.000Z',
      },
      {
        ...pocketTransfer('pocket-late', 'pocket-1', 2000, '2024-01-16'),
        createdAt: '2024-01-16T12:00:00.000Z',
      },
      {
        ...projectWithdrawal('project-2-only', 'project-2', 2000, '2024-01-16'),
        createdAt: '2024-01-16T09:00:00.000Z',
      },
      {
        ...projectWithdrawal(
          'project-1-early',
          'project-1',
          1000,
          '2024-01-15'
        ),
        createdAt: '2024-01-15T10:00:00.000Z',
      },
    ]

    for (const expenses of [newestFirst, [...newestFirst].reverse()]) {
      const result = getWeeklyBudgetCoverage(
        expenses,
        new Date('2024-01-15'),
        10000
      )
      // project-1 first moved on the 15th; on the 16th project-2 was created
      // before pocket-1.
      expect(result.projectSegments).toEqual([
        expect.objectContaining({ projectId: 'project-1', covered: 2000 }),
        expect.objectContaining({ projectId: 'project-2', covered: 1000 }),
      ])
      expect(result.pocketSegments).toEqual([
        expect.objectContaining({ pocketId: 'pocket-1', covered: 0 }),
      ])
    }
  })

  it('excludes pocket purchases from spend and counts transfers only as coverage', () => {
    const expenses = [
      personalExpense(11500),
      pocketPurchase(5000),
      pocketTransfer('pocket-transfer', 'pocket-1', 2000),
    ]
    const result = getWeeklyBudgetCoverage(
      expenses,
      new Date('2024-01-15'),
      10000
    )

    expect(getMonthlyExpenses(expenses, new Date('2024-01-15'))).toEqual([
      expenses[0],
      expenses[1],
    ])
    expect(result.personalSpent).toBe(11500)
    expect(result.pocketTopUp).toBe(2000)
    expect(result.pocketCovered).toBe(1500)
    expect(result.uncovered).toBe(0)
  })

  it('moves pocket transfer coverage with an edited date across week boundary', () => {
    const personal = { ...personalExpense(12000), date: '2024-01-19' }
    const nextWeekPersonal = {
      ...personal,
      id: 'next-week-personal',
      date: '2024-01-22',
    }
    const transfer = pocketTransfer(
      'pocket-transfer',
      'pocket-1',
      2000,
      '2024-01-21'
    )
    const movedTransfer = { ...transfer, date: '2024-01-22' }

    expect(
      getWeeklyBudgetCoverage(
        [personal, transfer],
        new Date('2024-01-19'),
        10000
      ).pocketCovered
    ).toBe(2000)
    expect(
      getWeeklyBudgetCoverage(
        [personal, movedTransfer],
        new Date('2024-01-19'),
        10000
      ).pocketCovered
    ).toBe(0)
    expect(
      getWeeklyBudgetCoverage(
        [personal, nextWeekPersonal, movedTransfer],
        new Date('2024-01-22'),
        10000
      ).pocketCovered
    ).toBe(2000)
  })

  it('reduces same-week project top-up by project returns', () => {
    const result = getWeeklyBudgetCoverage(
      [
        personalExpense(12000),
        projectWithdrawal('w1', 'project-1', 3000),
        projectReturn('r1', 'project-1', 1000),
      ],
      new Date('2024-01-15'),
      10000
    )

    expect(result.projectTopUp).toBe(2000)
    expect(result.projectCovered).toBe(2000)
    expect(result.uncovered).toBe(0)
  })

  it('does not show a negative top-up when returns exceed withdrawals', () => {
    const result = getWeeklyBudgetCoverage(
      [
        personalExpense(12000),
        projectWithdrawal('w1', 'project-1', 1000),
        projectReturn('r1', 'project-1', 3000),
      ],
      new Date('2024-01-15'),
      10000
    )

    expect(result.projectTopUp).toBe(0)
    expect(result.pocketTopUp).toBe(0)
    expect(result.pocketCovered).toBe(0)
    expect(result.pocketSegments).toEqual([])
    expect(result.projectSegments).toEqual([])
    expect(result.uncovered).toBe(2000)
  })

  it('ignores direct project expenses in the weekly personal budget', () => {
    const result = getWeeklyBudgetCoverage(
      [
        personalExpense(9000),
        {
          id: 'project-expense',
          description: 'Материалы',
          amount: 5000,
          date: '2024-01-16',
          category: 'Материалы',
          emoji: '🔨',
          projectId: 'project-1',
          operationType: 'expense',
        },
      ],
      new Date('2024-01-15'),
      10000
    )

    expect(result.personalSpent).toBe(9000)
    expect(result.projectCovered).toBe(0)
    expect(result.uncovered).toBe(0)
  })
})

describe('getSharedWeeklyBudgetCoverage', () => {
  it('counts only expenses for the selected shared budget', () => {
    const result = getSharedWeeklyBudgetCoverage(
      [
        {
          id: 'shared-1',
          description: 'Общие продукты',
          amount: 2500,
          date: '2024-01-16',
          category: 'Продукты',
          emoji: '🛒',
          sharedBudgetId: 'shared-budget-1',
        },
        {
          id: 'shared-2',
          description: 'Другой общий бюджет',
          amount: 900,
          date: '2024-01-16',
          category: 'Кафе',
          emoji: '☕',
          sharedBudgetId: 'shared-budget-2',
        },
      ],
      'shared-budget-1',
      new Date('2024-01-15'),
      8000
    )

    expect(result.personalSpent).toBe(2500)
    expect(result.personalCovered).toBe(2500)
    expect(result.weeklyLimit).toBe(8000)
    expect(result.projectTopUp).toBe(0)
    expect(result.pocketTopUp).toBe(0)
    expect(result.pocketCovered).toBe(0)
    expect(result.pocketSegments).toEqual([])
    expect(result.uncovered).toBe(0)
  })
})

describe('weekly budget limit selectors', () => {
  it('returns the limit effective for the selected week', () => {
    const result = getEffectiveWeeklyLimit(
      [
        { effectiveWeekStart: '1970-01-05', amount: 6500 },
        { effectiveWeekStart: '2026-06-15', amount: 2500 },
      ],
      new Date('2026-06-17'),
      10000
    )

    expect(result).toBe(2500)
  })

  it('preserves earlier weeks when a newer week limit exists', () => {
    const result = getEffectiveWeeklyLimit(
      [
        { effectiveWeekStart: '1970-01-05', amount: 6500 },
        { effectiveWeekStart: '2026-06-15', amount: 2500 },
      ],
      new Date('2026-06-10'),
      10000
    )

    expect(result).toBe(6500)
  })

  it('lets future weeks inherit the latest effective limit', () => {
    const result = getEffectiveWeeklyLimit(
      [
        { effectiveWeekStart: '1970-01-05', amount: 6500 },
        { effectiveWeekStart: '2026-06-15', amount: 2500 },
      ],
      new Date('2026-07-01'),
      10000
    )

    expect(result).toBe(2500)
  })

  it('falls back to the default when no historical limit is effective yet', () => {
    const result = getEffectiveWeeklyLimit(
      [{ effectiveWeekStart: '2026-06-15', amount: 2500 }],
      new Date('2026-06-10'),
      6500
    )

    expect(result).toBe(6500)
  })

  it('calculates Monday as the effective week start', () => {
    expect(getWeekBoundaries(new Date('2026-06-17')).start).toBe('2026-06-15')
    expect(getWeekBoundaries(new Date('2026-06-21')).start).toBe('2026-06-15')
  })
})

describe('weekly budget summary', () => {
  const baseCoverage = getWeeklyBudgetCoverage([], new Date(2026, 9, 14), 4000)

  it('reports the real spent amount and overage when over budget', () => {
    const summary = getWeeklyBudgetSummary({
      ...baseCoverage,
      personalSpent: 4760.5,
    })

    expect(summary).toMatchObject({
      spent: 4760.5,
      effectiveLimit: 4000,
      remaining: 0,
      overBudget: 760.5,
    })
  })

  it('includes project and pocket top-ups in the effective limit', () => {
    const summary = getWeeklyBudgetSummary({
      ...baseCoverage,
      weeklyLimit: 8000,
      projectTopUp: 1000,
      pocketTopUp: 500,
      personalSpent: 6134.5,
    })

    expect(summary).toMatchObject({
      spent: 6134.5,
      baseLimit: 8000,
      topUp: 1500,
      effectiveLimit: 9500,
      remaining: 3365.5,
      overBudget: 0,
    })
  })
})

describe('weekly limit validation', () => {
  it.each([1, 0.01, 8000])('accepts positive limit %p', (value) => {
    expect(isValidWeeklyLimitAmount(value)).toBe(true)
  })

  it.each([
    0,
    -1,
    100_000_000.01,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '8000',
    null,
  ])('rejects limit %p', (value) => {
    expect(isValidWeeklyLimitAmount(value)).toBe(false)
  })

  it.each(['2026-10-12', '2024-01-15', '2024-02-26'])(
    'accepts Monday %p',
    (value) => {
      expect(isWeekStartDate(value)).toBe(true)
    }
  )

  it.each([
    '2026-10-13',
    '2026-10-11',
    '2026-02-30',
    '2026-1-12',
    '2026-10-12T00:00:00Z',
    '',
    undefined,
  ])('rejects non-Monday or malformed week start %p', (value) => {
    expect(isWeekStartDate(value)).toBe(false)
  })

  it('takes the week start from the local date, not UTC', () => {
    // Monday 2026-10-12 08:00 in UTC+10 is still Sunday in UTC; the client
    // computes the Monday from its local calendar date. The UTC readers are
    // made to report the previous day, so the check holds in any machine time
    // zone, UTC included.
    const localMondayMorning = new Date(2026, 9, 12, 8, 0)
    const previousLocalDay = (date: Date) => {
      const previous = new Date(date.getTime())
      previous.setDate(previous.getDate() - 1)
      return previous
    }
    const pad = (value: number) => String(value).padStart(2, '0')
    const utcSpies = [
      jest.spyOn(Date.prototype, 'getUTCFullYear').mockImplementation(function (
        this: Date
      ) {
        return previousLocalDay(this).getFullYear()
      }),
      jest.spyOn(Date.prototype, 'getUTCMonth').mockImplementation(function (
        this: Date
      ) {
        return previousLocalDay(this).getMonth()
      }),
      jest.spyOn(Date.prototype, 'getUTCDate').mockImplementation(function (
        this: Date
      ) {
        return previousLocalDay(this).getDate()
      }),
      jest.spyOn(Date.prototype, 'getUTCDay').mockImplementation(function (
        this: Date
      ) {
        return previousLocalDay(this).getDay()
      }),
      jest.spyOn(Date.prototype, 'toISOString').mockImplementation(function (
        this: Date
      ) {
        const previous = previousLocalDay(this)
        return `${previous.getFullYear()}-${pad(previous.getMonth() + 1)}-${pad(
          previous.getDate()
        )}T22:00:00.000Z`
      }),
    ]

    let boundaries: { start: string; end: string }
    try {
      expect(localMondayMorning.toISOString().slice(0, 10)).toBe('2026-10-11')
      boundaries = getWeekBoundaries(localMondayMorning)
    } finally {
      utcSpies.forEach((spy) => spy.mockRestore())
    }

    expect(boundaries).toEqual({ start: '2026-10-12', end: '2026-10-18' })
    // isWeekStartDate reads a UTC-built date on purpose, so it runs after the
    // UTC readers are restored.
    expect(isWeekStartDate(boundaries.start)).toBe(true)
  })
})
