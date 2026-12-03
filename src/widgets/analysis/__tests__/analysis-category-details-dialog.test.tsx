import { fireEvent, render, screen, within } from '@testing-library/react'
import { useRef, useState } from 'react'

import { AnalysisCategoryDetailsDialog } from '../ui/analysis-category-details-dialog'

import type { CategoryStat, ExpenseScope } from '@/shared/lib'
import type { Expense } from '@/shared/types'

jest.mock('@/features/edit-expense', () => ({
  ExpenseEditDialog: function MockExpenseEditDialog({
    expense,
    onClose,
  }: {
    expense: { id: string; description: string }
    onClose: () => void
  }) {
    // The real editor keeps focus with the shared trap; the mock does too, so
    // focus return across the two stacked dialogs is the real behaviour.
    const { useRef: useMockRef } =
      jest.requireActual<typeof import('react')>('react')
    const { useFocusTrap } = jest.requireActual<
      typeof import('@/shared/lib/hooks/use-focus-trap')
    >('@/shared/lib/hooks/use-focus-trap')
    const containerRef = useMockRef<HTMLDivElement>(null)
    useFocusTrap(containerRef)
    return (
      <div
        ref={containerRef}
        role="dialog"
        aria-label="Изменить операцию"
        tabIndex={-1}
      >
        <span data-testid="editing-expense">{expense.id}</span>
        <button type="button" onClick={onClose}>
          Закрыть редактор
        </button>
      </div>
    )
  },
}))

const SELECTED_DATE = new Date(2026, 0, 15)
const CATEGORY: CategoryStat = {
  name: 'Кафе',
  value: 600,
  personalValue: 600,
  sharedValue: 0,
  projectValue: 0,
  emoji: '☕',
  percent: 100,
}

function expense(
  id: string,
  description: string,
  amount: number,
  date = '2026-01-15',
  overrides: Partial<Expense> = {}
): Expense {
  return {
    id,
    description,
    amount,
    date,
    category: 'Кафе',
    emoji: '☕',
    ...overrides,
  }
}

interface DialogHarnessProps {
  expenses: Expense[]
  scope?: ExpenseScope
}

function DialogHarness({ expenses, scope = 'all' }: DialogHarnessProps) {
  const [isOpen, setIsOpen] = useState(true)
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  return (
    <>
      <button ref={triggerRef} type="button" onClick={() => setIsOpen(true)}>
        Открыть детали
      </button>
      {isOpen && (
        <AnalysisCategoryDetailsDialog
          category={CATEGORY}
          expenses={expenses}
          selectedDate={SELECTED_DATE}
          scope={scope}
          triggerRef={triggerRef}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  )
}

describe('AnalysisCategoryDetailsDialog', () => {
  it('labels a pocket purchase and shows amounts in the Russian format', () => {
    render(
      <DialogHarness
        expenses={[
          expense('pocket', 'кофе', 350.5, '2026-01-15', {
            pocketId: 'pocket-1',
          }),
          expense('personal', 'обед', 1234),
        ]}
      />
    )

    const pocketRow = screen.getByTestId('category-expense-pocket')
    expect(pocketRow).toHaveTextContent('Покупка из кармана')
    expect(pocketRow).not.toHaveTextContent('Личный расход')
    expect(pocketRow.textContent).toContain('350,50\u00A0₽')
    const personalRow = screen.getByTestId('category-expense-personal')
    expect(personalRow).toHaveTextContent('Личный расход')
    expect(personalRow.textContent).toContain('1\u00A0234\u00A0₽')
  })

  it('shows expense rows grouped by descending date', () => {
    const expenses = [
      expense('older', 'столовка', 300, '2026-01-03'),
      expense('newer', 'столовая', 200, '2026-01-18'),
      expense('movement', 'Перевод', 500, '2026-01-21', {
        operationType: 'project_withdrawal',
        projectId: 'project-1',
      }),
    ]

    render(<DialogHarness expenses={expenses} />)

    const dateHeadings = screen.getAllByRole('heading', { level: 3 })
    expect(dateHeadings.map((heading) => heading.textContent)).toEqual([
      '18.01.2026',
      '03.01.2026',
    ])
    expect(screen.getByTestId('category-expense-newer')).toHaveTextContent(
      'столовая'
    )
    expect(
      within(screen.getByTestId('category-expense-newer')).getByRole('button', {
        name: 'Изменить операцию',
      })
    ).toBeInTheDocument()
    expect(
      screen.queryByTestId('category-expense-movement')
    ).not.toBeInTheDocument()
    expect(screen.getByTestId('analysis-category-details-dialog')).toHaveClass(
      'h-full',
      'md:max-w-3xl'
    )
    expect(
      screen.getByTestId('analysis-category-details-backdrop')
    ).toHaveClass('md:flex')
    expect(
      screen.getByTestId('analysis-category-details-backdrop').parentElement
    ).toBe(document.body)
  })

  it('keeps personal project expenses and read-only rows out of shared scope', () => {
    const expenses = [
      expense('personal', 'столовка', 100),
      expense('project', 'столовая', 200, '2026-01-16', {
        projectId: 'project-1',
      }),
      expense('shared', 'Кофе общий', 300, '2026-01-17', {
        sharedBudgetId: 'shared-1',
      }),
    ]

    render(<DialogHarness expenses={expenses} scope="personal" />)

    expect(screen.getByTestId('category-expense-personal')).toBeInTheDocument()
    expect(screen.getByTestId('category-expense-project')).toBeInTheDocument()
    expect(
      screen.queryByTestId('category-expense-shared')
    ).not.toBeInTheDocument()
    expect(
      screen.getByTestId('analysis-category-details-summary')
    ).toHaveTextContent('Найдено: 2 из 2 · 300 ₽ из 300 ₽')
  })

  it('inspects group spellings and applies selected name groups as an immediate OR filter', () => {
    const expenses = [
      expense('cafe-1', 'столовка', 300),
      expense('cafe-2', 'столовка', 200, '2026-01-16'),
      expense('cafe-3', 'столовая', 100, '2026-01-17'),
      expense('tea', 'чай', 50, '2026-01-18'),
      expense('water', 'вода', 40, '2026-01-19'),
    ]

    render(<DialogHarness expenses={expenses} />)

    expect(
      screen.getByTestId('analysis-category-details-summary')
    ).toHaveTextContent('Найдено: 5 из 5 · 690 ₽ из 690 ₽')

    const spellingDisclosure = screen.getByLabelText(
      'Варианты названия столовка'
    )
    fireEvent.click(spellingDisclosure)
    expect(
      within(spellingDisclosure.closest('details')!).getByText('столовая')
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /столовка/ }))
    fireEvent.click(screen.getByRole('button', { name: /чай/ }))

    expect(
      screen.getByTestId('analysis-category-details-summary')
    ).toHaveTextContent('Найдено: 4 из 5 · 650 ₽ из 690 ₽')
    expect(screen.getByTestId('category-expense-cafe-3')).toBeInTheDocument()
    expect(screen.getByTestId('category-expense-tea')).toBeInTheDocument()
    expect(
      screen.queryByTestId('category-expense-water')
    ).not.toBeInTheDocument()
    expect(
      screen.queryByTestId('analysis-category-details-empty-filter')
    ).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /чай/ }))
    expect(
      screen.getByTestId('analysis-category-details-summary')
    ).toHaveTextContent('Найдено: 3 из 5 · 600 ₽ из 690 ₽')

    fireEvent.click(screen.getByRole('button', { name: /столовка/ }))
    expect(
      screen.getByTestId('analysis-category-details-summary')
    ).toHaveTextContent('Найдено: 5 из 5 · 690 ₽ из 690 ₽')
  })

  it('shows eight groups first and keeps a selected hidden group visible when collapsed', () => {
    const expenses = Array.from({ length: 10 }, (_, index) =>
      expense(String(index), `Вариант ${index}`, 100)
    )

    render(<DialogHarness expenses={expenses} />)

    expect(
      screen.queryByRole('button', { name: /Вариант 9/ })
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Показать все (10)' }))
    fireEvent.click(screen.getByRole('button', { name: /Вариант 9/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Свернуть' }))

    expect(screen.getByRole('button', { name: /Вариант 9/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(
      screen.getByTestId('analysis-category-details-summary')
    ).toHaveTextContent('Найдено: 1 из 10 · 100 ₽ из 1 000 ₽')
  })

  it('shows the base empty state and all rows when the only selected group disappears', () => {
    const { rerender } = render(<DialogHarness expenses={[]} />)

    expect(
      screen.getByTestId('analysis-category-details-empty-base')
    ).toBeInTheDocument()

    rerender(<DialogHarness expenses={[expense('tea', 'чай', 100)]} />)
    fireEvent.click(screen.getByRole('button', { name: /чай/ }))
    // An edit renames the only «чай» expense, so its group leaves the base.
    rerender(<DialogHarness expenses={[expense('water', 'вода', 100)]} />)

    expect(
      screen.queryByTestId('analysis-category-details-empty-filter')
    ).not.toBeInTheDocument()
    expect(
      screen.queryByTestId('analysis-category-details-empty-base')
    ).not.toBeInTheDocument()
    expect(screen.getByTestId('category-expense-water')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /вода/ })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
    expect(
      screen.getByTestId('analysis-category-details-summary')
    ).toHaveTextContent('Найдено: 1 из 1 · 100 ₽ из 100 ₽')
  })

  it('keeps filtering by the remaining selected group when another selected group disappears', () => {
    const tea = expense('tea', 'чай', 100)
    const coffee = expense('coffee', 'кофе', 200, '2026-01-16')
    const water = expense('water', 'вода', 40, '2026-01-17')
    const { rerender } = render(
      <DialogHarness expenses={[tea, coffee, water]} />
    )

    fireEvent.click(screen.getByRole('button', { name: /чай/ }))
    fireEvent.click(screen.getByRole('button', { name: /кофе/ }))
    rerender(
      <DialogHarness
        expenses={[tea, { ...coffee, description: 'вода' }, water]}
      />
    )

    expect(
      screen.getByTestId('analysis-category-details-summary')
    ).toHaveTextContent('Найдено: 1 из 3 · 100 ₽ из 340 ₽')
    expect(screen.getByTestId('category-expense-tea')).toBeInTheDocument()
    expect(
      screen.queryByTestId('category-expense-water')
    ).not.toBeInTheDocument()

    // Toggling the remaining group off shows the whole base, not a stale filter.
    fireEvent.click(screen.getByRole('button', { name: /чай/ }))
    expect(
      screen.getByTestId('analysis-category-details-summary')
    ).toHaveTextContent('Найдено: 3 из 3 · 340 ₽ из 340 ₽')
  })

  it('traps focus, closes on Escape, restores the trigger, and resets filters on reopen', () => {
    const expenses = [
      expense('tea', 'чай', 100),
      ...Array.from({ length: 9 }, (_, index) =>
        expense(`item-${index}`, `Вариант ${index}`, 100)
      ),
    ]

    render(<DialogHarness expenses={expenses} />)

    const closeButton = screen.getByRole('button', {
      name: 'Закрыть расходы категории',
    })
    expect(closeButton).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Показать все (10)' }))
    fireEvent.click(screen.getByRole('button', { name: /чай/ }))
    within(screen.getByTestId('category-expense-tea'))
      .getByRole('button', { name: 'Изменить операцию' })
      .focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(closeButton).toHaveFocus()

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Открыть детали' })).toHaveFocus()
    expect(document.body.style.overflow).toBe('')

    fireEvent.click(screen.getByRole('button', { name: 'Открыть детали' }))
    expect(
      screen.getByTestId('analysis-category-details-summary')
    ).toHaveTextContent('Найдено: 10 из 10 · 1 000 ₽ из 1 000 ₽')
  })

  it('opens the editor from a row and keeps Escape for the editor while it is open', () => {
    const expenses = [
      expense('tea', 'чай', 100),
      expense('coffee', 'кофе', 200, '2026-01-16'),
    ]

    render(<DialogHarness expenses={expenses} />)

    fireEvent.click(
      within(screen.getByTestId('category-expense-coffee')).getByRole(
        'button',
        { name: 'Изменить операцию' }
      )
    )

    expect(screen.getByTestId('editing-expense')).toHaveTextContent('coffee')

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(
      screen.getByTestId('analysis-category-details-dialog')
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Закрыть редактор' }))
    expect(screen.queryByTestId('editing-expense')).not.toBeInTheDocument()
    expect(
      screen.getByTestId('analysis-category-details-dialog')
    ).toBeInTheDocument()
  })

  it('keeps focus in the details when the edited row leaves the category', () => {
    const expenses = [
      expense('tea', 'чай', 100),
      expense('coffee', 'кофе', 200, '2026-01-16'),
    ]
    const { rerender } = render(<DialogHarness expenses={expenses} />)
    const rowButton = within(
      screen.getByTestId('category-expense-coffee')
    ).getByRole('button', { name: 'Изменить операцию' })
    rowButton.focus()
    fireEvent.click(rowButton)

    // The save moves the operation to another category, so its row unmounts.
    rerender(
      <DialogHarness
        expenses={[
          expenses[0],
          { ...expenses[1], category: 'Транспорт', emoji: '🚌' },
        ]}
      />
    )
    expect(
      screen.queryByTestId('category-expense-coffee')
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть редактор' }))

    expect(screen.getByTestId('analysis-category-details-dialog')).toHaveFocus()
  })
})
