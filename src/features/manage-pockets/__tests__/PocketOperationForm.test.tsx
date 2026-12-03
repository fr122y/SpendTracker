import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

import {
  POCKET_PURCHASE_HINT,
  POCKET_TRANSFER_HINT,
} from '@/entities/pocket/model/hints'
import { resetFormDrafts } from '@/shared/lib/hooks/use-form-draft'

import { PocketOperationForm } from '../ui/pocket-operation-form'

const mockAddExpense = jest.fn().mockResolvedValue(undefined)
let mockResolveMappings: (() => void) | null = null
const ALL_CATEGORIES = [
  { id: 'vacuum', name: 'Техника', emoji: '🧹' },
  { id: 'other', name: 'Другое', emoji: '📝' },
]
let mockCategories = ALL_CATEGORIES

jest.mock('@/entities/keyword-mapping', () => {
  const { useEffect, useState } = jest.requireActual('react')
  const { createMatcher } = jest.requireActual(
    '@/entities/keyword-mapping/model/fuzzy-matcher'
  )

  return {
    createMatcher,
    useKeywordMappings: () => {
      const [data, setData] = useState([])
      const [isLoading, setIsLoading] = useState(true)

      useEffect(() => {
        mockResolveMappings = () => {
          setData([
            {
              id: 'mapping-vacuum',
              keyword: 'пылесос',
              categoryId: 'vacuum',
              categoryName: 'Техника',
              categoryEmoji: '🧹',
            },
          ])
          setIsLoading(false)
        }

        return () => {
          mockResolveMappings = null
        }
      }, [])

      return { data, isLoading }
    },
    useSaveKeywordMapping: () => ({
      mutateAsync: jest.fn().mockResolvedValue(undefined),
      isPending: false,
    }),
    useSharedKeywordMappings: () => ({ data: [], isLoading: false }),
    useSaveSharedKeywordMapping: () => ({
      mutateAsync: jest.fn().mockResolvedValue(undefined),
      isPending: false,
    }),
  }
})

jest.mock('@/entities/category', () => {
  const { useCategorize } = jest.requireActual(
    '@/entities/category/model/use-categorize'
  )

  return {
    useCategorize,
    useCategoryStore: (
      selector: (state: {
        categories: { id: string; name: string; emoji: string }[]
      }) => unknown
    ) => selector({ categories: mockCategories }),
  }
})

jest.mock('@/entities/expense', () => ({
  useAddExpense: () => ({
    mutateAsync: mockAddExpense,
    isPending: false,
    isError: false,
  }),
}))

jest.mock('@/entities/pocket', () =>
  jest.requireActual('@/entities/pocket/model/hints')
)

// Form drafts outlive a rendered form; start every test with empty ones.
beforeEach(() => {
  resetFormDrafts()
  mockCategories = ALL_CATEGORIES
})

describe('PocketOperationForm effect hints', () => {
  it('explains a purchase', () => {
    render(
      <PocketOperationForm
        pocketId="pocket-1"
        kind="purchase"
        selectedDate={new Date(2026, 0, 21)}
      />
    )

    expect(screen.getByText(POCKET_PURCHASE_HINT)).toBeInTheDocument()
    expect(screen.queryByText(POCKET_TRANSFER_HINT)).not.toBeInTheDocument()
  })

  it('explains a transfer', () => {
    render(
      <PocketOperationForm
        pocketId="pocket-1"
        kind="transfer"
        selectedDate={new Date(2026, 0, 21)}
      />
    )

    expect(screen.getByText(POCKET_TRANSFER_HINT)).toBeInTheDocument()
    expect(screen.queryByText(POCKET_PURCHASE_HINT)).not.toBeInTheDocument()
  })
})

describe('PocketOperationForm keyword loading', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockResolveMappings = null
  })

  it('retries a blurred description with its latest value after mappings load', async () => {
    render(
      <PocketOperationForm
        pocketId="pocket-1"
        kind="purchase"
        selectedDate={new Date(2026, 0, 21)}
      />
    )

    const comment = screen.getByLabelText('Комментарий')
    fireEvent.change(comment, { target: { value: 'Старый текст' } })
    fireEvent.blur(comment)
    fireEvent.change(comment, { target: { value: 'Пылесос' } })

    expect(screen.getByText('Подбираем категорию…')).toBeInTheDocument()
    expect(screen.queryByText('Категория:')).not.toBeInTheDocument()

    await waitFor(() => expect(mockResolveMappings).toBeInstanceOf(Function))
    act(() => mockResolveMappings?.())

    await waitFor(() => {
      expect(screen.getByText('Категория:')).toBeInTheDocument()
      expect(screen.getByText('🧹 Техника')).toBeInTheDocument()
    })
    expect(screen.queryByLabelText('Категория покупки')).not.toBeInTheDocument()
  })

  it('has no date field and saves the operation on the current selected date', async () => {
    const { rerender } = render(
      <PocketOperationForm
        pocketId="pocket-1"
        kind="transfer"
        selectedDate={new Date(2026, 0, 21)}
      />
    )

    expect(screen.queryByLabelText('Дата')).not.toBeInTheDocument()

    rerender(
      <PocketOperationForm
        pocketId="pocket-1"
        kind="transfer"
        selectedDate={new Date(2026, 0, 23)}
      />
    )
    fireEvent.change(screen.getByLabelText('Комментарий'), {
      target: { value: 'На продукты' },
    })
    fireEvent.change(screen.getByLabelText('Сумма'), {
      target: { value: '300' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Перевести в расходы' }))

    await waitFor(() =>
      expect(mockAddExpense).toHaveBeenCalledWith({
        id: expect.any(String),
        description: 'На продукты',
        amount: 300,
        date: '2026-01-23',
        pocketId: 'pocket-1',
        operationType: 'pocket_transfer',
      })
    )
  })

  function fillTransfer() {
    fireEvent.change(screen.getByLabelText('Комментарий'), {
      target: { value: 'На продукты' },
    })
    fireEvent.change(screen.getByLabelText('Сумма'), {
      target: { value: '300' },
    })
  }

  it('submits an expression on Enter with the evaluated amount', async () => {
    render(
      <PocketOperationForm
        pocketId="pocket-1"
        kind="transfer"
        selectedDate={new Date(2026, 0, 23)}
      />
    )
    fireEvent.change(screen.getByLabelText('Комментарий'), {
      target: { value: 'На продукты' },
    })
    const amount = screen.getByLabelText('Сумма')
    fireEvent.change(amount, { target: { value: '1 500+250' } })

    expect(
      screen.getByRole('button', { name: 'Перевести в расходы' })
    ).toBeEnabled()

    fireEvent.keyDown(amount, { key: 'Enter' })

    await waitFor(() =>
      expect(mockAddExpense).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 1750 })
      )
    )
    expect(mockAddExpense).toHaveBeenCalledTimes(1)
  })

  it('sends one request for rapid repeated submits', async () => {
    let resolveRequest!: () => void
    mockAddExpense.mockImplementationOnce(
      () => new Promise<void>((resolve) => (resolveRequest = resolve))
    )
    render(
      <PocketOperationForm
        pocketId="pocket-1"
        kind="transfer"
        selectedDate={new Date(2026, 0, 23)}
      />
    )
    fillTransfer()
    const form = screen
      .getByRole('button', { name: 'Перевести в расходы' })
      .closest('form')!

    fireEvent.submit(form)
    fireEvent.submit(form)
    fireEvent.submit(form)

    await waitFor(() => expect(mockAddExpense).toHaveBeenCalledTimes(1))
    await act(async () => resolveRequest())
    expect(mockAddExpense).toHaveBeenCalledTimes(1)
  })

  it('reuses the operation id when retrying a failed request', async () => {
    mockAddExpense.mockRejectedValueOnce(new Error('network'))
    render(
      <PocketOperationForm
        pocketId="pocket-1"
        kind="transfer"
        selectedDate={new Date(2026, 0, 23)}
      />
    )
    fillTransfer()
    const button = screen.getByRole('button', { name: 'Перевести в расходы' })

    fireEvent.click(button)
    await waitFor(() => expect(mockAddExpense).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    await waitFor(() => expect(mockAddExpense).toHaveBeenCalledTimes(2))

    const [[first], [second]] = mockAddExpense.mock.calls
    expect(second.id).toBe(first.id)
  })
})

describe('PocketOperationForm with a deleted category', () => {
  const date = new Date(2026, 0, 23)

  beforeEach(() => {
    jest.clearAllMocks()
    mockResolveMappings = null
  })

  async function renderPurchaseWithLoadedMappings() {
    const view = render(
      <PocketOperationForm
        pocketId="pocket-1"
        kind="purchase"
        selectedDate={date}
      />
    )
    await waitFor(() => expect(mockResolveMappings).toBeInstanceOf(Function))
    act(() => mockResolveMappings?.())
    return view
  }

  function deleteCategory(
    id: string,
    rerender: ReturnType<typeof render>['rerender']
  ) {
    mockCategories = ALL_CATEGORIES.filter((category) => category.id !== id)
    rerender(
      <PocketOperationForm
        pocketId="pocket-1"
        kind="purchase"
        selectedDate={date}
      />
    )
  }

  it('asks for a category again when the suggested one was deleted', async () => {
    const { rerender } = await renderPurchaseWithLoadedMappings()
    fireEvent.change(screen.getByLabelText('Комментарий'), {
      target: { value: 'Пылесос' },
    })
    fireEvent.change(screen.getByLabelText('Сумма'), {
      target: { value: '300' },
    })
    await waitFor(() =>
      expect(screen.getByText('🧹 Техника')).toBeInTheDocument()
    )

    deleteCategory('vacuum', rerender)
    fireEvent.click(screen.getByRole('button', { name: 'Добавить покупку' }))

    const select = await screen.findByLabelText('Категория покупки')
    expect(select).toHaveValue('')
    expect(screen.queryByText('Категория:')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Добавить покупку' })
    ).toBeDisabled()
    expect(mockAddExpense).not.toHaveBeenCalled()
  })

  it('shows no category and saves nothing when the chosen one was deleted', async () => {
    const { rerender } = await renderPurchaseWithLoadedMappings()
    fireEvent.change(screen.getByLabelText('Комментарий'), {
      target: { value: 'Шкаф' },
    })
    fireEvent.change(screen.getByLabelText('Сумма'), {
      target: { value: '300' },
    })
    fireEvent.change(await screen.findByLabelText('Категория покупки'), {
      target: { value: 'other' },
    })

    deleteCategory('other', rerender)
    expect(screen.getByLabelText('Категория покупки')).toHaveValue('')

    fireEvent.submit(
      screen.getByRole('button', { name: 'Добавить покупку' }).closest('form')!
    )

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Добавить покупку' })
      ).toBeDisabled()
    )
    expect(screen.getByLabelText('Категория покупки')).toHaveValue('')
    expect(mockAddExpense).not.toHaveBeenCalled()

    // A fresh choice saves the operation with the existing category.
    fireEvent.change(screen.getByLabelText('Категория покупки'), {
      target: { value: 'vacuum' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Добавить покупку' }))
    await waitFor(() =>
      expect(mockAddExpense).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'Техника', amount: 300 })
      )
    )
  })
})
