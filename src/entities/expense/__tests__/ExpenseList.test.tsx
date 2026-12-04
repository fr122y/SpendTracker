import { render, screen } from '@testing-library/react'

import { ExpenseList } from '../ui/expense-list'

import type { Expense } from '@/shared/types'

const purchase: Expense = {
  id: 'purchase',
  description: 'Latte',
  amount: 300,
  date: '2026-01-23',
  category: 'Кафе и рестораны',
  emoji: '☕',
  pocketId: 'pocket-1',
}

const transfer: Expense = {
  id: 'transfer',
  description: 'Groceries from pocket',
  amount: 400,
  date: '2026-01-23',
  category: 'Перевод из кармана',
  emoji: '↗️',
  pocketId: 'pocket-2',
  operationType: 'pocket_transfer',
}

const personal: Expense = {
  id: 'personal',
  description: 'Bus',
  amount: 50,
  date: '2026-01-23',
  category: 'Транспорт',
  emoji: '🚌',
}

describe('ExpenseList', () => {
  it('gives each pocket operation the name of its own pocket', () => {
    render(
      <ExpenseList
        expenses={[purchase, transfer, personal]}
        pocketNames={
          new Map([
            ['pocket-1', 'Кафе'],
            ['pocket-2', 'Отпуск'],
          ])
        }
        onDelete={jest.fn()}
      />
    )

    expect(screen.getByText('Из кармана: Кафе')).toBeInTheDocument()
    expect(screen.getByText('Отпуск')).toBeInTheDocument()
    expect(screen.getByText('Личный расход')).toBeInTheDocument()
  })

  it('keeps the badge without a name for a pocket missing from the names', () => {
    render(
      <ExpenseList
        expenses={[purchase, transfer]}
        pocketNames={new Map([['pocket-2', 'Отпуск']])}
        onDelete={jest.fn()}
      />
    )

    expect(screen.getByText('Покупка из кармана')).toBeInTheDocument()
    expect(screen.getByText('Отпуск')).toBeInTheDocument()
  })

  it('keeps the badges without names when no names are passed', () => {
    render(<ExpenseList expenses={[purchase, transfer]} onDelete={jest.fn()} />)

    expect(screen.getByText('Покупка из кармана')).toBeInTheDocument()
    // Category and badge of the transfer both read «Перевод из кармана».
    expect(screen.getAllByText('Перевод из кармана')).toHaveLength(2)
  })

  it('shows placeholders instead of generic badges while names load', () => {
    render(
      <ExpenseList
        expenses={[purchase, transfer, personal]}
        arePocketNamesLoading
        onDelete={jest.fn()}
      />
    )

    expect(screen.queryByText('Покупка из кармана')).not.toBeInTheDocument()
    expect(
      screen.getByTestId('pocket-badge-placeholder-transfer')
    ).toBeInTheDocument()
    expect(screen.getByText('Личный расход')).toBeInTheDocument()
  })

  it('offers no edit or delete for operations of an archived pocket', () => {
    render(
      <ExpenseList
        expenses={[purchase, personal]}
        pocketNames={new Map([['pocket-1', 'Кафе']])}
        archivedPocketIds={new Set(['pocket-1'])}
        onDelete={jest.fn()}
        onEdit={jest.fn()}
      />
    )

    expect(
      screen.getByText('Карман в архиве — восстановите, чтобы изменить')
    ).toBeInTheDocument()
    expect(
      screen.getAllByRole('button', { name: 'Удалить операцию' })
    ).toHaveLength(1)
    const amounts = screen.getAllByRole('button', { name: 'Изменить сумму' })
    const [purchaseAmount] = amounts.filter((button) =>
      button.textContent?.includes('300')
    )
    const [personalAmount] = amounts.filter((button) =>
      button.textContent?.includes('50')
    )
    expect(purchaseAmount).toBeDisabled()
    expect(personalAmount).toBeEnabled()
  })

  it('orders a day newest first, with a record not saved yet on top', () => {
    const record = (id: string, date: string, createdAt?: string): Expense => ({
      ...personal,
      id,
      description: id,
      date,
      createdAt,
    })

    render(
      <ExpenseList
        expenses={[
          record('older day', '2026-01-22', '2026-01-22T20:00:00.000Z'),
          record('morning', '2026-01-23', '2026-01-23T08:00:00.000Z'),
          record('not saved', '2026-01-23'),
          record('evening', '2026-01-23', '2026-01-23T19:00:00.000Z'),
          record('same time b', '2026-01-23', '2026-01-23T12:00:00.000Z'),
          record('same time a', '2026-01-23', '2026-01-23T12:00:00.000Z'),
        ]}
        onDelete={jest.fn()}
      />
    )

    const descriptions = [
      'not saved',
      'evening',
      'same time a',
      'same time b',
      'morning',
      'older day',
    ].map((text) => screen.getByText(text))
    descriptions.slice(1).forEach((element, index) => {
      expect(
        descriptions[index].compareDocumentPosition(element) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    })
  })
})
