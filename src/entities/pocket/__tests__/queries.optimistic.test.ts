import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'

import {
  archivePocket as archivePocketAction,
  queryKeys,
  renamePocket as renamePocketAction,
} from '@/shared/api'
import { showMutationRollbackToast } from '@/shared/lib'

import {
  PocketNameConflictError,
  useArchivePocket,
  useCreatePocket,
  useRenamePocket,
  useRestorePocket,
  useSetPocketMonthBudget,
} from '../model/queries'

import type { Pocket, PocketMonthBudget } from '@/shared/types'

let rejectCreate = false
let conflictOnCreate = false
let rejectSetBudget = false

jest.mock('@/shared/lib', () => ({
  showMutationRollbackToast: jest.fn(),
}))

jest.mock('@/shared/api', () => ({
  ...jest.requireActual('@/shared/api/query-keys'),
  getPockets: jest.fn(),
  getPocketMonthBudgets: jest.fn(),
  initializePocketMonthBudget: jest.fn(),
  createPocket: jest.fn(async () => {
    if (rejectCreate) throw new Error('create failed')
    if (conflictOnCreate) {
      return { status: 'name_conflict', conflictingName: 'Дом' }
    }
    return {
      status: 'created',
      pocket: {
        id: 'pocket-server',
        name: 'Дом',
        createdAt: '2026-10-01T00:00:00.000Z',
      },
    }
  }),
  setPocketMonthBudget: jest.fn(async () => {
    if (rejectSetBudget) throw new Error('set budget failed')
  }),
  renamePocket: jest.fn(),
  archivePocket: jest.fn(),
  restorePocket: jest.fn(async () => ({
    status: 'name_conflict',
    conflictingName: 'отпуск',
  })),
}))

const createWrapper = (queryClient: QueryClient) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children)
  }

describe('pocket optimistic mutations', () => {
  beforeEach(() => {
    rejectCreate = false
    conflictOnCreate = false
    rejectSetBudget = false
    ;(showMutationRollbackToast as jest.Mock).mockReset()
  })

  it('rolls back a failed pocket creation', async () => {
    rejectCreate = true
    const initialPockets: Pocket[] = [
      {
        id: 'pocket-1',
        name: 'Квартира',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ]
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
    queryClient.setQueryData(['pockets'], initialPockets)

    const { result } = renderHook(() => useCreatePocket(), {
      wrapper: createWrapper(queryClient),
    })

    act(() => {
      result.current.mutate({ name: 'Дом' })
    })

    await waitFor(() => {
      expect(queryClient.getQueryData(['pockets'])).toEqual(initialPockets)
      expect(showMutationRollbackToast).toHaveBeenCalledTimes(1)
    })
  })

  it('rolls back a create name conflict without the generic toast', async () => {
    conflictOnCreate = true
    const initialPockets: Pocket[] = [
      { id: 'pocket-1', name: 'дом', createdAt: '2026-01-01T00:00:00.000Z' },
    ]
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
    queryClient.setQueryData(['pockets'], initialPockets)

    const { result } = renderHook(() => useCreatePocket(), {
      wrapper: createWrapper(queryClient),
    })

    let caught: unknown
    await act(async () => {
      try {
        await result.current.mutateAsync({ name: 'Дом' })
      } catch (error) {
        caught = error
      }
    })

    expect(caught).toBeInstanceOf(PocketNameConflictError)
    await waitFor(() =>
      expect(queryClient.getQueryData(['pockets'])).toEqual(initialPockets)
    )
    expect(showMutationRollbackToast).not.toHaveBeenCalled()
  })

  it('rolls back a failed monthly budget update without changing another month', async () => {
    rejectSetBudget = true
    const may: PocketMonthBudget = {
      pocketId: 'pocket-1',
      period: '2026-05',
      budget: 10_000,
    }
    const june: PocketMonthBudget = {
      pocketId: 'pocket-1',
      period: '2026-06',
      budget: 12_000,
    }
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
    queryClient.setQueryData(['pocket-budgets', 'pocket-1'], [may, june])
    queryClient.setQueryData(['pocket-budgets', 'pocket-1', '2026-05'], may)

    const { result } = renderHook(() => useSetPocketMonthBudget(), {
      wrapper: createWrapper(queryClient),
    })

    act(() => {
      result.current.mutate({ ...may, budget: 9_000 })
    })

    await waitFor(() => {
      expect(queryClient.getQueryData(['pocket-budgets', 'pocket-1'])).toEqual([
        may,
        june,
      ])
      expect(
        queryClient.getQueryData(['pocket-budgets', 'pocket-1', '2026-05'])
      ).toEqual(may)
      expect(showMutationRollbackToast).toHaveBeenCalledTimes(1)
    })
  })

  it('rolls back a restore that conflicts with an active pocket name', async () => {
    const initialPockets: Pocket[] = [
      {
        id: 'pocket-1',
        name: 'Отпуск',
        archivedAt: '2026-02-01T00:00:00.000Z',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      { id: 'pocket-2', name: 'отпуск', createdAt: '2026-03-01T00:00:00.000Z' },
    ]
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
    queryClient.setQueryData(['pockets'], initialPockets)

    const { result } = renderHook(() => useRestorePocket(), {
      wrapper: createWrapper(queryClient),
    })

    let caught: unknown
    await act(async () => {
      try {
        await result.current.mutateAsync({ id: 'pocket-1' })
      } catch (error) {
        caught = error
      }
    })

    expect(caught).toBeInstanceOf(PocketNameConflictError)
    expect((caught as PocketNameConflictError).conflictingName).toBe('отпуск')
    await waitFor(() =>
      expect(queryClient.getQueryData(['pockets'])).toEqual(initialPockets)
    )
    expect(showMutationRollbackToast).not.toHaveBeenCalled()
  })

  it('rolls back a rename name conflict without the generic toast', async () => {
    ;(renamePocketAction as jest.Mock).mockResolvedValueOnce({
      status: 'name_conflict',
      conflictingName: 'дом',
    })
    const initialPockets: Pocket[] = [
      {
        id: 'pocket-1',
        name: 'Квартира',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      { id: 'pocket-2', name: 'дом', createdAt: '2026-02-01T00:00:00.000Z' },
    ]
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
    queryClient.setQueryData(['pockets'], initialPockets)

    const { result } = renderHook(() => useRenamePocket(), {
      wrapper: createWrapper(queryClient),
    })

    let caught: unknown
    await act(async () => {
      try {
        await result.current.mutateAsync({ id: 'pocket-1', name: ' Дом ' })
      } catch (error) {
        caught = error
      }
    })

    expect(caught).toBeInstanceOf(PocketNameConflictError)
    await waitFor(() =>
      expect(queryClient.getQueryData(['pockets'])).toEqual(initialPockets)
    )
    expect(showMutationRollbackToast).not.toHaveBeenCalled()
  })

  it('rolls back a failed archive and shows one toast', async () => {
    ;(archivePocketAction as jest.Mock).mockRejectedValueOnce(
      new Error('archive failed')
    )
    const initialPockets: Pocket[] = [
      { id: 'pocket-1', name: 'Отпуск', createdAt: '2026-01-01T00:00:00.000Z' },
    ]
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
    queryClient.setQueryData(['pockets'], initialPockets)
    // The month budget of the archived pocket is cached under the real
    // byMonth key; invalidating byPocket must reach it through the prefix.
    const monthBudgetKey = queryKeys.pocketBudgets.byMonth(
      'pocket-1',
      '2026-05'
    )
    queryClient.setQueryData(monthBudgetKey, null)

    const { result } = renderHook(() => useArchivePocket(), {
      wrapper: createWrapper(queryClient),
    })

    act(() => {
      result.current.mutate({ id: 'pocket-1' })
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(queryClient.getQueryData(['pockets'])).toEqual(initialPockets)
    expect(showMutationRollbackToast).toHaveBeenCalledTimes(1)
    await waitFor(() =>
      expect(queryClient.getQueryState(monthBudgetKey)?.isInvalidated).toBe(
        true
      )
    )
  })
})
