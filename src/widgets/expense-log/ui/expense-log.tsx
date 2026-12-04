'use client'

import { Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'

import {
  useDeleteExpenseWithUndo,
  useExpenseStore,
  ExpenseList,
} from '@/entities/expense'
import { usePockets } from '@/entities/pocket'
import { useSessionStore } from '@/entities/session'
import { ExpenseForm } from '@/features/add-expense'
import { ExpenseEditDialog } from '@/features/edit-expense'
import { getDailyOperations, formatMoney } from '@/shared/lib'
import { Button, EmptyState, LoadError } from '@/shared/ui'

import { ExpenseLogSkeleton } from './expense-log-skeleton'

import type { Expense } from '@/shared/types'

function formatDateRussian(date: Date): string {
  const day = date.getDate()
  const months = [
    'января',
    'февраля',
    'марта',
    'апреля',
    'мая',
    'июня',
    'июля',
    'августа',
    'сентября',
    'октября',
    'ноября',
    'декабря',
  ]
  const month = months[date.getMonth()]
  const year = date.getFullYear()
  return `${day} ${month} ${year}`
}

export function ExpenseLog() {
  const [operationFilter, setOperationFilter] = useState<
    'all' | 'expenses' | 'project' | 'pocket' | 'movement'
  >('all')
  const [scopeFilter, setScopeFilter] = useState<'all' | 'personal' | 'shared'>(
    'all'
  )
  const selectedDate = useSessionStore((state) => state.selectedDate)
  const { expenses, isLoading, isError, updateExpense } = useExpenseStore(
    (state) => ({
      expenses: state.expenses,
      isLoading: state.isLoading,
      isError: state.isError,
      updateExpense: state.updateExpense,
    })
  )
  const deleteExpense = useDeleteExpenseWithUndo()
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null)
  const editingExpense = editingExpenseId
    ? expenses.find((expense: Expense) => expense.id === editingExpenseId)
    : undefined

  // Archived pockets stay in the map: their operations keep the pocket name.
  // The journal does not wait for this query: while it loads, pocket cards show
  // a placeholder badge; if it fails, they fall back to a generic badge.
  const { data: pockets, isPending: arePocketsLoading } = usePockets()
  const pocketNames = useMemo(
    () => new Map((pockets ?? []).map((pocket) => [pocket.id, pocket.name])),
    [pockets]
  )
  const archivedPocketIds = useMemo(
    () =>
      new Set(
        (pockets ?? [])
          .filter((pocket) => pocket.archivedAt)
          .map((pocket) => pocket.id)
      ),
    [pockets]
  )

  if (isLoading) {
    return <ExpenseLogSkeleton />
  }

  // An empty day and a zero total would misstate a failed load.
  if (isError) {
    return <LoadError>Не удалось загрузить операции.</LoadError>
  }

  const dailyOperations = getDailyOperations(expenses, selectedDate)
  const filteredOperations = dailyOperations.filter((expense) => {
    if (scopeFilter === 'personal' && expense.sharedBudgetId) {
      return false
    }
    if (scopeFilter === 'shared' && !expense.sharedBudgetId) {
      return false
    }

    if (operationFilter === 'expenses') {
      return (expense.operationType ?? 'expense') === 'expense'
    }
    if (operationFilter === 'project') {
      return Boolean(expense.projectId)
    }
    if (operationFilter === 'pocket') {
      return Boolean(expense.pocketId)
    }
    if (operationFilter === 'movement') {
      return (expense.operationType ?? 'expense') !== 'expense'
    }
    return true
  })

  // The total matches what the journal shows: the expenses among the rows both
  // filters keep. Project withdrawals and returns and pocket transfers are
  // movements, so with «Движение» selected the total is zero.
  const dailyTotal = filteredOperations.reduce(
    (sum, expense) =>
      (expense.operationType ?? 'expense') === 'expense'
        ? sum + expense.amount
        : sum,
    0
  )
  const isHiddenByFilter =
    dailyOperations.length > 0 && filteredOperations.length === 0
  const resetFilters = () => {
    setScopeFilter('all')
    setOperationFilter('all')
  }

  const formattedDate = formatDateRussian(selectedDate)

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      {/* Header. On phones the right padding keeps the day total and the
          filter chips clear of the floating calculator button at any scroll. */}
      <div className="flex flex-col gap-1 calculator-clearance sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-base font-medium text-zinc-100 sm:text-lg">
          Операции за {formattedDate}
        </h2>
        <span
          data-testid="expense-log-total"
          className="whitespace-nowrap text-base font-semibold text-emerald-400 sm:text-lg"
        >
          {formatMoney(dailyTotal)}
        </span>
      </div>

      {/* Expense Form */}
      {/* On phones the form keeps clear of the floating calculator button. */}
      <div className="calculator-clearance">
        <ExpenseForm />
      </div>

      <div
        role="group"
        className="flex flex-wrap gap-2 calculator-clearance"
        aria-label="Фильтр бюджета"
      >
        {(
          [
            ['all', 'Все'],
            ['personal', 'Личные'],
            ['shared', 'Общие'],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            type="button"
            aria-pressed={scopeFilter === value}
            variant={scopeFilter === value ? 'primary' : 'ghost'}
            onClick={() => setScopeFilter(value)}
            className="px-3 py-1 text-xs wide:min-h-9"
          >
            {label}
          </Button>
        ))}
      </div>

      <div
        role="group"
        className="flex flex-wrap gap-2 calculator-clearance"
        aria-label="Фильтр операций"
      >
        {(
          [
            ['all', 'Все'],
            ['expenses', 'Расходы'],
            ['project', 'Проекты'],
            ['pocket', 'Карманы'],
            ['movement', 'Движение'],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            type="button"
            aria-pressed={operationFilter === value}
            variant={operationFilter === value ? 'primary' : 'ghost'}
            onClick={() => setOperationFilter(value)}
            className="px-3 py-1 text-xs wide:min-h-9"
          >
            {label}
          </Button>
        ))}
      </div>

      {/* Expense List: on phones the page scrolls instead of the list. It
          takes focus when the last row of the day is deleted. */}
      <div
        data-testid="expense-log-list"
        data-focus-row-list=""
        tabIndex={-1}
        className="rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 wide:max-h-[500px] wide:overflow-y-auto lg:max-h-[600px]"
      >
        {filteredOperations.length > 0 ? (
          <ExpenseList
            expenses={filteredOperations}
            onDelete={deleteExpense}
            onEdit={updateExpense}
            onOpenEditor={(expense) => setEditingExpenseId(expense.id)}
            canUndoDelete
            pocketNames={pocketNames}
            arePocketNamesLoading={arePocketsLoading}
            archivedPocketIds={archivedPocketIds}
          />
        ) : isHiddenByFilter ? (
          <EmptyState
            icon={Wallet}
            title="Нет операций по выбранному фильтру"
            description="За этот день есть операции, но фильтр их скрывает"
            action={{ label: 'Сбросить фильтр', onClick: resetFilters }}
          />
        ) : (
          <EmptyState
            icon={Wallet}
            title="Нет операций за этот день"
            description="Добавьте операцию используя форму выше"
          />
        )}
      </div>
      {editingExpense && (
        <ExpenseEditDialog
          key={editingExpense.id}
          expense={editingExpense}
          onClose={() => setEditingExpenseId(null)}
        />
      )}
    </div>
  )
}
