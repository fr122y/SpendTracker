import { fireEvent, render, screen, within } from '@testing-library/react'

import { resetFormDrafts } from '@/shared/lib/hooks/use-form-draft'

import { ExpenseLog } from '../ui/expense-log'

import type { Expense, Pocket } from '@/shared/types'

// Mock data
let mockPockets: Pocket[] | undefined = undefined
let mockExpenses: Expense[] = [
  {
    id: '1',
    description: 'Coffee',
    amount: 250,
    date: '2026-01-23',
    category: 'Кафе',
    emoji: '☕',
  },
  {
    id: '2',
    description: 'Lunch',
    amount: 450,
    date: '2026-01-23',
    category: 'Еда',
    emoji: '🍽️',
  },
  {
    id: '3',
    description: 'Transport',
    amount: 100,
    date: '2026-01-23',
    category: 'Транспорт',
    emoji: '🚇',
  },
  {
    id: '4',
    description: 'Project expense',
    amount: 5000,
    date: '2026-01-23',
    category: 'Проект',
    emoji: '💼',
    projectId: 'project-123', // Should be filtered out
  },
  {
    id: '5',
    description: 'Yesterday expense',
    amount: 300,
    date: '2026-01-22',
    category: 'Разное',
    emoji: '📦',
  },
]

let mockSelectedDate = new Date(2026, 0, 23) // Jan 23, 2026
const mockDeleteExpense = jest.fn()
let mockIsLoading = false
let mockIsError = false

// Mock query hooks with legacy aliases for the current component implementation
jest.mock('@/entities/expense', () => ({
  useExpenses: () => ({ data: mockExpenses, isLoading: false }),
  useDeleteExpense: () => ({ mutate: mockDeleteExpense, isPending: false }),
  useUpdateExpense: () => ({ mutate: jest.fn(), isPending: false }),
  useDeleteExpenseWithUndo: () => mockDeleteExpense,
  useExpenseStore: (
    selector?: (state: {
      expenses: Expense[]
      isLoading: boolean
      isError: boolean
      deleteExpense: (id: string) => void
    }) => unknown
  ) => {
    const state = {
      expenses: mockExpenses,
      isLoading: mockIsLoading,
      isError: mockIsError,
      deleteExpense: mockDeleteExpense,
    }
    return selector ? selector(state) : state
  },
  ExpenseList: jest.fn(
    ({
      expenses,
      onDelete,
      onOpenEditor,
    }: {
      expenses: Expense[]
      onDelete: (id: string) => void
      onOpenEditor?: (expense: Expense) => void
    }) => (
      <div data-testid="expense-list">
        <div data-testid="expense-count">{expenses.length}</div>
        <button onClick={() => onDelete('test-id')}>Delete Test</button>
        {expenses[0] && (
          <button onClick={() => onOpenEditor?.(expenses[0])}>Edit Test</button>
        )}
      </div>
    )
  ),
}))

jest.mock('@/entities/pocket', () => ({
  usePockets: () => ({
    data: mockPockets,
    isLoading: !mockPockets,
    isPending: !mockPockets,
  }),
}))

jest.mock('@/entities/session', () => ({
  useSessionStore: (selector?: (state: { selectedDate: Date }) => unknown) => {
    const state = { selectedDate: mockSelectedDate }
    return selector ? selector(state) : state
  },
}))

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

// Mock ExpenseForm component
jest.mock('@/features/add-expense', () => ({
  ExpenseForm: jest.fn(() => (
    <div data-testid="expense-form">Expense Form</div>
  )),
}))

// Mock shared lib functions
jest.mock('@/shared/lib', () => ({
  formatMoney: jest.requireActual('@/shared/lib/money-amount').formatMoney,
  formatMoneyNumber: jest.requireActual('@/shared/lib/money-amount')
    .formatMoneyNumber,
  formatAmountInput: jest.requireActual('@/shared/lib/money-amount')
    .formatAmountInput,
  // The real selectors, so the day and scope rules under test are the app's.
  getDailyOperations: jest.requireActual('@/shared/lib/finance-selectors')
    .getDailyOperations,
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
    ({
      title,
      description,
      action,
    }: {
      title: string
      description?: string
      action?: { label: string; onClick: () => void }
    }) => (
      <div data-testid="empty-state">
        <p>{title}</p>
        {description && <p>{description}</p>}
        {action && (
          <button type="button" onClick={action.onClick}>
            {action.label}
          </button>
        )}
      </div>
    )
  ),
}))

// Form drafts outlive a rendered form; start every test with empty ones.
beforeEach(() => resetFormDrafts())

describe('ExpenseLog', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockIsLoading = false
    mockIsError = false
    mockPockets = undefined
    mockSelectedDate = new Date(2026, 0, 23) // Reset to Jan 23, 2026
    mockExpenses = [
      {
        id: '1',
        description: 'Coffee',
        amount: 250,
        date: '2026-01-23',
        category: 'Кафе',
        emoji: '☕',
      },
      {
        id: '2',
        description: 'Lunch',
        amount: 450,
        date: '2026-01-23',
        category: 'Еда',
        emoji: '🍽️',
      },
      {
        id: '3',
        description: 'Transport',
        amount: 100,
        date: '2026-01-23',
        category: 'Транспорт',
        emoji: '🚇',
      },
      {
        id: '4',
        description: 'Project expense',
        amount: 5000,
        date: '2026-01-23',
        category: 'Проект',
        emoji: '💼',
        projectId: 'project-123',
      },
      {
        id: '5',
        description: 'Yesterday expense',
        amount: 300,
        date: '2026-01-22',
        category: 'Разное',
        emoji: '📦',
      },
    ]
  })

  describe('rendering', () => {
    it('renders skeleton while expenses are loading', () => {
      mockIsLoading = true

      render(<ExpenseLog />)

      expect(screen.getByTestId('expense-log-skeleton')).toBeInTheDocument()
      expect(screen.queryByTestId('expense-form')).not.toBeInTheDocument()
    })

    it('renders a load error instead of an empty day when expenses failed to load', () => {
      mockIsError = true
      mockExpenses = []

      render(<ExpenseLog />)

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Не удалось загрузить операции.'
      )
      expect(screen.queryByTestId('expense-log-total')).not.toBeInTheDocument()
      expect(screen.queryByTestId('empty-state')).not.toBeInTheDocument()
      expect(screen.queryByTestId('expense-form')).not.toBeInTheDocument()
    })

    it('renders header with formatted date', () => {
      render(<ExpenseLog />)

      expect(screen.getByText(/Операции за 23 января 2026/)).toBeInTheDocument()
    })

    it('renders daily total amount', () => {
      render(<ExpenseLog />)

      // Total: personal expenses + project expense
      expect(screen.getByText(/5\s?800 ₽/)).toBeInTheDocument()
    })

    it('renders ExpenseForm component', () => {
      render(<ExpenseLog />)

      expect(screen.getByTestId('expense-form')).toBeInTheDocument()
    })

    it('renders ExpenseList component', () => {
      render(<ExpenseLog />)

      expect(screen.getByTestId('expense-list')).toBeInTheDocument()
    })

    it('applies correct container styling', () => {
      const { container } = render(<ExpenseLog />)

      expect(container.firstChild).toHaveClass('flex', 'flex-col', 'gap-3')
    })
  })

  describe('date formatting', () => {
    it('formats January date correctly', () => {
      render(<ExpenseLog />)

      expect(screen.getByText(/23 января 2026/)).toBeInTheDocument()
    })

    it('formats date with correct Russian month name', () => {
      // Test with February
      mockSelectedDate = new Date(2026, 1, 15) // Feb 15, 2026

      render(<ExpenseLog />)

      expect(screen.getByText(/15 февраля 2026/)).toBeInTheDocument()
    })

    it('formats date with correct Russian month name for December', () => {
      // Test with December
      mockSelectedDate = new Date(2026, 11, 31) // Dec 31, 2026

      render(<ExpenseLog />)

      expect(screen.getByText(/31 декабря 2026/)).toBeInTheDocument()
    })
  })

  describe('expense filtering', () => {
    it('filters out expenses from other dates', () => {
      render(<ExpenseLog />)

      const expenseCount = screen.getByTestId('expense-count')
      // Should show 4 operations (not including yesterday's expense)
      expect(expenseCount).toHaveTextContent('4')
    })

    it('shows project expenses in the default journal view', () => {
      render(<ExpenseLog />)

      const expenseCount = screen.getByTestId('expense-count')
      expect(expenseCount).toHaveTextContent('4')
    })

    it('filters pocket purchases and transfers together', () => {
      mockExpenses = [
        ...mockExpenses,
        {
          id: 'pocket-purchase',
          description: 'Train tickets',
          amount: 900,
          date: '2026-01-23',
          category: 'Путешествия',
          emoji: '🚆',
          pocketId: 'pocket-1',
        },
        {
          id: 'pocket-transfer',
          description: 'Groceries from pocket',
          amount: 400,
          date: '2026-01-23',
          category: 'Перевод из кармана',
          emoji: '↗️',
          pocketId: 'pocket-1',
          operationType: 'pocket_transfer',
        },
      ]

      render(<ExpenseLog />)
      fireEvent.click(
        within(screen.getByLabelText('Фильтр операций')).getByRole('button', {
          name: 'Карманы',
        })
      )

      expect(screen.getByTestId('expense-count')).toHaveTextContent('2')
    })

    it('calculates daily total including project expenses', () => {
      render(<ExpenseLog />)

      expect(screen.getByText(/5\s?800 ₽/)).toBeInTheDocument()
    })

    it('shows only expenses for selected date', () => {
      // Change selected date to yesterday
      mockSelectedDate = new Date(2026, 0, 22)

      render(<ExpenseLog />)

      const expenseCount = screen.getByTestId('expense-count')
      // Should show 1 expense (yesterday's expense)
      expect(expenseCount).toHaveTextContent('1')
    })

    it('filters daily operations by shared budget scope', () => {
      mockExpenses = [
        {
          id: 'personal-1',
          description: 'Coffee',
          amount: 250,
          date: '2026-01-23',
          category: 'Кафе',
          emoji: '☕',
        },
        {
          id: 'shared-1',
          description: 'Dinner',
          amount: 1200,
          date: '2026-01-23',
          category: 'Продукты',
          emoji: '🧺',
          sharedBudgetId: 'shared-budget-1',
          sharedBudgetName: 'Дом',
          authorName: 'Партнер',
        },
      ]

      render(<ExpenseLog />)

      const budgetFilter = screen.getByLabelText('Фильтр бюджета')
      fireEvent.click(
        within(budgetFilter).getByRole('button', { name: 'Общие' })
      )

      expect(screen.getByTestId('expense-count')).toHaveTextContent('1')
    })

    it('composes shared scope with existing operation filters', () => {
      mockExpenses = [
        {
          id: 'shared-1',
          description: 'Dinner',
          amount: 1200,
          date: '2026-01-23',
          category: 'Продукты',
          emoji: '🧺',
          sharedBudgetId: 'shared-budget-1',
        },
        {
          id: 'project-1',
          description: 'Project expense',
          amount: 5000,
          date: '2026-01-23',
          category: 'Проект',
          emoji: '💼',
          projectId: 'project-123',
        },
      ]

      render(<ExpenseLog />)

      const budgetFilter = screen.getByLabelText('Фильтр бюджета')
      const operationFilter = screen.getByLabelText('Фильтр операций')
      fireEvent.click(
        within(budgetFilter).getByRole('button', { name: 'Общие' })
      )
      fireEvent.click(
        within(operationFilter).getByRole('button', { name: 'Проекты' })
      )

      expect(screen.queryByTestId('expense-list')).not.toBeInTheDocument()
      expect(
        screen.getByText('Нет операций по выбранному фильтру')
      ).toBeInTheDocument()
      expect(
        screen.queryByText('Нет операций за этот день')
      ).not.toBeInTheDocument()
    })

    it('resets both filters from the filtered empty state', () => {
      mockExpenses = [
        {
          id: 'personal-1',
          description: 'Coffee',
          amount: 250,
          date: '2026-01-23',
          category: 'Кафе',
          emoji: '☕',
        },
      ]

      render(<ExpenseLog />)

      const budgetFilter = screen.getByLabelText('Фильтр бюджета')
      const operationFilter = screen.getByLabelText('Фильтр операций')
      fireEvent.click(
        within(budgetFilter).getByRole('button', { name: 'Общие' })
      )
      fireEvent.click(
        within(operationFilter).getByRole('button', { name: 'Карманы' })
      )
      fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтр' }))

      expect(screen.getByTestId('expense-count')).toHaveTextContent('1')
      expect(
        within(budgetFilter).getByRole('button', { name: 'Все' })
      ).toHaveAttribute('aria-pressed', 'true')
      expect(
        within(operationFilter).getByRole('button', { name: 'Все' })
      ).toHaveAttribute('aria-pressed', 'true')
    })

    it('exposes both filters as named groups of pressed buttons', () => {
      render(<ExpenseLog />)

      const budgetFilter = screen.getByRole('group', { name: 'Фильтр бюджета' })
      const operationFilter = screen.getByRole('group', {
        name: 'Фильтр операций',
      })
      expect(
        within(budgetFilter).getByRole('button', { name: 'Все' })
      ).toHaveAttribute('aria-pressed', 'true')
      expect(
        within(operationFilter).getByRole('button', { name: 'Проекты' })
      ).toHaveAttribute('aria-pressed', 'false')

      fireEvent.click(
        within(budgetFilter).getByRole('button', { name: 'Общие' })
      )
      fireEvent.click(
        within(operationFilter).getByRole('button', { name: 'Проекты' })
      )

      expect(
        within(budgetFilter).getByRole('button', { name: 'Общие' })
      ).toHaveAttribute('aria-pressed', 'true')
      expect(
        within(budgetFilter).getByRole('button', { name: 'Все' })
      ).toHaveAttribute('aria-pressed', 'false')
      expect(
        within(operationFilter).getByRole('button', { name: 'Проекты' })
      ).toHaveAttribute('aria-pressed', 'true')
      expect(
        within(operationFilter).getByRole('button', { name: 'Все' })
      ).toHaveAttribute('aria-pressed', 'false')
    })
  })

  describe('daily total calculation', () => {
    it('calculates total for multiple expenses', () => {
      render(<ExpenseLog />)

      // 250 + 450 + 100 + 5 000 = 5 800; the 300 of the day before is left out.
      expect(screen.getByTestId('expense-log-total')).toHaveTextContent(
        /^5\s800 ₽$/
      )
    })

    it('shows zero when no expenses for the day', () => {
      mockExpenses = []
      render(<ExpenseLog />)

      expect(screen.getByText(/0 ₽/)).toBeInTheDocument()
    })

    it('formats large amounts with locale formatting', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Big purchase',
          amount: 125500,
          date: '2026-01-23',
          category: 'Покупки',
          emoji: '🛍️',
        },
      ]

      render(<ExpenseLog />)

      // Should format with Russian locale (space as thousands separator)
      expect(screen.getByText(/125 500 ₽/)).toBeInTheDocument()
    })

    it('handles single expense correctly', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Coffee',
          amount: 250,
          date: '2026-01-23',
          category: 'Кафе',
          emoji: '☕',
        },
      ]

      render(<ExpenseLog />)

      expect(screen.getByText(/250 ₽/)).toBeInTheDocument()
    })

    it('counts only the budget chosen in the scope filter', () => {
      mockExpenses = [
        {
          id: 'personal-1',
          description: 'Coffee',
          amount: 250,
          date: '2026-01-23',
          category: 'Кафе',
          emoji: '☕',
        },
        {
          id: 'shared-1',
          description: 'Dinner',
          amount: 1200,
          date: '2026-01-23',
          category: 'Продукты',
          emoji: '🧺',
          sharedBudgetId: 'shared-budget-1',
        },
      ]

      render(<ExpenseLog />)

      const total = screen.getByTestId('expense-log-total')
      const budgetFilter = screen.getByLabelText('Фильтр бюджета')
      expect(total).toHaveTextContent(/1 450 ₽/)

      fireEvent.click(
        within(budgetFilter).getByRole('button', { name: 'Личные' })
      )
      expect(total).toHaveTextContent(/^250 ₽$/)

      fireEvent.click(
        within(budgetFilter).getByRole('button', { name: 'Общие' })
      )
      expect(total).toHaveTextContent(/1 200 ₽/)
    })

    describe('follows the operation filter', () => {
      beforeEach(() => {
        mockExpenses = [
          {
            id: 'personal-1',
            description: 'Coffee',
            amount: 1000,
            date: '2026-01-23',
            category: 'Кафе',
            emoji: '☕',
          },
          {
            id: 'project-1',
            description: 'Project expense',
            amount: 500,
            date: '2026-01-23',
            category: 'Проект',
            emoji: '💼',
            projectId: 'project-123',
          },
          {
            id: 'project-withdrawal-1',
            description: 'Taken from project',
            amount: 700,
            date: '2026-01-23',
            category: 'Проект',
            emoji: '💼',
            projectId: 'project-123',
            operationType: 'project_withdrawal',
          },
          {
            id: 'pocket-transfer-1',
            description: 'Groceries from pocket',
            amount: 300,
            date: '2026-01-23',
            category: 'Перевод из кармана',
            emoji: '↗️',
            pocketId: 'pocket-1',
            operationType: 'pocket_transfer',
          },
          {
            id: 'shared-1',
            description: 'Dinner',
            amount: 200,
            date: '2026-01-23',
            category: 'Продукты',
            emoji: '🧺',
            sharedBudgetId: 'shared-budget-1',
          },
        ]
      })

      const selectOperationFilter = (name: string) =>
        fireEvent.click(
          within(screen.getByLabelText('Фильтр операций')).getByRole('button', {
            name,
          })
        )

      it('counts only the expenses among the rows the filter shows', () => {
        render(<ExpenseLog />)
        const total = screen.getByTestId('expense-log-total')
        expect(total).toHaveTextContent(/^1 700 ₽$/)

        selectOperationFilter('Проекты')
        expect(screen.getByTestId('expense-count')).toHaveTextContent('2')
        expect(total).toHaveTextContent(/^500 ₽$/)

        selectOperationFilter('Расходы')
        expect(total).toHaveTextContent(/^1 700 ₽$/)
      })

      it('shows zero for movements only', () => {
        render(<ExpenseLog />)

        selectOperationFilter('Движение')

        expect(screen.getByTestId('expense-count')).toHaveTextContent('2')
        expect(screen.getByTestId('expense-log-total')).toHaveTextContent(
          /^0 ₽$/
        )
      })

      it('applies the budget and operation filters together', () => {
        render(<ExpenseLog />)

        fireEvent.click(
          within(screen.getByLabelText('Фильтр бюджета')).getByRole('button', {
            name: 'Общие',
          })
        )
        selectOperationFilter('Проекты')

        expect(screen.getByTestId('expense-log-total')).toHaveTextContent(
          /^0 ₽$/
        )
      })
    })
  })

  describe('empty state', () => {
    it('shows empty message when no expenses for the day', () => {
      mockExpenses = []
      render(<ExpenseLog />)

      expect(screen.getByText('Нет операций за этот день')).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Сбросить фильтр' })
      ).not.toBeInTheDocument()
    })

    it('does not render ExpenseList when no expenses', () => {
      mockExpenses = []
      const { container } = render(<ExpenseLog />)

      expect(screen.queryByTestId('expense-list')).not.toBeInTheDocument()
      expect(container.innerHTML).toContain('Нет операций за этот день')
    })

    it('shows project expenses when only project expenses exist', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Project expense',
          amount: 5000,
          date: '2026-01-23',
          category: 'Проект',
          emoji: '💼',
          projectId: 'project-123',
        },
      ]

      render(<ExpenseLog />)

      expect(screen.getByTestId('expense-count')).toHaveTextContent('1')
    })
  })

  describe('delete functionality', () => {
    it('passes deleteExpense function to ExpenseList', () => {
      render(<ExpenseLog />)

      const deleteButton = screen.getByText('Delete Test')
      deleteButton.click()

      expect(mockDeleteExpense).toHaveBeenCalledWith('test-id')
    })

    it('provides correct onDelete callback', () => {
      render(<ExpenseLog />)

      const deleteButton = screen.getByText('Delete Test')
      deleteButton.click()

      expect(mockDeleteExpense).toHaveBeenCalledTimes(1)
    })
  })

  describe('integration with stores', () => {
    it('reads expenses from expense store', () => {
      render(<ExpenseLog />)

      expect(screen.getByTestId('expense-list')).toBeInTheDocument()
      expect(screen.getByTestId('expense-count')).toHaveTextContent('4')
    })

    it('reads selected date from session store', () => {
      render(<ExpenseLog />)

      expect(screen.getByText(/23 января 2026/)).toBeInTheDocument()
    })

    it('reads deleteExpense action from expense store', () => {
      render(<ExpenseLog />)

      const deleteButton = screen.getByText('Delete Test')
      deleteButton.click()

      expect(mockDeleteExpense).toHaveBeenCalled()
    })
  })

  describe('ExpenseList integration', () => {
    it('passes filtered expenses to ExpenseList', () => {
      render(<ExpenseLog />)

      const expenseCount = screen.getByTestId('expense-count')
      expect(expenseCount).toHaveTextContent('4')
    })

    it('passes onDelete handler to ExpenseList', () => {
      render(<ExpenseLog />)

      const deleteButton = screen.getByText('Delete Test')
      expect(deleteButton).toBeInTheDocument()
    })
  })

  describe('pocket names', () => {
    const pocketOperations: Expense[] = [
      {
        id: 'pocket-purchase',
        description: 'Latte',
        amount: 300,
        date: '2026-01-23',
        category: 'Кафе',
        emoji: '☕',
        pocketId: 'pocket-active',
      },
      {
        id: 'pocket-transfer',
        description: 'Groceries from pocket',
        amount: 400,
        date: '2026-01-23',
        category: 'Перевод из кармана',
        emoji: '↗️',
        pocketId: 'pocket-archived',
        operationType: 'pocket_transfer',
      },
    ]

    function lastPocketNames(): unknown {
      const { ExpenseList } = jest.requireMock('@/entities/expense') as {
        ExpenseList: jest.Mock
      }
      const lastCall = ExpenseList.mock.calls.at(-1) as [
        { pocketNames?: ReadonlyMap<string, string> },
      ]
      const pocketNames = lastCall[0].pocketNames
      return pocketNames ? Object.fromEntries(pocketNames) : undefined
    }

    it('passes the names of active and archived pockets to the list', () => {
      mockExpenses = pocketOperations
      mockPockets = [
        {
          id: 'pocket-active',
          name: 'Кафе',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'pocket-archived',
          name: 'Отпуск',
          archivedAt: '2026-01-20T00:00:00.000Z',
          createdAt: '2026-01-02T00:00:00.000Z',
        },
      ]

      render(<ExpenseLog />)

      expect(lastPocketNames()).toEqual({
        'pocket-active': 'Кафе',
        'pocket-archived': 'Отпуск',
      })
    })

    it('tells the list whether pocket names are still loading', () => {
      mockExpenses = pocketOperations
      const { ExpenseList } = jest.requireMock('@/entities/expense') as {
        ExpenseList: jest.Mock
      }
      const lastLoading = () =>
        (
          ExpenseList.mock.calls.at(-1) as [{ arePocketNamesLoading?: boolean }]
        )[0].arePocketNamesLoading

      mockPockets = undefined
      const { rerender } = render(<ExpenseLog />)
      expect(lastLoading()).toBe(true)

      mockPockets = []
      rerender(<ExpenseLog />)
      expect(lastLoading()).toBe(false)
    })

    it('marks only archived pockets as read-only in the list', () => {
      mockExpenses = pocketOperations
      mockPockets = [
        {
          id: 'pocket-active',
          name: 'Кафе',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'pocket-archived',
          name: 'Отпуск',
          archivedAt: '2026-01-20T00:00:00.000Z',
          createdAt: '2026-01-02T00:00:00.000Z',
        },
      ]

      render(<ExpenseLog />)

      const { ExpenseList } = jest.requireMock('@/entities/expense') as {
        ExpenseList: jest.Mock
      }
      const lastCall = ExpenseList.mock.calls.at(-1) as [
        { archivedPocketIds?: ReadonlySet<string> },
      ]
      expect([...(lastCall[0].archivedPocketIds ?? [])]).toEqual([
        'pocket-archived',
      ])
    })

    it('renders operations without names while pockets are not loaded', () => {
      mockExpenses = pocketOperations
      mockPockets = undefined

      render(<ExpenseLog />)

      expect(screen.getByTestId('expense-count')).toHaveTextContent('2')
      expect(lastPocketNames() ?? {}).toEqual({})
    })
  })

  describe('scrollable container', () => {
    it('scrolls the list on its own only from the tablet breakpoint', () => {
      render(<ExpenseLog />)

      // Phones scroll the page as a whole, so the list has no own height cap.
      const scrollContainer = screen.getByTestId('expense-log-list')
      expect(scrollContainer).toHaveClass(
        'wide:max-h-[500px]',
        'wide:overflow-y-auto'
      )
      expect(scrollContainer).not.toHaveClass('max-h-[400px]')
      expect(scrollContainer).not.toHaveClass('overflow-y-auto')
    })
  })

  describe('edge cases', () => {
    it('handles expenses with decimal amounts', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Test',
          amount: 123.45,
          date: '2026-01-23',
          category: 'Тест',
          emoji: '🧪',
        },
      ]

      render(<ExpenseLog />)

      // JavaScript locale formatting should handle decimals
      expect(screen.getByText(/123\.45 ₽|123,45 ₽/)).toBeInTheDocument()
    })

    it('handles first day of month', () => {
      mockSelectedDate = new Date(2026, 0, 1)

      render(<ExpenseLog />)

      expect(screen.getByText(/1 января 2026/)).toBeInTheDocument()
    })

    it('handles last day of month', () => {
      mockSelectedDate = new Date(2026, 0, 31)

      render(<ExpenseLog />)

      expect(screen.getByText(/31 января 2026/)).toBeInTheDocument()
    })

    it('handles leap year February date', () => {
      mockSelectedDate = new Date(2024, 1, 29) // Feb 29, 2024 (leap year)

      render(<ExpenseLog />)

      expect(screen.getByText(/29 февраля 2024/)).toBeInTheDocument()
    })

    it('handles very large expense amounts', () => {
      mockExpenses = [
        {
          id: '1',
          description: 'Huge expense',
          amount: 9999999,
          date: '2026-01-23',
          category: 'Большая',
          emoji: '💰',
        },
      ]

      render(<ExpenseLog />)

      expect(screen.getByText(/9 999 999 ₽/)).toBeInTheDocument()
    })
  })

  describe('header styling', () => {
    it('applies correct text styling to header', () => {
      render(<ExpenseLog />)

      const header = screen.getByText(/Операции за/)
      expect(header).toHaveClass('text-base', 'font-medium', 'text-zinc-100')
    })

    it('applies correct styling to total amount', () => {
      render(<ExpenseLog />)

      const total = screen.getByTestId('expense-log-total')
      expect(total).toHaveTextContent(/^5\s800 ₽$/)
      expect(total).toHaveClass(
        'text-base',
        'font-semibold',
        'text-emerald-400'
      )
    })
  })

  describe('Russian locale', () => {
    it('displays all Russian month names correctly', () => {
      const months = [
        { month: 0, name: 'января' },
        { month: 1, name: 'февраля' },
        { month: 2, name: 'марта' },
        { month: 3, name: 'апреля' },
        { month: 4, name: 'мая' },
        { month: 5, name: 'июня' },
        { month: 6, name: 'июля' },
        { month: 7, name: 'августа' },
        { month: 8, name: 'сентября' },
        { month: 9, name: 'октября' },
        { month: 10, name: 'ноября' },
        { month: 11, name: 'декабря' },
      ]

      months.forEach(({ month, name }) => {
        mockSelectedDate = new Date(2026, month, 15)

        const { unmount } = render(<ExpenseLog />)

        expect(
          screen.getByText(new RegExp(`15 ${name} 2026`))
        ).toBeInTheDocument()

        unmount()
      })
    })

    it('uses Russian text for operations header', () => {
      render(<ExpenseLog />)

      expect(screen.getByText(/Операции за/)).toBeInTheDocument()
    })

    it('uses Russian text for empty state message', () => {
      mockExpenses = []
      render(<ExpenseLog />)

      expect(screen.getByText('Нет операций за этот день')).toBeInTheDocument()
    })
  })

  describe('full expense editor', () => {
    it('opens the editor for the activated record and closes it', () => {
      render(<ExpenseLog />)

      fireEvent.click(screen.getByText('Edit Test'))
      expect(screen.getByTestId('editing-expense')).toHaveTextContent('1')

      fireEvent.click(screen.getByRole('button', { name: 'Закрыть редактор' }))
      expect(screen.queryByTestId('editing-expense')).not.toBeInTheDocument()
    })

    it('asks the list to mention undo in the delete confirmation', () => {
      render(<ExpenseLog />)
      const { ExpenseList } = jest.requireMock('@/entities/expense')
      expect(ExpenseList).toHaveBeenLastCalledWith(
        expect.objectContaining({ canUndoDelete: true }),
        undefined
      )
    })
  })
})
