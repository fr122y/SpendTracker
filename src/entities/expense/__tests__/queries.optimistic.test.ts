import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'

import { showMutationRollbackToast } from '@/shared/lib'

import {
  useAddExpense,
  useDeleteExpense,
  useUpdateExpense,
} from '../model/queries'

import type { Expense } from '@/shared/types'

let shouldRejectAdd = false
let shouldRejectDelete = false
let shouldRejectUpdate = false
let deleteResultStatus: 'deleted' | 'project_cash_negative' = 'deleted'
let addResultStatus: 'project_not_found' | null = null

jest.mock('@/shared/lib', () => ({
  showMutationRollbackToast: jest.fn(),
}))

jest.mock('@/shared/api', () => ({
  queryKeys: {
    expenses: { all: ['expenses'] },
    projects: { all: ['projects'] },
  },
  getExpenses: jest.fn(),
  addExpense: jest.fn(async (input: Record<string, unknown>) => {
    if (shouldRejectAdd) {
      throw new Error('add failed')
    }
    return addResultStatus ? { status: addResultStatus } : input
  }),
  deleteExpense: jest.fn(async () => {
    if (shouldRejectDelete) {
      throw new Error('delete failed')
    }
    return { status: deleteResultStatus }
  }),
  updateExpense: jest.fn(async () => {
    if (shouldRejectUpdate) {
      throw new Error('update failed')
    }
  }),
}))

const createWrapper = (queryClient: QueryClient) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children)
  }

const initialExpenses: Expense[] = [
  {
    id: '1',
    description: 'Обед',
    amount: 500,
    date: '2026-03-20',
    category: 'Еда',
    emoji: '🍔',
    projectId: 'p1',
  },
]

describe('expense optimistic mutations', () => {
  beforeEach(() => {
    shouldRejectAdd = false
    shouldRejectDelete = false
    shouldRejectUpdate = false
    addResultStatus = null
    ;(showMutationRollbackToast as jest.Mock).mockReset()
  })

  it('adds expense optimistically with temp id', async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })

    queryClient.setQueryData(['expenses'], initialExpenses)

    const { result } = renderHook(() => useAddExpense(), {
      wrapper: createWrapper(queryClient),
    })

    act(() => {
      result.current.mutate({
        description: 'Кофе',
        amount: 250,
        date: '2026-03-21',
        category: 'Еда',
        emoji: '☕',
      })
    })

    await waitFor(() => {
      const optimistic = queryClient.getQueryData<Expense[]>(['expenses'])
      expect(optimistic).toHaveLength(2)
      expect(optimistic?.[1].id).toMatch(/^temp-/)
      expect(optimistic?.[1]).toEqual(
        expect.objectContaining({
          description: 'Кофе',
          amount: 250,
        })
      )
    })
  })

  it('keeps shared budget fields in optimistic expense', async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })

    queryClient.setQueryData(['expenses'], initialExpenses)

    const { result } = renderHook(() => useAddExpense(), {
      wrapper: createWrapper(queryClient),
    })

    act(() => {
      result.current.mutate({
        description: 'Общий ужин',
        amount: 1600,
        date: '2026-03-21',
        category: 'Продукты',
        emoji: '🧺',
        sharedBudgetId: 'shared-1',
        sharedBudgetCategoryId: 'category-1',
        sharedBudgetName: 'Дом',
      })
    })

    await waitFor(() => {
      const optimistic = queryClient.getQueryData<Expense[]>(['expenses'])
      expect(optimistic?.[1]).toEqual(
        expect.objectContaining({
          sharedBudgetId: 'shared-1',
          sharedBudgetCategoryId: 'category-1',
          sharedBudgetName: 'Дом',
        })
      )
    })
  })

  it('rolls back a failed add and shows one toast', async () => {
    shouldRejectAdd = true

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })

    queryClient.setQueryData(['expenses'], initialExpenses)

    const { result } = renderHook(() => useAddExpense(), {
      wrapper: createWrapper(queryClient),
    })

    act(() => {
      result.current.mutate({
        description: 'Кофе',
        amount: 250,
        date: '2026-03-21',
        category: 'Еда',
        emoji: '☕',
      })
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(queryClient.getQueryData(['expenses'])).toEqual(initialExpenses)
    expect(showMutationRollbackToast).toHaveBeenCalledTimes(1)
  })

  it.each([
    {
      name: 'a journal expense with a project',
      input: { category: 'Еда', emoji: '☕' },
    },
    {
      name: 'a project withdrawal',
      input: { operationType: 'project_withdrawal' as const },
    },
  ])(
    'names a deleted project and reloads the projects for $name',
    async ({ input }) => {
      addResultStatus = 'project_not_found'
      const queryClient = new QueryClient({
        defaultOptions: {
          queries: { retry: false },
          mutations: { retry: false },
        },
      })
      queryClient.setQueryData(['expenses'], initialExpenses)
      queryClient.setQueryData(['projects'], [{ id: 'p1', name: 'Ремонт' }])

      const { result } = renderHook(() => useAddExpense(), {
        wrapper: createWrapper(queryClient),
      })

      act(() => {
        result.current.mutate({
          description: 'Кофе',
          amount: 250,
          date: '2026-03-21',
          projectId: 'p1',
          ...input,
        })
      })

      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(queryClient.getQueryData(['expenses'])).toEqual(initialExpenses)
      expect(showMutationRollbackToast).toHaveBeenCalledTimes(1)
      expect(showMutationRollbackToast).toHaveBeenCalledWith(
        'Проект удалён. Выберите другой проект.'
      )
      expect(queryClient.getQueryState(['projects'])?.isInvalidated).toBe(true)
    }
  )

  it('keeps the projects cached after an add that fails for another reason', async () => {
    shouldRejectAdd = true
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
    queryClient.setQueryData(['expenses'], initialExpenses)
    queryClient.setQueryData(['projects'], [{ id: 'p1', name: 'Ремонт' }])

    const { result } = renderHook(() => useAddExpense(), {
      wrapper: createWrapper(queryClient),
    })

    act(() => {
      result.current.mutate({
        description: 'Кофе',
        amount: 250,
        date: '2026-03-21',
        category: 'Еда',
        emoji: '☕',
        projectId: 'p1',
      })
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(showMutationRollbackToast).toHaveBeenCalledWith()
    expect(queryClient.getQueryState(['projects'])?.isInvalidated).toBe(false)
  })

  it('rolls back update on error and shows toast', async () => {
    shouldRejectUpdate = true

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })

    queryClient.setQueryData(['expenses'], initialExpenses)

    const { result } = renderHook(() => useUpdateExpense(), {
      wrapper: createWrapper(queryClient),
    })

    act(() => {
      result.current.mutate({
        id: '1',
        data: { amount: 999, emoji: '🔥' },
      })
    })

    await waitFor(() => {
      expect(queryClient.getQueryData(['expenses'])).toEqual(initialExpenses)
      expect(showMutationRollbackToast).toHaveBeenCalledTimes(1)
    })
  })

  it('rolls back delete on error and invalidates on settled', async () => {
    shouldRejectDelete = true

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries')

    queryClient.setQueryData(['expenses'], initialExpenses)

    const { result } = renderHook(() => useDeleteExpense(), {
      wrapper: createWrapper(queryClient),
    })

    act(() => {
      result.current.mutate('1')
    })

    await waitFor(() => {
      expect(queryClient.getQueryData(['expenses'])).toEqual(initialExpenses)
      expect(showMutationRollbackToast).toHaveBeenCalledTimes(1)
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['expenses'] })
    })
  })

  it('rolls back a delete that would make project cash negative with a specific message', async () => {
    shouldRejectDelete = false
    deleteResultStatus = 'project_cash_negative'

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
    queryClient.setQueryData(['expenses'], initialExpenses)

    const { result } = renderHook(() => useDeleteExpense(), {
      wrapper: createWrapper(queryClient),
    })

    act(() => {
      result.current.mutate('1')
    })

    await waitFor(() => {
      expect(queryClient.getQueryData(['expenses'])).toEqual(initialExpenses)
      expect(showMutationRollbackToast).toHaveBeenCalledWith(
        'Нельзя удалить: на руках станет меньше 0 — сначала удалите возврат'
      )
    })
    deleteResultStatus = 'deleted'
  })
})
