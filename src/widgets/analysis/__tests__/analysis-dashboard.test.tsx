import { render, screen, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { getFallbackCategoryColor } from '@/shared/lib/category-color'

import { AnalysisDashboard } from '../ui/analysis-dashboard'

import type { CategoryStat } from '@/shared/lib'
import type { Expense } from '@/shared/types'

// Mock data
let mockExpenses: Expense[] = [
  {
    id: '1',
    description: 'Groceries',
    amount: 5000,
    date: '2026-01-15',
    category: 'Продукты',
    emoji: '🛒',
  },
  {
    id: '2',
    description: 'Coffee',
    amount: 3000,
    date: '2026-01-16',
    category: 'Кафе',
    emoji: '☕',
  },
  {
    id: '3',
    description: 'Transport',
    amount: 2000,
    date: '2026-01-17',
    category: 'Транспорт',
    emoji: '🚌',
  },
  {
    id: '4',
    description: 'Movie',
    amount: 1000,
    date: '2026-01-18',
    category: 'Развлечения',
    emoji: '🎬',
  },
]

let mockSelectedDate = new Date(2026, 0, 15) // Jan 15, 2026
let mockIsLoading = false
let mockIsError = false

// Mock query hooks with legacy aliases for the current component implementation
jest.mock('@/features/edit-expense', () => ({
  ExpenseEditDialog: ({
    expense,
    onClose,
  }: {
    expense: { id: string; description: string }
    onClose: () => void
  }) => (
    <div role="dialog" aria-label="Изменить операцию">
      <span data-testid="editing-expense">{expense.id}</span>
      <button type="button" onClick={onClose}>
        Закрыть редактор
      </button>
    </div>
  ),
}))

jest.mock('@/entities/expense', () => ({
  useExpenses: () => ({ data: mockExpenses, isLoading: false }),
  useExpenseStore: (
    selector?: (state: {
      expenses: Expense[]
      isLoading: boolean
      isError: boolean
    }) => unknown
  ) => {
    const state = {
      expenses: mockExpenses,
      isLoading: mockIsLoading,
      isError: mockIsError,
    }
    return selector ? selector(state) : state
  },
}))

let mockPersonalCategories: Array<{
  id: string
  name: string
  emoji: string
  color?: string | null
}> = []
let mockSharedCategories: Array<{ name: string; color?: string | null }> = []

jest.mock('@/entities/category', () => ({
  useCategories: () => ({ data: mockPersonalCategories, isLoading: false }),
  useSharedBudgetCategoryLists: () => mockSharedCategories,
}))

jest.mock('@/entities/shared-budget', () => ({
  useSharedBudgets: () => ({ data: [{ id: 'shared-budget-1' }] }),
}))

jest.mock('@/entities/session', () => ({
  useSessionStore: (selector?: (state: { selectedDate: Date }) => unknown) => {
    const state = { selectedDate: mockSelectedDate }
    return selector ? selector(state) : state
  },
}))

// Mock shared lib functions
jest.mock('@/shared/lib', () => ({
  formatMoney: jest.requireActual('@/shared/lib/money-amount').formatMoney,
  formatMoneyNumber: jest.requireActual('@/shared/lib/money-amount')
    .formatMoneyNumber,
  formatAmountInput: jest.requireActual('@/shared/lib/money-amount')
    .formatAmountInput,
  ...jest.requireActual('@/shared/lib/category-color'),
  getMonthlyExpenses: jest.fn(
    (
      expenses: Expense[],
      date: Date,
      scope: 'all' | 'personal' | 'shared' = 'all'
    ) => {
      const year = date.getFullYear()
      const month = date.getMonth()

      return expenses.filter((expense) => {
        const expenseDate = new Date(expense.date)
        return (
          (expense.operationType ?? 'expense') === 'expense' &&
          (scope === 'all' ||
            (scope === 'personal' && !expense.sharedBudgetId) ||
            (scope === 'shared' && expense.sharedBudgetId)) &&
          expenseDate.getFullYear() === year &&
          expenseDate.getMonth() === month
        )
      })
    }
  ),
  getCategoryStats: jest.fn(
    (
      expenses: Expense[],
      date: Date,
      scope: 'all' | 'personal' | 'shared' = 'all'
    ): CategoryStat[] => {
      const year = date.getFullYear()
      const month = date.getMonth()

      // Filter expenses for the month
      const monthlyExpenses = expenses.filter((expense) => {
        const expenseDate = new Date(expense.date)
        return (
          (expense.operationType ?? 'expense') === 'expense' &&
          (scope === 'all' ||
            (scope === 'personal' && !expense.sharedBudgetId) ||
            (scope === 'shared' && expense.sharedBudgetId)) &&
          expenseDate.getFullYear() === year &&
          expenseDate.getMonth() === month
        )
      })

      if (monthlyExpenses.length === 0) return []

      // Calculate total
      const total = monthlyExpenses.reduce((sum, e) => sum + e.amount, 0)

      // Group by category and calculate percentages
      const categoryMap = new Map<
        string,
        {
          value: number
          personalValue: number
          sharedValue: number
          projectValue: number
          emoji: string
        }
      >()
      for (const expense of monthlyExpenses) {
        const existing = categoryMap.get(expense.category)
        const sharedValue = expense.sharedBudgetId ? expense.amount : 0
        const projectValue =
          !expense.sharedBudgetId && expense.projectId ? expense.amount : 0
        const personalValue =
          !expense.sharedBudgetId && !expense.projectId ? expense.amount : 0

        if (existing) {
          existing.value += expense.amount
          existing.personalValue += personalValue
          existing.sharedValue += sharedValue
          existing.projectValue += projectValue
        } else {
          categoryMap.set(expense.category, {
            value: expense.amount,
            personalValue,
            sharedValue,
            projectValue,
            emoji: expense.emoji,
          })
        }
      }

      // Convert to stats and sort by value descending
      const stats: CategoryStat[] = Array.from(categoryMap.entries()).map(
        ([name, data]) => ({
          name,
          value: data.value,
          personalValue: data.personalValue,
          sharedValue: data.sharedValue,
          projectValue: data.projectValue,
          emoji: data.emoji,
          percent: total > 0 ? (data.value / total) * 100 : 0,
        })
      )

      return stats.sort((a, b) => b.value - a.value)
    }
  ),
  cn: jest.fn((...args: unknown[]) => {
    return args
      .flat()
      .filter((x) => typeof x === 'string')
      .join(' ')
  }),
}))

// Mock EmptyState component
jest.mock('@/shared/ui', () => ({
  ...jest.requireActual('@/shared/ui'),
  EmptyState: jest.fn(
    ({ title, description }: { title: string; description?: string }) => (
      <div data-testid="empty-state">
        <h3 className="text-sm font-medium text-zinc-400 text-center">
          {title}
        </h3>
        {description && <p>{description}</p>}
      </div>
    )
  ),
}))

describe('AnalysisDashboard', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockIsError = false
    mockPersonalCategories = []
    mockSharedCategories = []
    mockIsLoading = false
    mockSelectedDate = new Date(2026, 0, 15) // Reset to Jan 15, 2026
    mockExpenses = [
      {
        id: '1',
        description: 'Groceries',
        amount: 5000,
        date: '2026-01-15',
        category: 'Продукты',
        emoji: '🛒',
      },
      {
        id: '2',
        description: 'Coffee',
        amount: 3000,
        date: '2026-01-16',
        category: 'Кафе',
        emoji: '☕',
      },
      {
        id: '3',
        description: 'Transport',
        amount: 2000,
        date: '2026-01-17',
        category: 'Транспорт',
        emoji: '🚌',
      },
      {
        id: '4',
        description: 'Movie',
        amount: 1000,
        date: '2026-01-18',
        category: 'Развлечения',
        emoji: '🎬',
      },
    ]
  })

  describe('rendering', () => {
    it('renders a load error instead of empty data when expenses failed to load', () => {
      mockIsError = true
      mockExpenses = []

      render(<AnalysisDashboard />)

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Не удалось загрузить операции для анализа.'
      )
      expect(screen.queryByText(/Анализ за/)).not.toBeInTheDocument()
    })

    it('renders skeleton while expenses are loading', () => {
      mockIsLoading = true

      render(<AnalysisDashboard />)

      expect(screen.getByTestId('analysis-skeleton')).toBeInTheDocument()
      expect(screen.queryByText(/Анализ за/)).not.toBeInTheDocument()
    })

    it('renders header with month and year', () => {
      render(<AnalysisDashboard />)

      expect(screen.getByText(/Анализ за Январь 2026/)).toBeInTheDocument()
    })

    it('renders total spent amount', () => {
      render(<AnalysisDashboard />)

      // Total: 5000 + 3000 + 2000 + 1000 = 11000
      expect(screen.getByTestId('analysis-header-total')).toHaveTextContent(
        /11 000 ₽/
      )
    })

    it('renders personal and project breakdown in header', () => {
      mockExpenses = [
        ...mockExpenses,
        {
          id: '5',
          description: 'Project groceries',
          amount: 2500,
          date: '2026-01-19',
          category: 'Продукты',
          emoji: '🛒',
          projectId: 'project-1',
        },
      ]

      render(<AnalysisDashboard />)

      expect(screen.getByTestId('analysis-header-personal')).toHaveTextContent(
        /Личные: 11 000 ₽/
      )
      expect(screen.getByTestId('analysis-header-project')).toHaveTextContent(
        /Проекты: 2 500 ₽/
      )
      expect(screen.getByTestId('analysis-header-total')).toHaveTextContent(
        /13 500 ₽/
      )
    })

    it('switches analysis totals between all, personal, and shared scopes', () => {
      mockExpenses = [
        {
          id: 'personal',
          description: 'Personal groceries',
          amount: 1000,
          date: '2026-01-15',
          category: 'Продукты',
          emoji: '🛒',
        },
        {
          id: 'project',
          description: 'Project groceries',
          amount: 2500,
          date: '2026-01-16',
          category: 'Продукты',
          emoji: '🛒',
          projectId: 'project-1',
        },
        {
          id: 'shared',
          description: 'Shared groceries',
          amount: 3000,
          date: '2026-01-17',
          category: 'Продукты',
          emoji: '🛒',
          sharedBudgetId: 'shared-budget-1',
        },
      ]

      render(<AnalysisDashboard />)

      expect(screen.getByTestId('analysis-header-total')).toHaveTextContent(
        /6 500 ₽/
      )
      expect(screen.getByTestId('analysis-header-shared')).toHaveTextContent(
        /Общие: 3 000 ₽/
      )
      expect(
        screen.getByTestId('analysis-category-fill-Продукты')
      ).toHaveAttribute('data-fill-mode', 'mixed')

      fireEvent.click(screen.getByRole('button', { name: 'Личные' }))

      expect(screen.getByTestId('analysis-header-total')).toHaveTextContent(
        /3 500 ₽/
      )
      expect(
        screen.queryByTestId('analysis-header-shared')
      ).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Общие' }))

      expect(screen.getByTestId('analysis-header-total')).toHaveTextContent(
        /3 000 ₽/
      )
      expect(screen.getByTestId('analysis-header-shared')).toHaveTextContent(
        /Общие: 3 000 ₽/
      )
      expect(
        screen.queryByTestId('analysis-header-personal')
      ).not.toBeInTheDocument()
      expect(
        screen.queryByTestId('analysis-header-project')
      ).not.toBeInTheDocument()
      expect(
        screen.getByTestId('analysis-category-fill-Продукты')
      ).toHaveAttribute('data-fill-mode', 'shared')
    })

    it('exposes the scope filter as a named group of pressed buttons', () => {
      render(<AnalysisDashboard />)

      const filter = screen.getByRole('group', { name: 'Фильтр аналитики' })
      expect(
        within(filter).getByRole('button', { name: 'Все' })
      ).toHaveAttribute('aria-pressed', 'true')
      expect(
        within(filter).getByRole('button', { name: 'Личные' })
      ).toHaveAttribute('aria-pressed', 'false')

      fireEvent.click(within(filter).getByRole('button', { name: 'Личные' }))

      expect(
        within(filter).getByRole('button', { name: 'Личные' })
      ).toHaveAttribute('aria-pressed', 'true')
      expect(
        within(filter).getByRole('button', { name: 'Все' })
      ).toHaveAttribute('aria-pressed', 'false')
    })

    it('opens editable category details with the current month and scope', () => {
      mockSelectedDate = new Date(2026, 0, 15)
      mockExpenses = [
        {
          id: 'personal',
          description: 'столовка',
          amount: 500,
          date: '2026-01-03',
          category: 'Кафе',
          emoji: '☕',
        },
        {
          id: 'project',
          description: 'столовая',
          amount: 700,
          date: '2026-01-18',
          category: 'Кафе',
          emoji: '☕',
          projectId: 'project-1',
        },
        {
          id: 'shared',
          description: 'кофе общее',
          amount: 900,
          date: '2026-01-20',
          category: 'Кафе',
          emoji: '☕',
          sharedBudgetId: 'shared-1',
        },
        {
          id: 'movement',
          description: 'Взял из проекта',
          amount: 300,
          date: '2026-01-21',
          category: 'Кафе',
          emoji: '💼',
          projectId: 'project-1',
          operationType: 'project_withdrawal',
        },
        {
          id: 'other-month',
          description: 'Кофе февраль',
          amount: 1000,
          date: '2026-02-01',
          category: 'Кафе',
          emoji: '☕',
        },
      ]

      render(<AnalysisDashboard />)
      fireEvent.click(screen.getByRole('button', { name: 'Личные' }))
      fireEvent.click(
        screen.getByRole('button', { name: /Кафе.*Открыть расходы/i })
      )

      const dialog = screen.getByRole('dialog', { name: 'Расходы: Кафе' })
      expect(dialog).toHaveTextContent(/январь 2026.*Личные/)
      expect(screen.getByTestId('category-expense-personal')).toHaveTextContent(
        'столовка'
      )
      expect(screen.getByTestId('category-expense-project')).toHaveTextContent(
        'столовая'
      )
      expect(
        screen.queryByTestId('category-expense-shared')
      ).not.toBeInTheDocument()
      expect(
        screen.queryByTestId('category-expense-movement')
      ).not.toBeInTheDocument()
      expect(
        screen.queryByTestId('category-expense-other-month')
      ).not.toBeInTheDocument()
      expect(
        screen.getByTestId('analysis-category-details-summary')
      ).toHaveTextContent('Найдено: 2 из 2 · 1 200 ₽ из 1 200 ₽')
      expect(
        within(screen.getByTestId('category-expense-personal')).getByRole(
          'button',
          { name: 'Изменить операцию' }
        )
      ).toBeInTheDocument()

      fireEvent.click(
        screen.getByRole('button', { name: 'Закрыть расходы категории' })
      )

      expect(screen.getByText(/Анализ за Январь 2026/)).toBeInTheDocument()
      expect(screen.getByTestId('analysis-header-total')).toHaveTextContent(
        /1 200 ₽/
      )
      expect(
        screen.getByRole('button', { name: /Кафе.*Открыть расходы/i })
      ).toHaveFocus()
    })

    it('opens category details with keyboard activation', async () => {
      const user = userEvent.setup()
      render(<AnalysisDashboard />)

      const category = screen.getByRole('button', {
        name: /Продукты.*Открыть расходы/i,
      })
      category.focus()
      await user.keyboard('{Enter}')

      expect(
        screen.getByRole('dialog', { name: 'Расходы: Продукты' })
      ).toBeInTheDocument()
    })

    it('clears selected name groups when analysis moves away from and back to a month', () => {
      mockSelectedDate = new Date(2026, 0, 15)
      mockExpenses = [
        {
          id: 'january-tea',
          description: 'чай',
          amount: 100,
          date: '2026-01-15',
          category: 'Кафе',
          emoji: '☕',
        },
        {
          id: 'january-water',
          description: 'вода',
          amount: 200,
          date: '2026-01-16',
          category: 'Кафе',
          emoji: '🥤',
        },
        {
          id: 'february-tea',
          description: 'чай',
          amount: 300,
          date: '2026-02-15',
          category: 'Кафе',
          emoji: '☕',
        },
      ]
      const { rerender } = render(<AnalysisDashboard />)

      fireEvent.click(
        screen.getByRole('button', { name: /Кафе.*Открыть расходы/i })
      )
      fireEvent.click(screen.getByRole('button', { name: /чай/ }))
      expect(
        screen.getByTestId('analysis-category-details-summary')
      ).toHaveTextContent('Найдено: 1 из 2 · 100 ₽ из 300 ₽')

      mockSelectedDate = new Date(2026, 1, 15)
      rerender(<AnalysisDashboard />)
      expect(
        screen.getByTestId('analysis-category-details-summary')
      ).toHaveTextContent('Найдено: 1 из 1 · 300 ₽ из 300 ₽')
      expect(screen.getByRole('button', { name: /чай/ })).toHaveAttribute(
        'aria-pressed',
        'false'
      )

      mockSelectedDate = new Date(2026, 0, 15)
      rerender(<AnalysisDashboard />)
      expect(
        screen.getByTestId('analysis-category-details-summary')
      ).toHaveTextContent('Найдено: 2 из 2 · 300 ₽ из 300 ₽')
      expect(screen.getByRole('button', { name: /чай/ })).toHaveAttribute(
        'aria-pressed',
        'false'
      )
    })

    it('opens category details after touch without showing the hover tooltip', () => {
      render(<AnalysisDashboard />)

      const category = screen.getByRole('button', {
        name: /Продукты.*Открыть расходы/i,
      })
      fireEvent.touchStart(category)
      fireEvent.touchEnd(category)
      fireEvent.click(category)

      expect(
        screen.getByRole('dialog', { name: 'Расходы: Продукты' })
      ).toBeInTheDocument()
      expect(
        screen.queryByTestId('analysis-tooltip-Продукты')
      ).not.toBeInTheDocument()
    })

    it('does not show a hover tooltip from emulated mouse events after a tap', () => {
      render(<AnalysisDashboard />)

      const tile = screen.getByTestId('analysis-category-Продукты')
      fireEvent.touchStart(tile)
      fireEvent.mouseEnter(tile)

      expect(
        screen.queryByTestId('analysis-tooltip-Продукты')
      ).not.toBeInTheDocument()
    })

    it('truncates a long category name and keeps it in the title', () => {
      render(<AnalysisDashboard />)

      const name = screen.getByTestId('analysis-category-name-Продукты')
      expect(name).toHaveClass('truncate')
      expect(name).toHaveAttribute('title', 'Продукты')
    })

    it('applies correct container styling', () => {
      const { container } = render(<AnalysisDashboard />)

      expect(container.firstChild).toHaveClass('flex', 'flex-col', 'gap-3')
    })
  })

  describe('month and year display', () => {
    it('displays January correctly', () => {
      mockSelectedDate = new Date(2026, 0, 15)
      render(<AnalysisDashboard />)

      expect(screen.getByText(/Январь 2026/)).toBeInTheDocument()
    })

    it('displays February correctly', () => {
      mockSelectedDate = new Date(2026, 1, 15)
      render(<AnalysisDashboard />)

      expect(screen.getByText(/Февраль 2026/)).toBeInTheDocument()
    })

    it('displays December correctly', () => {
      mockSelectedDate = new Date(2025, 11, 15)
      render(<AnalysisDashboard />)

      expect(screen.getByText(/Декабрь 2025/)).toBeInTheDocument()
    })

    it('displays all Russian month names correctly', () => {
      const months = [
        'Январь',
        'Февраль',
        'Март',
        'Апрель',
        'Май',
        'Июнь',
        'Июль',
        'Август',
        'Сентябрь',
        'Октябрь',
        'Ноябрь',
        'Декабрь',
      ]

      months.forEach((monthName, index) => {
        mockSelectedDate = new Date(2026, index, 15)
        const { unmount } = render(<AnalysisDashboard />)

        expect(
          screen.getByText(new RegExp(`${monthName} 2026`))
        ).toBeInTheDocument()

        unmount()
      })
    })

    it('displays correct year', () => {
      mockSelectedDate = new Date(2025, 5, 15)
      render(<AnalysisDashboard />)

      expect(screen.getByText(/2025/)).toBeInTheDocument()
    })
  })

  describe('category boxes rendering', () => {
    it('renders all category boxes', () => {
      render(<AnalysisDashboard />)

      expect(screen.getByText('Продукты')).toBeInTheDocument()
      expect(screen.getByText('Кафе')).toBeInTheDocument()
      expect(screen.getByText('Транспорт')).toBeInTheDocument()
      expect(screen.getByText('Развлечения')).toBeInTheDocument()
    })

    it('renders category emojis', () => {
      render(<AnalysisDashboard />)

      expect(screen.getByText('🛒')).toBeInTheDocument()
      expect(screen.getByText('☕')).toBeInTheDocument()
      expect(screen.getByText('🚌')).toBeInTheDocument()
      expect(screen.getByText('🎬')).toBeInTheDocument()
    })

    it('renders category percentages', () => {
      render(<AnalysisDashboard />)

      // Продукты: 5000/11000 = 45.45%
      expect(screen.getByText('45%')).toBeInTheDocument()
      // Кафе: 3000/11000 = 27.27%
      expect(screen.getByText('27%')).toBeInTheDocument()
      // Транспорт: 2000/11000 = 18.18%
      expect(screen.getByText('18%')).toBeInTheDocument()
      // Развлечения: 1000/11000 = 9.09%
      expect(screen.getByText('9%')).toBeInTheDocument()
    })

    it('renders categories in sorted order by value', () => {
      const { container } = render(<AnalysisDashboard />)

      // The category name has responsive classes: text-[10px] sm:text-xs, but contains font-medium and text-white
      const categories = Array.from(
        container.querySelectorAll('.font-medium.text-white')
      )
      const categoryNames = categories.map((el) => el.textContent)

      expect(categoryNames).toEqual([
        'Продукты',
        'Кафе',
        'Транспорт',
        'Развлечения',
      ])
    })
  })

  describe('tooltip interactions', () => {
    it('does not show tooltip by default', () => {
      render(<AnalysisDashboard />)

      expect(screen.queryByText(/Всего:/)).not.toBeInTheDocument()
    })

    it('shows tooltip on mouse enter', () => {
      render(<AnalysisDashboard />)

      const categoryBox = screen.getByText('Продукты').parentElement
      if (categoryBox?.parentElement) {
        fireEvent.mouseEnter(categoryBox.parentElement)

        expect(
          screen.getByTestId('analysis-tooltip-total-Продукты')
        ).toHaveTextContent(/Всего: 5 000 ₽/)
        expect(
          screen.getByTestId('analysis-tooltip-personal-Продукты')
        ).toHaveTextContent(/Личные: 5 000 ₽/)
        expect(
          screen.getByTestId('analysis-tooltip-project-Продукты')
        ).toHaveTextContent(/Проекты: 0 ₽/)
      }
    })

    it('hides tooltip on mouse leave', () => {
      render(<AnalysisDashboard />)

      const categoryBox = screen.getByText('Продукты').parentElement
      if (categoryBox?.parentElement) {
        fireEvent.mouseEnter(categoryBox.parentElement)
        expect(
          screen.getByTestId('analysis-tooltip-total-Продукты')
        ).toBeInTheDocument()

        fireEvent.mouseLeave(categoryBox.parentElement)
        expect(
          screen.queryByTestId('analysis-tooltip-total-Продукты')
        ).not.toBeInTheDocument()
      }
    })

    it('shows correct amount in tooltip for each category', () => {
      render(<AnalysisDashboard />)

      const cafeBox = screen.getByText('Кафе').parentElement
      if (cafeBox?.parentElement) {
        fireEvent.mouseEnter(cafeBox.parentElement)

        expect(
          screen.getByTestId('analysis-tooltip-total-Кафе')
        ).toHaveTextContent(/Всего: 3 000 ₽/)
      }
    })

    it('formats tooltip amounts with Russian locale', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Big expense',
          amount: 125500,
          date: '2026-01-15',
          category: 'Большая покупка',
          emoji: '💰',
        },
      ]

      render(<AnalysisDashboard />)

      const categoryBox = screen.getByText('Большая покупка').parentElement
      if (categoryBox?.parentElement) {
        fireEvent.mouseEnter(categoryBox.parentElement)

        expect(
          screen.getByTestId('analysis-tooltip-total-Большая покупка')
        ).toHaveTextContent(/Всего: 125 500 ₽/)
        expect(
          screen.getByTestId('analysis-tooltip-personal-Большая покупка')
        ).toHaveTextContent(/Личные: 125 500 ₽/)
      }
    })

    it('shows mixed personal and project breakdown in tooltip', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Personal transport',
          amount: 1000,
          date: '2026-01-15',
          category: 'Транспорт',
          emoji: '🚌',
        },
        {
          id: '2',
          description: 'Project transport',
          amount: 4000,
          date: '2026-01-16',
          category: 'Транспорт',
          emoji: '🚌',
          projectId: 'project-1',
        },
      ]

      render(<AnalysisDashboard />)

      const categoryBox = screen.getByText('Транспорт').parentElement
      if (categoryBox?.parentElement) {
        fireEvent.mouseEnter(categoryBox.parentElement)

        expect(
          screen.getByTestId('analysis-tooltip-total-Транспорт')
        ).toHaveTextContent(/Всего: 5 000 ₽/)
        expect(
          screen.getByTestId('analysis-tooltip-personal-Транспорт')
        ).toHaveTextContent(/Личные: 1 000 ₽/)
        expect(
          screen.getByTestId('analysis-tooltip-project-Транспорт')
        ).toHaveTextContent(/Проекты: 4 000 ₽/)
      }
    })
  })

  describe('empty state', () => {
    it('shows empty message when no expenses', () => {
      mockExpenses = []
      render(<AnalysisDashboard />)

      expect(screen.getByText('Нет данных за этот месяц')).toBeInTheDocument()
    })

    it('does not render category boxes when no expenses', () => {
      mockExpenses = []
      render(<AnalysisDashboard />)

      expect(screen.queryByText('Продукты')).not.toBeInTheDocument()
      expect(screen.queryByText('Кафе')).not.toBeInTheDocument()
    })

    it('shows zero total when no expenses', () => {
      mockExpenses = []
      render(<AnalysisDashboard />)

      expect(screen.getByText('0 ₽')).toBeInTheDocument()
    })

    it('shows empty message when expenses are from different month', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'February expense',
          amount: 1000,
          date: '2026-02-15',
          category: 'Другое',
          emoji: '📦',
        },
      ]

      // View date is January
      mockSelectedDate = new Date(2026, 0, 15)

      render(<AnalysisDashboard />)

      expect(screen.getByText('Нет данных за этот месяц')).toBeInTheDocument()
    })

    it('applies correct empty state styling', () => {
      mockExpenses = []
      render(<AnalysisDashboard />)

      const emptyMessage = screen.getByText('Нет данных за этот месяц')
      // Now using EmptyState component with updated styling
      expect(emptyMessage).toHaveClass(
        'text-sm',
        'font-medium',
        'text-zinc-400',
        'text-center'
      )
    })
  })

  describe('total spent calculation', () => {
    it('calculates total correctly for multiple categories', () => {
      render(<AnalysisDashboard />)

      // 5000 + 3000 + 2000 + 1000 = 11000
      expect(screen.getByTestId('analysis-header-total')).toHaveTextContent(
        /11 000 ₽/
      )
    })

    it('calculates total correctly for single expense', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Single',
          amount: 500,
          date: '2026-01-15',
          category: 'Тест',
          emoji: '🧪',
        },
      ]

      render(<AnalysisDashboard />)

      expect(screen.getByTestId('analysis-header-total')).toHaveTextContent(
        /500 ₽/
      )
    })

    it('formats large amounts with locale formatting', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Big',
          amount: 999999,
          date: '2026-01-15',
          category: 'Большая',
          emoji: '💰',
        },
      ]

      render(<AnalysisDashboard />)

      expect(screen.getByTestId('analysis-header-total')).toHaveTextContent(
        /999 999 ₽/
      )
    })

    it('handles decimal amounts correctly', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Decimal',
          amount: 123.45,
          date: '2026-01-15',
          category: 'Тест',
          emoji: '🧪',
        },
      ]

      render(<AnalysisDashboard />)

      // Russian locale may use comma or period for decimals
      expect(screen.getByTestId('analysis-header-total')).toHaveTextContent(
        /123\.45 ₽|123,45 ₽/
      )
    })
  })

  describe('category box visual properties', () => {
    it('renders category boxes with appropriate styling', () => {
      render(<AnalysisDashboard />)

      const categoryBox = screen.getByText('Продукты').parentElement
      expect(categoryBox).toHaveClass(
        'flex',
        'cursor-pointer',
        'flex-col',
        'items-center',
        'justify-center',
        'rounded-lg',
        'transition-transform',
        'hover:scale-105'
      )
    })

    it('fills a tile with the stored category color', () => {
      mockPersonalCategories = [
        { id: 'food', name: 'Продукты', emoji: '🛒', color: '#be185d' },
      ]

      render(<AnalysisDashboard />)

      const categoryBox = screen.getByTestId('analysis-category-fill-Продукты')

      expect(categoryBox).toHaveStyle({ backgroundColor: '#be185d' })
      expect(categoryBox).toHaveAttribute('data-color', '#be185d')
      expect(
        screen.getByTestId('analysis-category-scope-Продукты')
      ).toHaveTextContent('Личные')
    })

    it('falls back to the stable palette color by name', () => {
      mockPersonalCategories = [
        { id: 'food', name: 'Продукты', emoji: '🛒', color: null },
      ]

      render(<AnalysisDashboard />)

      expect(
        screen.getByTestId('analysis-category-fill-Продукты')
      ).toHaveAttribute('data-color', getFallbackCategoryColor('Продукты'))
    })

    it('uses the shared category color for a shared-only tile', () => {
      mockPersonalCategories = [
        { id: 'food', name: 'Продукты', emoji: '🛒', color: '#be185d' },
      ]
      mockSharedCategories = [{ name: 'Продукты', color: '#0369a1' }]
      mockExpenses = [
        {
          id: 'shared',
          description: 'Shared groceries',
          amount: 3000,
          date: '2026-01-17',
          category: 'Продукты',
          emoji: '🛒',
          sharedBudgetId: 'shared-budget-1',
        },
      ]

      render(<AnalysisDashboard />)

      expect(
        screen.getByTestId('analysis-category-fill-Продукты')
      ).toHaveAttribute('data-color', '#0369a1')
      expect(
        screen.getByTestId('analysis-category-scope-Продукты')
      ).toHaveTextContent('Общие')
    })

    it('uses split fill for mixed categories', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Personal groceries',
          amount: 3000,
          date: '2026-01-15',
          category: 'Продукты',
          emoji: '🛒',
        },
        {
          id: '2',
          description: 'Project groceries',
          amount: 2000,
          date: '2026-01-16',
          category: 'Продукты',
          emoji: '🛒',
          projectId: 'project-1',
        },
      ]

      render(<AnalysisDashboard />)

      const categoryBox = screen.getByTestId('analysis-category-fill-Продукты')

      expect(categoryBox).toHaveAttribute('data-fill-mode', 'mixed')
      expect(
        screen.getByTestId('analysis-category-scope-Продукты')
      ).toHaveTextContent('Личные · Проекты')
    })

    it('renders category names with correct styling', () => {
      render(<AnalysisDashboard />)

      const categoryName = screen.getByText('Продукты')
      expect(categoryName).toHaveClass(
        'mt-1',
        'text-xs',
        'font-medium',
        'text-white'
      )
    })

    it('renders percentages with correct styling', () => {
      render(<AnalysisDashboard />)

      const percentage = screen.getByText('45%')
      expect(percentage).toHaveClass('text-xs', 'text-white/80')
    })

    it('renders emojis with correct styling', () => {
      render(<AnalysisDashboard />)

      const emoji = screen.getByText('🛒')
      expect(emoji).toHaveClass('text-2xl')
    })
  })

  describe('category grid layout', () => {
    it('applies flex-wrap layout for category grid', () => {
      render(<AnalysisDashboard />)

      const grid = screen.getByTestId('analysis-category-grid')
      expect(grid).toBeInTheDocument()
      expect(grid).toHaveClass(
        'flex',
        'flex-wrap',
        'items-center',
        'justify-center',
        'gap-2'
      )
    })

    it('renders multiple categories in grid', () => {
      render(<AnalysisDashboard />)

      const categories = screen.getAllByText(/\d+%/)
      expect(categories.length).toBe(4)
    })
  })

  describe('header styling', () => {
    it('applies correct styling to header text', () => {
      render(<AnalysisDashboard />)

      const header = screen.getByText(/Анализ за/)
      expect(header).toHaveClass('text-base', 'font-medium', 'text-zinc-100')
    })

    it('applies correct styling to total amount', () => {
      render(<AnalysisDashboard />)

      const total = screen.getByTestId('analysis-header-total')
      expect(total).toHaveClass(
        'text-base',
        'font-semibold',
        'text-emerald-400'
      )
    })

    it('applies flexbox layout to header', () => {
      render(<AnalysisDashboard />)

      const header = screen.getByText(/Анализ за/).parentElement
      expect(header?.parentElement).toHaveClass('flex', 'flex-col')
    })
  })

  describe('integration with stores', () => {
    it('reads expenses from expense store', () => {
      render(<AnalysisDashboard />)

      expect(screen.getByText('Продукты')).toBeInTheDocument()
      expect(screen.getByText('Кафе')).toBeInTheDocument()
    })

    it('reads selectedDate from session store', () => {
      mockSelectedDate = new Date(2025, 5, 15)
      render(<AnalysisDashboard />)

      expect(screen.getByText(/Июнь 2025/)).toBeInTheDocument()
    })

    it('updates display when selectedDate changes', () => {
      mockSelectedDate = new Date(2026, 0, 15)
      const { unmount } = render(<AnalysisDashboard />)

      expect(screen.getByText(/Январь 2026/)).toBeInTheDocument()
      unmount()

      mockSelectedDate = new Date(2026, 5, 15)
      render(<AnalysisDashboard />)

      expect(screen.getByText(/Июнь 2026/)).toBeInTheDocument()
    })
  })

  describe('edge cases', () => {
    it('handles expenses on first day of month', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'First day',
          amount: 1000,
          date: '2026-01-01',
          category: 'Тест',
          emoji: '🧪',
        },
      ]

      render(<AnalysisDashboard />)

      expect(screen.getByText('Тест')).toBeInTheDocument()
    })

    it('handles expenses on last day of month', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Last day',
          amount: 1000,
          date: '2026-01-31',
          category: 'Тест',
          emoji: '🧪',
        },
      ]

      render(<AnalysisDashboard />)

      expect(screen.getByText('Тест')).toBeInTheDocument()
    })

    it('handles leap year February', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Leap day',
          amount: 1000,
          date: '2024-02-29',
          category: 'Тест',
          emoji: '🧪',
        },
      ]
      mockSelectedDate = new Date(2024, 1, 29)

      render(<AnalysisDashboard />)

      expect(screen.getByText(/Февраль 2024/)).toBeInTheDocument()
    })

    it('handles single category with 100% share', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Only one',
          amount: 5000,
          date: '2026-01-15',
          category: 'Единственная',
          emoji: '🔥',
        },
      ]

      render(<AnalysisDashboard />)

      expect(screen.getByText('100%')).toBeInTheDocument()
    })

    it('handles very large amounts', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Huge',
          amount: 9999999,
          date: '2026-01-15',
          category: 'Огромная',
          emoji: '💎',
        },
      ]

      render(<AnalysisDashboard />)

      expect(screen.getByTestId('analysis-header-total')).toHaveTextContent(
        /9 999 999 ₽/
      )
    })

    it('handles zero amount expense', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Zero',
          amount: 0,
          date: '2026-01-15',
          category: 'Нулевая',
          emoji: '⭕',
        },
      ]

      render(<AnalysisDashboard />)

      expect(screen.getByText('0 ₽')).toBeInTheDocument()
    })

    it('handles multiple expenses in same category', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Coffee 1',
          amount: 300,
          date: '2026-01-15',
          category: 'Кафе',
          emoji: '☕',
        },
        {
          id: '2',
          description: 'Coffee 2',
          amount: 400,
          date: '2026-01-16',
          category: 'Кафе',
          emoji: '☕',
        },
        {
          id: '3',
          description: 'Coffee 3',
          amount: 300,
          date: '2026-01-17',
          category: 'Кафе',
          emoji: '☕',
        },
      ]

      render(<AnalysisDashboard />)

      // Should show single category with combined amount: 1000
      expect(screen.getByText('Кафе')).toBeInTheDocument()
      expect(screen.getByText('100%')).toBeInTheDocument()

      const cafeBox = screen.getByText('Кафе').parentElement
      if (cafeBox?.parentElement) {
        fireEvent.mouseEnter(cafeBox.parentElement)
        expect(
          screen.getByTestId('analysis-tooltip-total-Кафе')
        ).toHaveTextContent(/Всего: 1 000 ₽/)
      }
    })
  })

  describe('Russian locale formatting', () => {
    it('uses Russian locale for amount formatting', () => {
      render(<AnalysisDashboard />)

      // Russian locale uses space as thousands separator
      expect(screen.getByTestId('analysis-header-total')).toHaveTextContent(
        /11 000 ₽/
      )
    })

    it('uses Russian month names', () => {
      render(<AnalysisDashboard />)

      expect(screen.getByText(/Январь/)).toBeInTheDocument()
    })

    it('uses Russian text for analysis header', () => {
      render(<AnalysisDashboard />)

      expect(screen.getByText(/Анализ за/)).toBeInTheDocument()
    })

    it('uses Russian text for empty state', () => {
      mockExpenses = []
      render(<AnalysisDashboard />)

      expect(screen.getByText('Нет данных за этот месяц')).toBeInTheDocument()
    })
  })

  describe('percentage calculations', () => {
    it('calculates percentages that sum to 100%', () => {
      render(<AnalysisDashboard />)

      const percentages = screen.getAllByText(/\d+%/)
      const values = percentages.map((el) =>
        parseInt(el.textContent?.replace('%', '') || '0')
      )
      const sum = values.reduce((a, b) => a + b, 0)

      // Due to rounding, sum should be close to 100
      expect(sum).toBeGreaterThanOrEqual(99)
      expect(sum).toBeLessThanOrEqual(101)
    })

    it('rounds percentages to whole numbers', () => {
      render(<AnalysisDashboard />)

      const percentages = screen.getAllByText(/\d+%/)
      percentages.forEach((el) => {
        const text = el.textContent || ''
        expect(text).toMatch(/^\d+%$/)
        expect(text).not.toMatch(/\.\d+%$/)
      })
    })
  })
})
