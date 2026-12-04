'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect } from 'react'
import { toast } from 'sonner'

import {
  addExpense as addExpenseAction,
  deleteExpense as deleteExpenseAction,
  getExpenses,
  queryKeys,
  updateExpense as updateExpenseAction,
} from '@/shared/api'
import { showMutationRollbackToast } from '@/shared/lib'
import {
  createTempId,
  isPendingIdLostError,
  replaceRecordId,
  resolveId,
  resolveIdFields,
  trackPendingId,
} from '@/shared/lib/pending-ids'

import {
  commitExpenseDelete,
  ExpenseDeleteNotOwnedError,
  flushExpenseDeletes,
  flushExpenseDeletesOnHide,
  recoverExpenseDeletes,
  scheduleExpenseDelete,
  useExpenseDeletesOwnerId,
  undoExpenseDelete,
  usePendingExpenseDeleteIds,
} from './pending-deletes'

import type { AddExpenseInput, Expense } from '@/shared/types'

/** Drops server-confirmed deletes from the cache, then refetches. */
function useConfirmDeletedExpenses() {
  const queryClient = useQueryClient()
  return useCallback(
    (ids: string[]) => {
      const deleted = new Set(ids)
      queryClient.setQueryData<Expense[]>(queryKeys.expenses.all, (old) =>
        old?.filter((expense) => !deleted.has(expense.id))
      )
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all })
    },
    [queryClient]
  )
}

export function useExpenses() {
  const pendingDeleteIds = usePendingExpenseDeleteIds()
  const confirmDeleted = useConfirmDeletedExpenses()
  const deletesOwnerId = useExpenseDeletesOwnerId()
  useEffect(() => {
    // Deletes a previous page load could not confirm are sent again once per
    // signed-in user; nothing runs until the dashboard names that user.
    if (deletesOwnerId) recoverExpenseDeletes(confirmDeleted)
  }, [confirmDeleted, deletesOwnerId])
  // Records waiting for their undo window are hidden from every reader, so the
  // journal, totals, analysis, and budgets agree before the server delete.
  const select = useCallback(
    (data: Expense[]) =>
      pendingDeleteIds.size === 0
        ? data
        : data.filter((expense) => !pendingDeleteIds.has(expense.id)),
    [pendingDeleteIds]
  )
  return useQuery({
    queryKey: queryKeys.expenses.all,
    queryFn: getExpenses,
    select,
  })
}

export const PROJECT_NOT_FOUND_MESSAGE =
  'Проект удалён. Выберите другой проект.'

/** The server refused the operation: its project is gone. */
export class ProjectNotFoundError extends Error {
  constructor() {
    super(PROJECT_NOT_FOUND_MESSAGE)
    this.name = 'ProjectNotFoundError'
  }
}

export function useAddExpense() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (data: AddExpenseInput) => {
      const result = await addExpenseAction(
        await resolveIdFields(data, [
          'pocketId',
          'projectId',
          'sharedBudgetId',
          'sharedBudgetCategoryId',
        ])
      )
      if ('status' in result) throw new ProjectNotFoundError()
      return result
    },
    onMutate: async (data) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.expenses.all })
      const previous = queryClient.getQueryData<Expense[]>(
        queryKeys.expenses.all
      )
      const isPocketTransfer = data.operationType === 'pocket_transfer'
      const optimisticExpense: Expense = {
        ...data,
        id: data.id ?? createTempId(),
        category:
          data.category ?? (isPocketTransfer ? 'Перевод из кармана' : ''),
        emoji: data.emoji ?? (isPocketTransfer ? '↗️' : ''),
      }
      queryClient.setQueryData(
        queryKeys.expenses.all,
        (old: Expense[] = []) => [...old, optimisticExpense]
      )
      // A client id is the stored id, but the record exists only after the
      // insert: operations on it wait for this create.
      const pending = trackPendingId(optimisticExpense.id)
      return { previous, id: optimisticExpense.id, pending }
    },
    onSuccess: (expense, _data, context) => {
      const storedId = expense?.id ?? context.id
      queryClient.setQueryData<Expense[]>(queryKeys.expenses.all, (old) =>
        replaceRecordId(old, context.id, storedId)
      )
      context.pending.resolve(storedId)
    },
    onError: (error, _data, context) => {
      queryClient.setQueryData(queryKeys.expenses.all, context?.previous)
      context?.pending.reject()
      if (error instanceof ProjectNotFoundError) {
        // The project was deleted elsewhere: drop it from every project
        // choice of this tab.
        void queryClient.invalidateQueries({
          queryKey: queryKeys.projects.all,
        })
        showMutationRollbackToast(error.message)
        return
      }
      if (!isPendingIdLostError(error)) showMutationRollbackToast()
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all })
    },
  })
}

export const PROJECT_CASH_NEGATIVE_DELETE_MESSAGE =
  'Нельзя удалить: на руках станет меньше 0 — сначала удалите возврат'

export class ProjectCashNegativeError extends Error {
  constructor() {
    super(PROJECT_CASH_NEGATIVE_DELETE_MESSAGE)
    this.name = 'ProjectCashNegativeError'
  }
}

/** An id, or an id with the user the delete was made for (deferred delete). */
type DeleteExpenseVariables = string | { id: string; ownerId: string | null }

function toDeleteVariables(variables: DeleteExpenseVariables) {
  return typeof variables === 'string'
    ? { id: variables, ownerId: null }
    : variables
}

export function useDeleteExpense() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (variables: DeleteExpenseVariables) => {
      const { id, ownerId } = toDeleteVariables(variables)
      const storedId = await resolveId(id)
      const result = ownerId
        ? await deleteExpenseAction(storedId, { ownerId })
        : await deleteExpenseAction(storedId)
      if (result?.status === 'project_cash_negative') {
        throw new ProjectCashNegativeError()
      }
      if (
        result?.status === 'owner_mismatch' ||
        result?.status === 'unauthorized'
      ) {
        throw new ExpenseDeleteNotOwnedError()
      }
    },
    onMutate: async (variables) => {
      const { id } = toDeleteVariables(variables)
      await queryClient.cancelQueries({ queryKey: queryKeys.expenses.all })
      const previous = queryClient.getQueryData<Expense[]>(
        queryKeys.expenses.all
      )
      queryClient.setQueryData(queryKeys.expenses.all, (old: Expense[] = []) =>
        old.filter((expense) => expense.id !== id)
      )
      return { previous }
    },
    onError: (error, _id, context) => {
      // The record was never saved: its create rolled back and told the user.
      if (isPendingIdLostError(error)) return
      queryClient.setQueryData(queryKeys.expenses.all, context?.previous)
      showMutationRollbackToast(
        error instanceof ProjectCashNegativeError ? error.message : undefined
      )
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all })
    },
  })
}

export function useUpdateExpense() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string
      data: Partial<Omit<Expense, 'id'>>
    }) =>
      updateExpenseAction(
        await resolveId(id),
        await resolveIdFields(data, ['pocketId', 'projectId'])
      ),
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.expenses.all })
      const previous = queryClient.getQueryData<Expense[]>(
        queryKeys.expenses.all
      )
      queryClient.setQueryData(queryKeys.expenses.all, (old: Expense[] = []) =>
        old.map((expense) =>
          expense.id === id ? { ...expense, ...data } : expense
        )
      )
      return { previous }
    },
    onError: (error, _payload, context) => {
      if (isPendingIdLostError(error)) return
      queryClient.setQueryData(queryKeys.expenses.all, context?.previous)
      showMutationRollbackToast()
    },
    onSettled: (_result, _error, { id }, context) => {
      // Journal, daily and monthly totals, analysis, and the weekly budget all
      // derive from this one list, so refetching it refreshes the old and the
      // new period of a moved record alike.
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all })
      const original = context?.previous?.find((expense) => expense.id === id)
      if (original?.pocketId) {
        // Pocket month budgets are read per period on the server.
        queryClient.invalidateQueries({ queryKey: queryKeys.pocketBudgets.all })
        queryClient.invalidateQueries({ queryKey: queryKeys.pockets.all })
      }
    },
  })
}

/** How long a deleted record can be restored from the toast. */
export const EXPENSE_DELETE_UNDO_MS = 5000
export const EXPENSE_DELETED_TOAST = 'Расход удалён'
export const EXPENSE_DELETE_UNDO_LABEL = 'Отменить'

function expenseDeleteToastId(id: string) {
  return `expense-delete-${id}`
}

/** Removes the undo toasts of deletes that were just committed. */
function dismissExpenseDeleteToasts(ids: readonly string[]) {
  for (const id of ids) toast.dismiss(expenseDeleteToastId(id))
}

/**
 * Delete with an undo toast. The record is hidden at once; the toast is the
 * only timer: the server delete runs when it closes by itself (after
 * {@link EXPENSE_DELETE_UNDO_MS}, held while the cursor is over it) or by its
 * close button, unless the user undoes it first. Waiting deletes are committed
 * right away, and their toasts removed, when the page is hidden or the owning
 * component unmounts, and are kept in storage until the server confirms them,
 * so none is lost to a reload or a closed tab.
 */
export function useDeleteExpenseWithUndo() {
  const deleteExpense = useDeleteExpense()
  const { mutateAsync } = deleteExpense
  const confirmDeleted = useConfirmDeletedExpenses()

  useEffect(() => {
    // A Server Action started while the page unloads does not complete, so
    // hiding the page sends the waiting deletes with a keepalive request.
    const flushOnHide = () =>
      dismissExpenseDeleteToasts(flushExpenseDeletesOnHide(confirmDeleted))
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushOnHide()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pagehide', flushOnHide)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', flushOnHide)
      dismissExpenseDeleteToasts(flushExpenseDeletes())
    }
  }, [confirmDeleted])

  return useCallback(
    (id: string) => {
      scheduleExpenseDelete(
        id,
        (ownerId) => mutateAsync({ id, ownerId }),
        EXPENSE_DELETE_UNDO_MS,
        { ownTimer: false }
      )
      const commit = () => commitExpenseDelete(id)
      toast(EXPENSE_DELETED_TOAST, {
        id: expenseDeleteToastId(id),
        duration: EXPENSE_DELETE_UNDO_MS,
        // Sonner pauses its timer under the cursor, holding the undo with it.
        onAutoClose: commit,
        // The close button and a swipe; an undo click closes the toast
        // without calling it, and a committed delete ignores it.
        onDismiss: commit,
        action: {
          label: EXPENSE_DELETE_UNDO_LABEL,
          onClick: () => {
            undoExpenseDelete(id)
          },
        },
      })
    },
    [mutateAsync]
  )
}

const EMPTY_EXPENSES: Expense[] = []

interface ExpenseState {
  expenses: Expense[]
  isLoading: boolean
  /** The list failed to load and there is no data to show. */
  isError: boolean
  /** Resolves to whether the expense was saved; never rejects. */
  addExpense: (expense: Expense) => Promise<boolean>
  deleteExpense: (id: string) => void
  updateExpense: (id: string, data: Partial<Omit<Expense, 'id'>>) => void
}

export function useExpenseStore(): ExpenseState
export function useExpenseStore<T>(selector: (state: ExpenseState) => T): T
export function useExpenseStore<T>(selector?: (state: ExpenseState) => T) {
  const { data, isLoading, isError } = useExpenses()
  const expenses = data ?? EMPTY_EXPENSES
  const addExpense = useAddExpense()
  const deleteExpense = useDeleteExpense()
  const updateExpense = useUpdateExpense()

  const state: ExpenseState = {
    expenses,
    isLoading,
    isError: isError && data === undefined,
    addExpense: (expense) =>
      addExpense
        .mutateAsync({
          id: expense.id,
          description: expense.description,
          amount: expense.amount,
          date: expense.date,
          category: expense.category,
          emoji: expense.emoji,
          projectId: expense.projectId,
          pocketId: expense.pocketId,
          sharedBudgetId: expense.sharedBudgetId,
          sharedBudgetCategoryId: expense.sharedBudgetCategoryId,
          sharedBudgetName: expense.sharedBudgetName,
          authorName: expense.authorName,
          operationType: expense.operationType,
        })
        .then(
          () => true,
          // The mutation itself rolls back and reports the failure.
          () => false
        ),
    deleteExpense: (id) => {
      deleteExpense.mutate(id)
    },
    updateExpense: (id, data) => {
      updateExpense.mutate({ id, data })
    },
  }

  if (selector) {
    return selector(state)
  }

  return state
}
