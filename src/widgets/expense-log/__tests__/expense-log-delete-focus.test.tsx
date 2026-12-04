import { act, fireEvent, render, screen, within } from '@testing-library/react'

import { ExpenseLog } from '../ui/expense-log'

import type { Expense } from '@/shared/types'

let mockExpenses: Expense[] = []
const mockDeleteExpense = jest.fn((id: string) => {
  mockExpenses = mockExpenses.filter((expense) => expense.id !== id)
})

jest.mock('@/entities/expense', () => ({
  ExpenseList: jest.requireActual('@/entities/expense/ui/expense-list')
    .ExpenseList,
  useDeleteExpenseWithUndo: () => mockDeleteExpense,
  useExpenseStore: (
    selector: (state: {
      expenses: Expense[]
      isLoading: boolean
      isError: boolean
      updateExpense: () => void
    }) => unknown
  ) =>
    selector({
      expenses: mockExpenses,
      isLoading: false,
      isError: false,
      updateExpense: jest.fn(),
    }),
}))

jest.mock('@/entities/pocket', () => ({
  usePockets: () => ({ data: [], isPending: false }),
}))

jest.mock('@/entities/session', () => ({
  useSessionStore: (selector: (state: { selectedDate: Date }) => unknown) =>
    selector({ selectedDate: new Date(2026, 0, 23) }),
}))

jest.mock('@/features/add-expense', () => ({
  ExpenseForm: () => null,
}))

jest.mock('@/features/edit-expense', () => ({
  ExpenseEditDialog: () => null,
}))

describe('ExpenseLog delete focus', () => {
  beforeEach(() => {
    mockExpenses = [
      {
        id: 'only',
        description: 'Coffee',
        amount: 250,
        date: '2026-01-23',
        category: 'Кафе',
        emoji: '☕',
      },
    ]
  })

  it('moves focus to the journal list when the last row of the day is deleted', async () => {
    const view = render(<ExpenseLog />)
    const deleteButton = screen.getByRole('button', {
      name: 'Удалить операцию',
    })
    act(() => deleteButton.focus())
    fireEvent.click(deleteButton)
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Удалить',
      })
    )
    expect(mockDeleteExpense).toHaveBeenCalledWith('only')

    view.rerender(<ExpenseLog />)
    await act(async () => {})

    expect(screen.getByText('Нет операций за этот день')).toBeInTheDocument()
    expect(screen.getByTestId('expense-log-list')).toHaveFocus()
  })
})
