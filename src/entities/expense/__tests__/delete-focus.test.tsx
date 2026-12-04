import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'

import { deleteExpense, getExpenses } from '@/shared/api'

import {
  useDeleteExpense,
  useDeleteExpenseWithUndo,
  useExpenses,
} from '../model/queries'
import { ExpenseList } from '../ui/expense-list'

import type { Expense } from '@/shared/types'

jest.mock('sonner', () => ({
  toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
}))

jest.mock('@/shared/lib', () => ({
  ...jest.requireActual('@/shared/lib'),
  showMutationRollbackToast: jest.fn(),
}))

jest.mock('@/shared/api', () => ({
  queryKeys: {
    expenses: { all: ['expenses'] },
    pockets: { all: ['pockets'] },
    pocketBudgets: { all: ['pocket-budgets'] },
  },
  getExpenses: jest.fn(async () => []),
  addExpense: jest.fn(),
  deleteExpense: jest.fn(async () => ({ status: 'deleted' })),
  updateExpense: jest.fn(async () => undefined),
}))

function expense(id: string, description: string): Expense {
  return {
    id,
    description,
    amount: 100,
    date: '2026-01-31',
    category: 'Еда',
    emoji: '🍔',
  }
}

function renderList(
  expenses: Expense[],
  useDelete: () => (id: string) => void
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity },
      mutations: { retry: false },
    },
  })
  queryClient.setQueryData(['expenses'], expenses)

  function List() {
    const { data = [] } = useExpenses()
    const onDelete = useDelete()
    return <ExpenseList expenses={data} onDelete={onDelete} />
  }

  return render(
    <QueryClientProvider client={queryClient}>
      <List />
    </QueryClientProvider>
  )
}

function row(description: string) {
  const element = screen
    .getByText(description)
    .closest<HTMLElement>('[data-focus-row]')
  if (!element) throw new Error(`No row for ${description}`)
  return element
}

async function confirmDelete(
  user: ReturnType<typeof userEvent.setup>,
  description: string
) {
  await user.click(
    within(row(description)).getByRole('button', { name: 'Удалить операцию' })
  )
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', {
      name: 'Удалить',
    })
  )
}

function useDeleteNow() {
  const { mutate } = useDeleteExpense()
  return (id: string) => mutate(id)
}

describe('focus after a confirmed row delete', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(getExpenses as jest.Mock).mockImplementation(async () => [])
  })

  it('moves to the next row when the journal hides the row for undo, and undo still restores it', async () => {
    const user = userEvent.setup()
    renderList(
      [
        expense('undo-1', 'Завтрак'),
        expense('undo-2', 'Обед'),
        expense('undo-3', 'Ужин'),
      ],
      useDeleteExpenseWithUndo
    )

    await confirmDelete(user, 'Обед')

    expect(screen.queryByText('Обед')).not.toBeInTheDocument()
    await waitFor(() => expect(row('Ужин')).toHaveFocus())

    const options = (toast as unknown as jest.Mock).mock.calls.at(-1)?.[1] as {
      action: { onClick: () => void }
    }
    act(() => options.action.onClick())

    expect(screen.getByText('Обед')).toBeInTheDocument()
    expect(deleteExpense).not.toHaveBeenCalled()
  })

  it('moves to the previous row when the last row of a project or pocket list leaves after the delete starts', async () => {
    const user = userEvent.setup()
    const tickets = expense('now-1', 'Билеты')
    // The refetch after the delete returns what the server kept.
    ;(getExpenses as jest.Mock).mockImplementation(async () => [tickets])
    renderList([tickets, expense('now-2', 'Отель')], useDeleteNow)

    await confirmDelete(user, 'Отель')

    await waitFor(() =>
      expect(screen.queryByText('Отель')).not.toBeInTheDocument()
    )
    await waitFor(() => expect(row('Билеты')).toHaveFocus())
  })

  it('moves to the list when its only row leaves', async () => {
    const user = userEvent.setup()
    renderList([expense('only-1', 'Такси')], useDeleteNow)

    await confirmDelete(user, 'Такси')

    const emptyList = await screen.findByText('Нет расходов')
    await waitFor(() => expect(emptyList).toHaveFocus())
  })
})
