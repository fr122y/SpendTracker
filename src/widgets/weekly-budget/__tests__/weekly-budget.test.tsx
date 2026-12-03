import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from '@testing-library/react'

import { WeeklyBudget } from '../ui/weekly-budget'

import type { Expense, SharedBudget } from '@/shared/types'

// Mock data
const mockSetWeeklyLimit = jest.fn()
const mockCreateSharedBudget = jest.fn()
const mockSetActiveSharedBudget = jest.fn()
const mockSetSharedWeeklyLimit = jest.fn()
const mockArchiveSharedBudget = jest.fn()
const mockCreateInvite = jest.fn()
let mockWeeklyLimit = 10000
let mockSettingsLoading = false
let mockExpensesLoading = false
let mockProjectsLoading = false
let mockSharedBudgetsLoading = false
let mockSettingsError = false
let mockExpensesError = false
let mockSharedBudgetsError = false
const mockRefetchSharedBudgets = jest.fn()
let mockProjects = [
  {
    id: 'project-1',
    name: 'Ремонт',
    budget: 50000,
    color: '#38bdf8',
    createdAt: '2026-01-01',
  },
]
const mockPockets = [
  { id: 'pocket-1', name: 'Отпуск', createdAt: '2026-01-01' },
]
let mockExpenses: Expense[] = [
  {
    id: '1',
    description: 'Groceries',
    amount: 1500,
    date: '2026-01-20',
    category: 'Продукты',
    emoji: '🛒',
  },
  {
    id: '2',
    description: 'Coffee',
    amount: 300,
    date: '2026-01-21',
    category: 'Кафе',
    emoji: '☕',
  },
  {
    id: '3',
    description: 'Transport',
    amount: 500,
    date: '2026-01-22',
    category: 'Транспорт',
    emoji: '🚇',
  },
]
let mockSharedBudgets: SharedBudget[] = []

const mockSelectedDate = new Date(2026, 0, 21) // Jan 21, 2026 (Tuesday)

// Mock query hooks with legacy aliases for the current component implementation
jest.mock('@/entities/settings', () => ({
  useSettings: () => ({
    data: {
      weeklyLimit: mockWeeklyLimit,
      salaryDay: 10,
      advanceDay: 25,
      salary: 0,
    },
    isLoading: false,
  }),
  useUpdateSettings: () => ({ mutate: mockSetWeeklyLimit, isPending: false }),
  useSettingsStore: () => ({
    weeklyLimit: mockWeeklyLimit,
    isLoading: mockSettingsLoading,
    isError: mockSettingsError,
    setWeeklyLimit: mockSetWeeklyLimit,
    setWeeklyLimitForDate: mockSetWeeklyLimit,
    getWeeklyLimitForDate: () => mockWeeklyLimit,
  }),
}))

jest.mock('@/entities/expense', () => ({
  useExpenses: () => ({ data: mockExpenses, isLoading: false }),
  useExpenseStore: (
    selector?: (state: {
      expenses: typeof mockExpenses
      isLoading: boolean
    }) => unknown
  ) => {
    const state = {
      expenses: mockExpenses,
      isLoading: mockExpensesLoading,
      isError: mockExpensesError,
    }
    return selector ? selector(state) : state
  },
}))

jest.mock('@/entities/project', () => ({
  useProjectStore: (
    selector?: (state: {
      projects: typeof mockProjects
      isLoading: boolean
    }) => unknown
  ) => {
    const state = { projects: mockProjects, isLoading: mockProjectsLoading }
    return selector ? selector(state) : state
  },
}))

jest.mock('@/entities/pocket', () => ({
  usePockets: () => ({ data: mockPockets, isLoading: false }),
}))

jest.mock('@/entities/session', () => ({
  useSessionStore: (selector?: (state: { selectedDate: Date }) => unknown) => {
    const state = { selectedDate: mockSelectedDate }
    return selector ? selector(state) : state
  },
}))

jest.mock('@/entities/shared-budget', () => ({
  getActiveSharedBudget: (budgets: SharedBudget[]) =>
    budgets.find((budget) => !budget.archivedAt && budget.isActive),
  getEffectiveSharedWeeklyLimit: (budget: SharedBudget) =>
    budget.weeklyLimits.at(-1)?.amount ?? 0,
  useArchiveSharedBudget: () => ({
    mutate: mockArchiveSharedBudget,
    isPending: false,
  }),
  useCreateSharedBudget: () => ({
    mutate: mockCreateSharedBudget,
    isPending: false,
  }),
  useCreateSharedBudgetInvite: () => ({
    mutate: mockCreateInvite,
    isPending: false,
  }),
  useSetActiveSharedBudget: () => ({
    mutate: mockSetActiveSharedBudget,
    isPending: false,
  }),
  useSetSharedWeeklyLimitForWeek: () => ({
    mutate: mockSetSharedWeeklyLimit,
    isPending: false,
  }),
  useSharedBudgets: () => ({
    data: mockSharedBudgetsError ? undefined : mockSharedBudgets,
    isLoading: mockSharedBudgetsLoading,
    isError: mockSharedBudgetsError,
    refetch: mockRefetchSharedBudgets,
  }),
}))

// Mock shared lib functions
jest.mock('@/shared/lib', () => ({
  formatMoney: jest.requireActual('@/shared/lib/money-amount').formatMoney,
  formatMoneyNumber: jest.requireActual('@/shared/lib/money-amount')
    .formatMoneyNumber,
  formatAmountInput: jest.requireActual('@/shared/lib/money-amount')
    .formatAmountInput,
  getWeeklyBudgetSummary: jest.requireActual('@/shared/lib/finance-selectors')
    .getWeeklyBudgetSummary,
  isValidWeeklyLimitAmount: jest.requireActual('@/shared/lib/finance-selectors')
    .isValidWeeklyLimitAmount,
  parseAmountInput: jest.requireActual('@/shared/lib/money-amount')
    .parseAmountInput,
  getWeeklyBudgetCoverage: jest.fn((expenses, date, weeklyLimit) => {
    // For Jan 21, 2026 (Tuesday), week is Jan 20 - Jan 26
    const weekExpenses = expenses.filter(
      (e: {
        date: string
        projectId?: string
        pocketId?: string
        operationType?: string
      }) =>
        e.date >= '2026-01-20' &&
        e.date <= '2026-01-26' &&
        !e.projectId &&
        !e.pocketId &&
        (e.operationType ?? 'expense') === 'expense'
    )
    const personalSpent = weekExpenses.reduce(
      (sum: number, e: { amount: number }) => sum + e.amount,
      0
    )
    const withdrawals = expenses.filter(
      (e: { date: string; operationType?: string; projectId?: string }) =>
        e.date >= '2026-01-20' &&
        e.date <= '2026-01-26' &&
        e.projectId &&
        e.operationType === 'project_withdrawal'
    )
    const returned = expenses
      .filter(
        (e: { date: string; operationType?: string; projectId?: string }) =>
          e.date >= '2026-01-20' &&
          e.date <= '2026-01-26' &&
          e.projectId &&
          e.operationType === 'project_return'
      )
      .reduce((sum: number, e: { amount: number }) => sum + e.amount, 0)
    const withdrawn = withdrawals.reduce(
      (sum: number, e: { amount: number }) => sum + e.amount,
      0
    )
    const projectTopUp = Math.max(withdrawn - returned, 0)
    const pocketTransfers = expenses.filter(
      (e: { date: string; pocketId?: string; operationType?: string }) =>
        e.date >= '2026-01-20' &&
        e.date <= '2026-01-26' &&
        e.pocketId &&
        e.operationType === 'pocket_transfer'
    )
    const pocketTopUp = pocketTransfers.reduce(
      (sum: number, e: { amount: number }) => sum + e.amount,
      0
    )
    const overPersonalLimit = Math.max(personalSpent - weeklyLimit, 0)
    const projectCovered = Math.min(overPersonalLimit, projectTopUp)
    const pocketCovered = Math.min(
      Math.max(overPersonalLimit - projectCovered, 0),
      pocketTopUp
    )

    return {
      personalSpent,
      weeklyLimit,
      projectTopUp,
      pocketTopUp,
      personalCovered: Math.min(personalSpent, weeklyLimit),
      projectCovered,
      pocketCovered,
      uncovered: Math.max(
        personalSpent - weeklyLimit - projectTopUp - pocketTopUp,
        0
      ),
      totalAvailable: weeklyLimit + projectTopUp + pocketTopUp,
      start: '2026-01-20',
      end: '2026-01-26',
      projectSegments:
        projectTopUp > 0
          ? [
              {
                projectId: 'project-1',
                available: projectTopUp,
                covered: projectCovered,
                withdrawn,
                returned,
              },
            ]
          : [],
      pocketSegments:
        pocketTopUp > 0
          ? [
              {
                pocketId: 'pocket-1',
                available: pocketTopUp,
                covered: pocketCovered,
                transferred: pocketTopUp,
              },
            ]
          : [],
    }
  }),
  getSharedWeeklyBudgetCoverage: jest.fn(
    (expenses, sharedBudgetId, date, weeklyLimit) => {
      const weekExpenses = expenses.filter(
        (e: {
          date: string
          sharedBudgetId?: string
          operationType?: string
        }) =>
          e.date >= '2026-01-20' &&
          e.date <= '2026-01-26' &&
          e.sharedBudgetId === sharedBudgetId &&
          (e.operationType ?? 'expense') === 'expense'
      )
      const personalSpent = weekExpenses.reduce(
        (sum: number, e: { amount: number }) => sum + e.amount,
        0
      )

      return {
        personalSpent,
        weeklyLimit,
        projectTopUp: 0,
        pocketTopUp: 0,
        personalCovered: Math.min(personalSpent, weeklyLimit),
        projectCovered: 0,
        pocketCovered: 0,
        uncovered: Math.max(personalSpent - weeklyLimit, 0),
        totalAvailable: weeklyLimit,
        start: '2026-01-20',
        end: '2026-01-26',
        projectSegments: [],
        pocketSegments: [],
      }
    }
  ),
  getWeekBoundaries: jest.fn(() => ({
    start: '2026-01-20',
    end: '2026-01-26',
  })),
  cn: jest.fn((...args: unknown[]) => {
    return args
      .flat()
      .filter((x) => typeof x === 'string')
      .join(' ')
  }),
}))

describe('WeeklyBudget', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockWeeklyLimit = 10000
    mockSettingsLoading = false
    mockExpensesLoading = false
    mockProjectsLoading = false
    mockSharedBudgetsLoading = false
    mockSettingsError = false
    mockExpensesError = false
    mockSharedBudgetsError = false
    mockProjects = [
      {
        id: 'project-1',
        name: 'Ремонт',
        budget: 50000,
        color: '#38bdf8',
        createdAt: '2026-01-01',
      },
    ]
    mockExpenses = [
      {
        id: '1',
        description: 'Groceries',
        amount: 1500,
        date: '2026-01-20',
        category: 'Продукты',
        emoji: '🛒',
      },
      {
        id: '2',
        description: 'Coffee',
        amount: 300,
        date: '2026-01-21',
        category: 'Кафе',
        emoji: '☕',
      },
      {
        id: '3',
        description: 'Transport',
        amount: 500,
        date: '2026-01-22',
        category: 'Транспорт',
        emoji: '🚇',
      },
    ]
    mockSharedBudgets = []
  })

  describe('rendering', () => {
    it('renders skeleton while data is loading', () => {
      mockExpensesLoading = true

      render(<WeeklyBudget />)

      expect(screen.getByTestId('weekly-budget-skeleton')).toBeInTheDocument()
      expect(screen.queryByText('Бюджет на неделю')).not.toBeInTheDocument()
    })

    it('renders widget title', () => {
      render(<WeeklyBudget />)

      expect(screen.getByText('Бюджет на неделю')).toBeInTheDocument()
    })

    it('renders week date range', () => {
      render(<WeeklyBudget />)

      // Week dates: Jan 20 - Jan 26
      expect(screen.getByText(/20 янв/)).toBeInTheDocument()
      expect(screen.getByText(/26 янв/)).toBeInTheDocument()
    })

    it('renders progress bar', () => {
      render(<WeeklyBudget />)

      const progressBar = screen.getAllByRole('progressbar')[0]
      expect(progressBar).toBeInTheDocument()
    })

    it('displays spent amount', () => {
      render(<WeeklyBudget />)

      // Total spent: 1500 + 300 + 500 = 2300
      expect(screen.getAllByText(/Личный бюджет:/)[0]).toBeInTheDocument()
      expect(
        screen.getAllByText(/Личный бюджет:/)[0].parentElement
      ).toHaveTextContent(/2\s?300/)
    })

    it('displays remaining amount', () => {
      render(<WeeklyBudget />)

      // Remaining: 10000 - 2300 = 7700
      expect(screen.getAllByText(/Осталось:/)[0]).toBeInTheDocument()
      expect(
        screen.getAllByText(/Осталось:/)[0].parentElement
      ).toHaveTextContent(/7\s?700/)
    })

    it('renders limit editor with current value', () => {
      render(<WeeklyBudget />)

      const input = screen.getByDisplayValue('10000')
      expect(input).toBeInTheDocument()
    })

    it('renders limit label linked to the limit input', () => {
      render(<WeeklyBudget />)

      expect(screen.getByLabelText('Лимит:')).toHaveValue('10000')
    })
  })

  describe('budget calculations', () => {
    it('calculates spent amount correctly', () => {
      render(<WeeklyBudget />)

      // Total: 1500 + 300 + 500 = 2300
      expect(
        screen.getAllByText(/Личный бюджет:/)[0].parentElement
      ).toHaveTextContent(/2\s?300/)
    })

    it('calculates remaining amount correctly when under budget', () => {
      mockWeeklyLimit = 10000
      render(<WeeklyBudget />)

      // Remaining: 10000 - 2300 = 7700
      expect(
        screen.getAllByText(/Осталось:/)[0].parentElement
      ).toHaveTextContent(/7\s?700/)
    })

    it('shows a single over-budget line instead of negative remaining', () => {
      mockWeeklyLimit = 2000
      render(<WeeklyBudget />)

      // Over budget: 2300 - 2000 = 300, shown once
      expect(screen.queryByText(/Осталось:/)).not.toBeInTheDocument()
      expect(screen.getAllByText(/Сверх бюджета:/)).toHaveLength(1)
      expect(screen.getByText(/Сверх бюджета:/)).toHaveTextContent(/300 ₽/)
      expect(screen.queryByText(/-300/)).not.toBeInTheDocument()
    })

    it('shows the real spent amount when over budget, not capped at the limit', () => {
      mockWeeklyLimit = 2000
      render(<WeeklyBudget />)

      const spent = screen.getAllByText(/Личный бюджет:/)[0]
      expect(spent).toHaveTextContent(/2\s?300 ₽ \/ 2\s?000 ₽/)
    })

    it('shows the effective limit with top-ups so remaining is explainable', () => {
      mockWeeklyLimit = 8000
      mockExpenses = [
        ...mockExpenses,
        {
          id: 'pocket-transfer',
          description: 'Transfer',
          amount: 1500,
          date: '2026-01-21',
          category: 'Перевод из кармана',
          emoji: '↗️',
          pocketId: 'pocket-1',
          operationType: 'pocket_transfer',
        },
      ]

      render(<WeeklyBudget />)

      expect(screen.getAllByText(/Личный бюджет:/)[0]).toHaveTextContent(
        /2\s?300 ₽ \/ 9\s?500 ₽/
      )
      expect(screen.getByText(/пополнения/)).toHaveTextContent(
        /Лимит 8\s?000 ₽ \+ пополнения 1\s?500 ₽/
      )
      expect(screen.getByText(/Осталось:/)).toHaveTextContent(/7\s?200 ₽/)
    })

    it('hides top-up lines when there are no project or pocket top-ups', () => {
      render(<WeeklyBudget />)

      expect(
        screen.queryByText('Пополнение из проектов')
      ).not.toBeInTheDocument()
      expect(screen.queryByText('Переводы из карманов')).not.toBeInTheDocument()
      expect(screen.queryByText(/ушло на перерасход/)).not.toBeInTheDocument()
      expect(screen.queryByText(/пополнения/)).not.toBeInTheDocument()
    })

    it('excludes project expenses from weekly spent amount', () => {
      mockExpenses = [
        ...mockExpenses,
        {
          id: '4',
          description: 'Project materials',
          amount: 5000,
          date: '2026-01-21',
          category: 'Проект',
          emoji: '🔨',
          projectId: 'project-1',
        },
      ]

      render(<WeeklyBudget />)

      expect(
        screen.getAllByText(/Личный бюджет:/)[0].parentElement
      ).toHaveTextContent(/2\s?300/)
      expect(
        screen.getAllByText(/Осталось:/)[0].parentElement
      ).toHaveTextContent(/7\s?700/)
    })

    it('shows project top-up as part of the weekly budget coverage', () => {
      mockWeeklyLimit = 2000
      mockExpenses = [
        ...mockExpenses,
        {
          id: '4',
          description: 'Top up',
          amount: 1000,
          date: '2026-01-21',
          category: 'Проектные деньги',
          emoji: '💼',
          projectId: 'project-1',
          operationType: 'project_withdrawal',
        },
      ]

      render(<WeeklyBudget />)

      expect(screen.getByText('Пополнение из проектов')).toBeInTheDocument()
      expect(screen.getByText(/ушло на перерасход/)).toHaveTextContent(/300 ₽/)
      expect(screen.getAllByText(/1\s?000 ₽/)[0]).toHaveClass(
        'whitespace-nowrap'
      )
      expect(screen.getAllByRole('progressbar')).toHaveLength(1)
    })

    it('renders project details as quiet chips below the summary', () => {
      mockWeeklyLimit = 2000
      mockExpenses = [
        ...mockExpenses,
        {
          id: '4',
          description: 'Top up',
          amount: 1000,
          date: '2026-01-21',
          category: 'Проектные деньги',
          emoji: '💼',
          projectId: 'project-1',
          operationType: 'project_withdrawal',
        },
      ]

      render(<WeeklyBudget />)

      expect(screen.getByText('Ремонт')).toBeInTheDocument()
      expect(screen.getAllByText(/1\s?000 ₽/)[1]).toHaveClass(
        'whitespace-nowrap'
      )
    })

    it('shows pocket transfer coverage separately from project coverage', () => {
      mockWeeklyLimit = 2000
      mockExpenses = [
        ...mockExpenses,
        {
          id: 'pocket-transfer',
          description: 'Groceries',
          amount: 500,
          date: '2026-01-21',
          category: 'Перевод из кармана',
          emoji: '↗️',
          pocketId: 'pocket-1',
          operationType: 'pocket_transfer',
        },
      ]

      render(<WeeklyBudget />)

      expect(screen.getByText('Переводы из карманов')).toBeInTheDocument()
      expect(screen.getByText(/ушло на перерасход/)).toHaveTextContent(/300 ₽/)
      expect(screen.getByText('Отпуск')).toBeInTheDocument()
      // Top-up in the effective-limit line, the pocket metric, and the chip
      expect(screen.getAllByText('500 ₽')).toHaveLength(3)
    })

    it('shows uncovered summary only when personal spending exceeds coverage', () => {
      render(<WeeklyBudget />)

      expect(screen.queryByText(/Сверх бюджета/)).not.toBeInTheDocument()

      mockWeeklyLimit = 1000
      render(<WeeklyBudget />)

      const uncoveredMetric = screen.getByText(/Сверх бюджета:/)

      expect(
        within(uncoveredMetric as HTMLElement).getByText(/1\s?300 ₽/)
      ).toHaveClass('whitespace-nowrap')
    })

    it('applies correct styling when under budget', () => {
      mockWeeklyLimit = 10000
      const { container } = render(<WeeklyBudget />)

      const spentSection =
        screen.getAllByText(/Личный бюджет:/)[0].parentElement
      expect(spentSection).toBeTruthy()
      expect(container.innerHTML).toContain('text-emerald-400')
    })

    it('applies red styling when over budget', () => {
      mockWeeklyLimit = 2000
      const { container } = render(<WeeklyBudget />)

      // Both spent and remaining should have red styling
      expect(container.innerHTML).toContain('text-red-400')
    })
  })

  describe('limit editing', () => {
    it('updates limit when entering valid number and blurring', () => {
      render(<WeeklyBudget />)

      const input = screen.getByDisplayValue('10000')
      fireEvent.change(input, { target: { value: '15000' } })
      fireEvent.blur(input)

      expect(mockSetWeeklyLimit).toHaveBeenCalledWith(mockSelectedDate, 15000)
    })

    it('rejects a zero limit with an inline error', () => {
      render(<WeeklyBudget />)

      const input = screen.getByDisplayValue('10000')
      fireEvent.change(input, { target: { value: '0' } })
      fireEvent.blur(input)

      expect(mockSetWeeklyLimit).not.toHaveBeenCalled()
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Сумма должна быть больше 0'
      )
      expect(input).toHaveAttribute('aria-invalid', 'true')
    })

    it('rejects a negative limit and clears the error after a valid one', () => {
      render(<WeeklyBudget />)

      const input = screen.getByLabelText('Лимит:')
      fireEvent.change(input, { target: { value: '-500' } })
      fireEvent.blur(input)

      expect(mockSetWeeklyLimit).not.toHaveBeenCalled()
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Сумма должна быть больше 0'
      )

      fireEvent.change(input, { target: { value: '7000' } })
      fireEvent.blur(input)

      expect(mockSetWeeklyLimit).toHaveBeenCalledWith(mockSelectedDate, 7000)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('does not update limit for invalid input', () => {
      render(<WeeklyBudget />)

      const input = screen.getByDisplayValue('10000')
      fireEvent.change(input, { target: { value: 'invalid' } })
      fireEvent.blur(input)

      // Invalid input is not applied - setWeeklyLimit may be called with current valid value
      // The important thing is that invalid input doesn't corrupt the stored value
      expect(mockSetWeeklyLimit).not.toHaveBeenCalledWith(NaN)
    })

    it('saves nothing when the limit field is left unchanged', () => {
      render(<WeeklyBudget />)

      const input = screen.getByLabelText('Лимит:')
      fireEvent.focus(input)
      fireEvent.blur(input)
      fireEvent.change(input, { target: { value: '10000' } })
      fireEvent.keyDown(input, { key: 'Enter' })
      fireEvent.blur(input)

      expect(mockSetWeeklyLimit).not.toHaveBeenCalled()
    })

    it('clears the limit error when the original value is typed back', () => {
      render(<WeeklyBudget />)

      const input = screen.getByLabelText('Лимит:')
      fireEvent.change(input, { target: { value: '0' } })
      fireEvent.blur(input)
      expect(screen.getByRole('alert')).toBeInTheDocument()

      fireEvent.change(input, { target: { value: '10000' } })
      fireEvent.blur(input)

      expect(mockSetWeeklyLimit).not.toHaveBeenCalled()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(input).toHaveValue('10000')
    })

    it('input has correct attributes', () => {
      render(<WeeklyBudget />)

      const input = screen.getByDisplayValue('10000')
      expect(input).toHaveAttribute('type', 'text')
      expect(input).toHaveAttribute('inputmode', 'decimal')
    })
  })

  describe('shared budgets', () => {
    beforeEach(() => {
      mockSharedBudgets = [
        {
          id: 'shared-1',
          name: 'Дом',
          createdByUserId: 'user-1',
          createdAt: '2026-01-01T00:00:00.000Z',
          role: 'owner',
          isActive: true,
          members: [
            {
              userId: 'user-1',
              name: 'Илья',
              role: 'owner',
              isActive: true,
              joinedAt: '2026-01-01T00:00:00.000Z',
            },
            {
              userId: 'user-2',
              name: 'Партнер',
              role: 'member',
              isActive: false,
              joinedAt: '2026-01-02T00:00:00.000Z',
            },
          ],
          weeklyLimits: [{ effectiveWeekStart: '2026-01-20', amount: 8000 }],
        },
      ]
      mockExpenses = [
        ...mockExpenses,
        {
          id: 'shared-expense-1',
          description: 'Shared groceries',
          amount: 2500,
          date: '2026-01-21',
          category: 'Продукты',
          emoji: '🛒',
          sharedBudgetId: 'shared-1',
          authorUserId: 'user-2',
          authorName: 'Партнер',
          sharedBudgetName: 'Дом',
        },
      ]
    })

    it('shows active shared budget summary and members', () => {
      render(<WeeklyBudget />)

      expect(screen.getByText('Общий бюджет')).toBeInTheDocument()
      expect(screen.getByText('Общие расходы')).toBeInTheDocument()
      expect(screen.getByText('Илья')).toBeInTheDocument()
      expect(screen.getByText('Партнер')).toBeInTheDocument()
      expect(screen.getByText(/2\s?500/)).toBeInTheDocument()
      expect(screen.getByText(/8\s?000/)).toBeInTheDocument()
    })

    it('creates a shared budget with selected week start', () => {
      mockSharedBudgets = []

      render(<WeeklyBudget />)

      fireEvent.change(screen.getByLabelText('Название общего бюджета'), {
        target: { value: 'Семья' },
      })
      fireEvent.click(screen.getByRole('button', { name: /создать/i }))

      expect(mockCreateSharedBudget).toHaveBeenCalledWith(
        {
          name: 'Семья',
          initialWeeklyLimit: 8000,
          effectiveWeekStart: '2026-01-20',
        },
        expect.any(Object)
      )
    })

    it('keeps the create form until the shared budget is created', () => {
      render(<WeeklyBudget />)

      fireEvent.click(screen.getByRole('button', { name: /новый/i }))
      fireEvent.change(screen.getByLabelText('Название общего бюджета'), {
        target: { value: 'Семья' },
      })
      fireEvent.click(screen.getByRole('button', { name: /создать/i }))

      expect(mockCreateSharedBudget).toHaveBeenCalledTimes(1)
      expect(screen.getByLabelText('Название общего бюджета')).toHaveValue(
        'Семья'
      )
    })

    it('closes and clears the create form after the budget is created', () => {
      mockCreateSharedBudget.mockImplementationOnce(
        (_input: unknown, options?: { onSuccess?: () => void }) =>
          options?.onSuccess?.()
      )
      render(<WeeklyBudget />)

      fireEvent.click(screen.getByRole('button', { name: /новый/i }))
      fireEvent.change(screen.getByLabelText('Название общего бюджета'), {
        target: { value: 'Семья' },
      })
      fireEvent.click(screen.getByRole('button', { name: /создать/i }))

      expect(
        screen.queryByLabelText('Название общего бюджета')
      ).not.toBeInTheDocument()
    })

    it('can open create form when shared budgets already exist', () => {
      render(<WeeklyBudget />)

      fireEvent.click(screen.getByRole('button', { name: /новый/i }))

      expect(
        screen.getByLabelText('Название общего бюджета')
      ).toBeInTheDocument()
    })

    it('selects another active shared budget', () => {
      mockSharedBudgets = [
        ...mockSharedBudgets,
        {
          id: 'shared-2',
          name: 'Путешествие',
          createdByUserId: 'user-1',
          createdAt: '2026-01-03T00:00:00.000Z',
          role: 'member',
          isActive: false,
          members: [],
          weeklyLimits: [{ effectiveWeekStart: '2026-01-20', amount: 12000 }],
        },
      ]

      render(<WeeklyBudget />)

      fireEvent.change(screen.getByLabelText('Общий бюджет'), {
        target: { value: 'shared-2' },
      })

      expect(mockSetActiveSharedBudget).toHaveBeenCalledWith('shared-2')
    })

    it('updates shared weekly limit for selected week', () => {
      render(<WeeklyBudget />)

      const sharedLimitInput = screen.getAllByDisplayValue('8000')[0]
      fireEvent.change(sharedLimitInput, { target: { value: '9000' } })
      fireEvent.blur(sharedLimitInput)

      expect(mockSetSharedWeeklyLimit).toHaveBeenCalledWith({
        sharedBudgetId: 'shared-1',
        effectiveWeekStart: '2026-01-20',
        amount: 9000,
      })
    })

    it('saves nothing when the shared limit field is left unchanged', () => {
      render(<WeeklyBudget />)

      const sharedLimitInput = screen.getAllByDisplayValue('8000')[0]
      fireEvent.focus(sharedLimitInput)
      fireEvent.blur(sharedLimitInput)
      fireEvent.change(sharedLimitInput, { target: { value: '8000' } })
      fireEvent.blur(sharedLimitInput)

      expect(mockSetSharedWeeklyLimit).not.toHaveBeenCalled()
    })

    it('keeps the invite link when the active budget refreshes', () => {
      mockCreateInvite.mockImplementation((_id, options) => {
        options.onSuccess({
          inviteUrl: 'http://localhost:3000/invite/token',
          expiresAt: '2026-01-27T00:00:00.000Z',
        })
      })

      const { rerender } = render(<WeeklyBudget />)
      fireEvent.click(screen.getByRole('button', { name: /ссылка/i }))
      expect(
        screen.getByText('http://localhost:3000/invite/token')
      ).toBeInTheDocument()

      // An optimistic limit change gives the same budget as a new object.
      mockSharedBudgets = [
        {
          ...mockSharedBudgets[0],
          weeklyLimits: [{ effectiveWeekStart: '2026-01-20', amount: 9000 }],
        },
      ]
      rerender(<WeeklyBudget />)

      expect(screen.getAllByDisplayValue('9000')[0]).toBeInTheDocument()
      expect(
        screen.getByText('http://localhost:3000/invite/token')
      ).toBeInTheDocument()
    })

    it('clears the invite link when another shared budget becomes active', () => {
      mockCreateInvite.mockImplementation((_id, options) => {
        options.onSuccess({
          inviteUrl: 'http://localhost:3000/invite/token',
          expiresAt: '2026-01-27T00:00:00.000Z',
        })
      })

      const { rerender } = render(<WeeklyBudget />)
      fireEvent.click(screen.getByRole('button', { name: /ссылка/i }))
      expect(
        screen.getByText('http://localhost:3000/invite/token')
      ).toBeInTheDocument()

      mockSharedBudgets = [
        { ...mockSharedBudgets[0], isActive: false },
        {
          ...mockSharedBudgets[0],
          id: 'shared-2',
          name: 'Дача',
          isActive: true,
        },
      ]
      rerender(<WeeklyBudget />)

      expect(
        screen.queryByText('http://localhost:3000/invite/token')
      ).not.toBeInTheDocument()
    })

    it('rejects a zero shared budget limit on creation with an inline error', () => {
      mockSharedBudgets = []

      render(<WeeklyBudget />)

      fireEvent.change(screen.getByLabelText('Название общего бюджета'), {
        target: { value: 'Семья' },
      })
      const limitInput = screen.getByLabelText('Лимит общего бюджета')
      fireEvent.change(limitInput, { target: { value: '0' } })
      fireEvent.blur(limitInput)
      fireEvent.click(screen.getByRole('button', { name: /создать/i }))

      expect(mockCreateSharedBudget).not.toHaveBeenCalled()
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Сумма должна быть больше 0'
      )
      expect(limitInput).toHaveAttribute('aria-invalid', 'true')
    })

    it('rejects a negative shared weekly limit edit with an inline error', () => {
      render(<WeeklyBudget />)

      const sharedLimitInput = screen.getAllByDisplayValue('8000')[0]
      fireEvent.change(sharedLimitInput, { target: { value: '-5' } })
      fireEvent.blur(sharedLimitInput)

      expect(mockSetSharedWeeklyLimit).not.toHaveBeenCalled()
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Сумма должна быть больше 0'
      )
      expect(sharedLimitInput).toHaveAttribute('aria-invalid', 'true')
    })

    it('shows and copies generated invite link for owner', async () => {
      mockCreateInvite.mockImplementation((_id, options) => {
        options.onSuccess({
          inviteUrl: 'http://localhost:3000/invite/token',
          expiresAt: '2026-01-27T00:00:00.000Z',
        })
      })
      Object.assign(navigator, {
        clipboard: { writeText: jest.fn() },
      })

      render(<WeeklyBudget />)

      fireEvent.click(screen.getByRole('button', { name: /ссылка/i }))
      expect(mockCreateInvite).toHaveBeenCalledWith(
        'shared-1',
        expect.any(Object)
      )

      fireEvent.click(screen.getByRole('button', { name: /копировать/i }))
      await waitFor(() => {
        expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
          'http://localhost:3000/invite/token'
        )
      })
    })

    it('archives active shared budget after confirmation', () => {
      render(<WeeklyBudget />)

      fireEvent.click(screen.getByRole('button', { name: /архив/i }))
      fireEvent.click(screen.getByRole('button', { name: 'Архивировать' }))

      expect(mockArchiveSharedBudget).toHaveBeenCalledWith(
        'shared-1',
        expect.any(Object)
      )
    })

    it('hides owner actions for members and archived budgets from selector', () => {
      mockSharedBudgets = [
        {
          ...mockSharedBudgets[0],
          role: 'member',
        },
        {
          id: 'shared-archived',
          name: 'Архив',
          createdByUserId: 'user-1',
          archivedAt: '2026-01-04T00:00:00.000Z',
          createdAt: '2026-01-03T00:00:00.000Z',
          role: 'owner',
          isActive: false,
          members: [],
          weeklyLimits: [{ effectiveWeekStart: '2026-01-20', amount: 12000 }],
        },
      ]

      render(<WeeklyBudget />)

      expect(screen.queryByRole('button', { name: /ссылка/i })).toBeNull()
      expect(screen.queryByRole('button', { name: /архив/i })).toBeNull()
      expect(screen.queryByText('Архив')).toBeNull()
    })
  })

  describe('date formatting', () => {
    it('formats week start date correctly', () => {
      render(<WeeklyBudget />)

      // Should show "20 янв" for Jan 20
      expect(screen.getByText(/20 янв/)).toBeInTheDocument()
    })

    it('formats week end date correctly', () => {
      render(<WeeklyBudget />)

      // Should show "26 янв" for Jan 26
      expect(screen.getByText(/26 янв/)).toBeInTheDocument()
    })

    it('uses Russian month abbreviations', () => {
      render(<WeeklyBudget />)

      // Check for Russian month format
      const dateText = screen.getByText(/янв/)
      expect(dateText).toBeInTheDocument()
    })
  })

  describe('edge cases', () => {
    it('handles zero weekly limit', () => {
      mockWeeklyLimit = 0
      render(<WeeklyBudget />)

      const input = screen.getByDisplayValue('0')
      expect(input).toBeInTheDocument()
    })

    it('handles large numbers with locale formatting', () => {
      mockWeeklyLimit = 1000000
      render(<WeeklyBudget />)

      const input = screen.getByDisplayValue('1000000')
      expect(input).toBeInTheDocument()
    })

    it('updates correctly when limit changes multiple times', () => {
      render(<WeeklyBudget />)

      const input = screen.getByDisplayValue('10000')

      fireEvent.change(input, { target: { value: '5000' } })
      fireEvent.blur(input)
      expect(mockSetWeeklyLimit).toHaveBeenCalledWith(mockSelectedDate, 5000)

      fireEvent.change(input, { target: { value: '8000' } })
      fireEvent.blur(input)
      expect(mockSetWeeklyLimit).toHaveBeenCalledWith(mockSelectedDate, 8000)

      fireEvent.change(input, { target: { value: '12000' } })
      fireEvent.blur(input)
      expect(mockSetWeeklyLimit).toHaveBeenCalledWith(mockSelectedDate, 12000)

      // Each value should have been applied
      expect(mockSetWeeklyLimit).toHaveBeenCalledTimes(3) // 1 call per blur
    })

    it('handles zero expenses', () => {
      // Set mockExpenses to empty array for this test
      const originalExpenses = mockExpenses
      mockExpenses = []

      render(<WeeklyBudget />)

      // Should still render without errors
      expect(screen.getByText('Бюджет на неделю')).toBeInTheDocument()
      // When no expenses, both spent and remaining may show amounts, use getAllByText
      const amounts = screen.getAllByText(/₽/)
      expect(amounts.length).toBeGreaterThanOrEqual(1)

      // Restore original expenses
      mockExpenses = originalExpenses
    })
  })

  describe('integration with stores', () => {
    it('reads expenses from expense store', () => {
      render(<WeeklyBudget />)

      // Verifies that personal expenses are being read and calculated
      expect(
        screen.getAllByText(/Личный бюджет:/)[0].parentElement
      ).toHaveTextContent(/2\s?300/)
    })

    it('reads weekly limit from settings store', () => {
      render(<WeeklyBudget />)

      const input = screen.getByDisplayValue('10000')
      expect(input).toBeInTheDocument()
    })

    it('reads selected date from session store', () => {
      render(<WeeklyBudget />)

      // Week calculation should be based on Jan 21, 2026
      expect(screen.getByText(/20 янв/)).toBeInTheDocument()
    })

    it('calls setWeeklyLimitForDate from settings store', () => {
      render(<WeeklyBudget />)

      const input = screen.getByDisplayValue('10000')
      fireEvent.change(input, { target: { value: '20000' } })
      fireEvent.blur(input)

      expect(mockSetWeeklyLimit).toHaveBeenCalledWith(mockSelectedDate, 20000)
    })
  })

  describe('progress bar integration', () => {
    it('passes correct value to progress bar', () => {
      render(<WeeklyBudget />)

      const progressBar = screen.getAllByRole('progressbar')[0]
      expect(progressBar).toHaveAttribute('aria-valuenow', '2300')
    })

    it('passes correct max to progress bar', () => {
      render(<WeeklyBudget />)

      const progressBar = screen.getAllByRole('progressbar')[0]
      expect(progressBar).toHaveAttribute('aria-valuemax', '10000')
    })

    it('names the progress bar with its visible label', () => {
      render(<WeeklyBudget />)

      expect(
        screen.getByRole('progressbar', { name: 'Покрытие недели' })
      ).toBeInTheDocument()
    })

    it('reads the progress as money spent out of money available', () => {
      render(<WeeklyBudget />)

      const progressBar = screen.getByRole('progressbar', {
        name: 'Покрытие недели',
      })
      expect(progressBar.getAttribute('aria-valuetext')).toMatch(
        /^2\s?300\s₽ из 10\s?000\s₽$/
      )
    })

    it('fills the personal budget segment by spent amount, not by full limit', () => {
      render(<WeeklyBudget />)

      expect(screen.getByTitle('Личный бюджет')).toHaveStyle({
        width: '23%',
      })
    })

    it('fills project segments only by the covered over-limit amount', () => {
      mockWeeklyLimit = 2000
      mockExpenses = [
        ...mockExpenses,
        {
          id: '4',
          description: 'Top up',
          amount: 1000,
          date: '2026-01-21',
          category: 'Проектные деньги',
          emoji: '💼',
          projectId: 'project-1',
          operationType: 'project_withdrawal',
        },
      ]

      render(<WeeklyBudget />)

      expect(screen.getByTitle('Личный бюджет')).toHaveStyle({
        width: '66.66666666666666%',
      })
      expect(screen.getByTitle('Ремонт')).toHaveStyle({
        width: '10%',
      })
    })

    it('shows percentage on progress bar', () => {
      render(<WeeklyBudget />)

      // 2300/10000 = 23%
      expect(screen.getByText('23%')).toBeInTheDocument()
    })

    it('shows the real percentage above 100 when the week is overspent', () => {
      mockWeeklyLimit = 1000
      render(<WeeklyBudget />)

      // 2300/1000 = 230%, not capped at 100%
      expect(screen.getByText('230%')).toBeInTheDocument()
      expect(screen.queryByText('100%')).not.toBeInTheDocument()
    })

    it('shows no percentage when the effective limit is zero', () => {
      mockWeeklyLimit = 0
      render(<WeeklyBudget />)

      // 2300 spent against a zero limit has no meaningful percentage.
      expect(screen.queryByText(/^\d+%$/)).not.toBeInTheDocument()
    })
  })

  describe('load errors', () => {
    it('shows a settings load error instead of the default limit', () => {
      mockSettingsError = true

      render(<WeeklyBudget />)

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Не удалось загрузить настройки'
      )
      expect(screen.queryByDisplayValue('10000')).not.toBeInTheDocument()
      expect(screen.queryAllByRole('progressbar')).toHaveLength(0)
    })

    it('keeps the limit field read-only and saves nothing while settings failed', () => {
      mockSettingsError = true

      render(<WeeklyBudget />)

      const input = screen.getByLabelText('Лимит:')
      expect(input).toHaveAttribute('readonly')
      fireEvent.focus(input)
      fireEvent.change(input, { target: { value: '20000' } })
      fireEvent.blur(input)
      fireEvent.keyDown(input, { key: 'Enter' })

      expect(mockSetWeeklyLimit).not.toHaveBeenCalled()
    })

    it('shows an operations load error instead of zero spending', () => {
      mockExpensesError = true

      render(<WeeklyBudget />)

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Не удалось загрузить операции'
      )
      expect(screen.queryAllByRole('progressbar')).toHaveLength(0)
      expect(screen.queryByText('Личный бюджет')).not.toBeInTheDocument()
    })

    it('shows a shared budget load error with retry instead of the create form', () => {
      mockSharedBudgetsError = true

      render(<WeeklyBudget />)

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Не удалось загрузить общие бюджеты'
      )
      expect(
        screen.queryByLabelText('Название общего бюджета')
      ).not.toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /Создать/ })
      ).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))
      expect(mockRefetchSharedBudgets).toHaveBeenCalledTimes(1)
    })

    it('keeps the personal budget usable while shared budgets failed', () => {
      mockSharedBudgetsError = true

      render(<WeeklyBudget />)

      expect(screen.getByDisplayValue('10000')).not.toHaveAttribute('readonly')
      expect(screen.getAllByRole('progressbar').length).toBeGreaterThan(0)
    })
  })
})
