import { act, fireEvent, render, screen } from '@testing-library/react'
import { cloneElement, isValidElement, type ReactNode } from 'react'

import { DailySpendingChart } from '../ui/daily-spending-chart'

import type { Expense } from '@/shared/types'

// Real recharts (keyboard layer included); only the container gets a size,
// because jsdom has no layout.
const mockSetSelectedDate = jest.fn()
const mockSelectedDate = new Date(2026, 0, 22)
let mockExpenses: Expense[] = []

jest.mock('@/entities/session', () => ({
  useSessionStore: () => ({
    selectedDate: mockSelectedDate,
    setSelectedDate: mockSetSelectedDate,
  }),
}))

jest.mock('@/entities/expense', () => ({
  useExpenseStore: (
    selector: (state: {
      expenses: Expense[]
      isLoading: boolean
      isError: boolean
    }) => unknown
  ) => selector({ expenses: mockExpenses, isLoading: false, isError: false }),
}))

jest.mock('recharts', () => {
  const actual = jest.requireActual('recharts')
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactNode }) =>
      isValidElement(children)
        ? cloneElement(
            children as React.ReactElement<{ width: number; height: number }>,
            {
              width: 620,
              height: 260,
            }
          )
        : null,
  }
})

function getChart() {
  return screen.getByRole('application', { name: 'График расходов по дням' })
}

describe('DailySpendingChart keyboard access', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockExpenses = [
      {
        id: '1',
        description: 'Хлеб',
        amount: 1000,
        date: '2026-01-02',
        category: 'Продукты',
        emoji: '🛒',
      },
    ]
  })

  it('is one Tab stop with a name', () => {
    render(<DailySpendingChart />)

    const chart = getChart()
    expect(chart).toHaveAttribute('tabindex', '0')
  })

  it('moves across the days with arrow keys and shows the tooltip', () => {
    render(<DailySpendingChart />)
    const chart = getChart()

    act(() => {
      chart.focus()
    })
    expect(screen.getByText(/день 1$/)).toBeInTheDocument()

    fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(screen.getByText(/день 2$/)).toBeInTheDocument()
  })

  it('selects the day under the keyboard cursor with Enter', () => {
    render(<DailySpendingChart />)
    const chart = getChart()

    act(() => {
      chart.focus()
    })
    fireEvent.keyDown(chart, { key: 'ArrowRight' })
    fireEvent.keyDown(chart, { key: 'ArrowRight' })
    fireEvent.keyDown(chart, { key: 'Enter' })

    expect(mockSetSelectedDate).toHaveBeenCalledTimes(1)
    const selected = mockSetSelectedDate.mock.calls[0][0] as Date
    expect(selected.getFullYear()).toBe(2026)
    expect(selected.getMonth()).toBe(0)
    expect(selected.getDate()).toBe(3)
  })

  it('does nothing on Enter before a day is active', () => {
    render(<DailySpendingChart />)

    fireEvent.keyDown(getChart(), { key: 'Enter' })

    expect(mockSetSelectedDate).not.toHaveBeenCalled()
  })
})
