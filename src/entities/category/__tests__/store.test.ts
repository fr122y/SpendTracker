import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'

import {
  isCategoryNameDuplicate,
  useCategoryExpenseCount,
  useCategoryStore,
} from '../model/queries'

import type { Category } from '@/shared/types'

let categories: Category[] = []
const mockGetCategories = jest.fn(async () => categories)
const mockCountCategoryExpenses = jest.fn<Promise<number>, [string]>(
  async () => 3
)

jest.mock('@/shared/api', () => ({
  queryKeys: {
    categories: {
      all: ['categories'],
      expenseCount: (id: string) => ['categories', 'expense-count', id],
    },
    expenses: { all: ['expenses'] },
    keywordMappings: { all: ['keyword-mappings'] },
  },
  getCategories: () => mockGetCategories(),
  countCategoryExpenses: (id: string) => mockCountCategoryExpenses(id),
  addCategory: jest.fn(async (category: Omit<Category, 'id'>) => {
    const nextCategory = {
      id: `category-${categories.length + 1}`,
      ...category,
    }
    categories = [...categories, nextCategory]
    return nextCategory
  }),
  deleteCategoryWithReassign: jest.fn(async (id: string) => {
    categories = categories.filter((category) => category.id !== id)
  }),
}))

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      // The app keeps data fresh for 30 s; the count must ignore that.
      queries: { retry: false, staleTime: 30_000 },
      mutations: { retry: false },
    },
  })

  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children)
  }
}

describe('Category entity', () => {
  beforeEach(() => {
    categories = [
      { id: '1', name: 'Продукты', emoji: '🛒' },
      { id: '2', name: 'Транспорт', emoji: '🚕' },
    ]
    jest.clearAllMocks()
    mockGetCategories.mockImplementation(async () => categories)
  })

  it('reports a failed first load as an error', async () => {
    mockGetCategories.mockRejectedValue(new Error('network'))
    const { result } = renderHook(() => useCategoryStore(), {
      wrapper: createWrapper(),
    })

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })
    expect(result.current.categories).toEqual([])
  })

  it('does not report an error while categories load fine', async () => {
    const { result } = renderHook(() => useCategoryStore(), {
      wrapper: createWrapper(),
    })

    await waitFor(() => {
      expect(result.current.categories).toHaveLength(2)
    })
    expect(result.current.isError).toBe(false)
  })

  it('recounts the expenses each time the delete dialog opens', async () => {
    const { result, rerender } = renderHook(
      ({ id }: { id: string | undefined }) => useCategoryExpenseCount(id),
      {
        wrapper: createWrapper(),
        initialProps: { id: '1' as string | undefined },
      }
    )
    await waitFor(() => {
      expect(result.current.data).toBe(3)
    })

    rerender({ id: undefined })
    mockCountCategoryExpenses.mockResolvedValueOnce(5)
    rerender({ id: '1' })

    await waitFor(() => {
      expect(result.current.data).toBe(5)
    })
    expect(mockCountCategoryExpenses).toHaveBeenCalledTimes(2)
  })

  it('detects duplicate names', () => {
    expect(isCategoryNameDuplicate('Продукты', categories)).toBe(true)
    expect(isCategoryNameDuplicate('Здоровье', categories)).toBe(false)
  })

  it('reads and mutates categories through the query-backed store', async () => {
    const wrapper = createWrapper()
    const { result } = renderHook(() => useCategoryStore(), { wrapper })

    await waitFor(() => {
      expect(result.current.categories).toHaveLength(2)
    })

    act(() => {
      result.current.addCategoryIfUnique({
        id: 'unused-local-id',
        name: 'Здоровье',
        emoji: '💊',
      })
    })

    await waitFor(() => {
      expect(result.current.categories).toHaveLength(3)
      expect(result.current.categories[2].name).toBe('Здоровье')
    })

    act(() => {
      result.current.deleteCategory(
        result.current.categories[2].id,
        result.current.categories[0].id
      )
    })

    await waitFor(() => {
      expect(result.current.categories).toHaveLength(2)
    })
  })
})
