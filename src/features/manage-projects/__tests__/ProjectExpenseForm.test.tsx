import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

import {
  PERSISTED_DRAFTS_KEY,
  persistFormDrafts,
  resetFormDrafts,
  restorePersistedFormDrafts,
} from '@/shared/lib/hooks/use-form-draft'

import { ProjectExpenseForm } from '../ui/project-expense-form'

const mockAddExpense = jest.fn()
const mockCategorize = jest.fn()
const mockSaveMapping = jest.fn()
let mockExpenses: Array<Record<string, unknown>> = []

const mockCategories = [
  { id: '1', name: 'Продукты', emoji: '🛒' },
  { id: '2', name: 'Транспорт', emoji: '🚕' },
  { id: '6', name: 'Другое', emoji: '📝' },
]

jest.mock('@/entities/expense', () => ({
  useExpenseStore: (
    selector: (state: {
      addExpense: jest.Mock
      expenses: typeof mockExpenses
    }) => unknown
  ) => selector({ addExpense: mockAddExpense, expenses: mockExpenses }),
}))

jest.mock('@/entities/category', () => ({
  useCategorize: () => ({
    categorize: mockCategorize,
    saveMappingAndGetResult: mockSaveMapping,
    mappingsLoaded: true,
    isSavingMapping: false,
  }),
  useCategoryStore: (
    selector: (state: { categories: typeof mockCategories }) => unknown
  ) => selector({ categories: mockCategories }),
}))

jest.mock('@/entities/session', () => ({
  useSessionStore: (selector: (state: { selectedDate: Date }) => unknown) =>
    selector({ selectedDate: new Date('2025-01-15') }),
}))

// Form drafts outlive a rendered form; start every test with empty ones.
beforeEach(() => {
  resetFormDrafts()
  window.sessionStorage.clear()
})

const DRAFT_PREFIX = 'project-expense:project-1'

/** Puts a saved draft into the form, as a restore after sign-in does. */
function restoreDraft(fields: Record<string, unknown>) {
  window.sessionStorage.setItem(
    PERSISTED_DRAFTS_KEY,
    JSON.stringify(
      Object.fromEntries(
        Object.entries(fields).map(([key, value]) => [
          `${DRAFT_PREFIX}:${key}`,
          value,
        ])
      )
    )
  )
  restorePersistedFormDrafts()
}

function persistedDraft(): Record<string, unknown> {
  persistFormDrafts()
  return JSON.parse(
    window.sessionStorage.getItem(PERSISTED_DRAFTS_KEY) ?? '{}'
  ) as Record<string, unknown>
}

describe('ProjectExpenseForm', () => {
  const projectId = 'project-1'

  beforeEach(() => {
    jest.clearAllMocks()
    mockCategorize.mockReturnValue({ found: false })
    mockExpenses = [
      {
        id: 'withdrawal-1',
        description: 'взял',
        amount: 5000,
        date: '2025-01-10',
        category: 'Проектные деньги',
        emoji: '💼',
        projectId,
        operationType: 'project_withdrawal',
      },
      {
        id: 'return-1',
        description: 'вернул',
        amount: 1000,
        date: '2025-01-11',
        category: 'Проектные деньги',
        emoji: '💼',
        projectId,
        operationType: 'project_return',
      },
    ]
  })

  it('adds project expense with suggested category', async () => {
    mockCategorize.mockReturnValue({
      found: true,
      categoryId: '1',
      categoryName: 'Продукты',
      categoryEmoji: '🛒',
    })

    render(<ProjectExpenseForm projectId={projectId} />)

    fireEvent.change(screen.getByPlaceholderText(/описание/i), {
      target: { value: 'молоко' },
    })
    fireEvent.blur(screen.getByPlaceholderText(/описание/i))
    fireEvent.change(screen.getByPlaceholderText(/сумма/i), {
      target: { value: '250' },
    })
    fireEvent.click(screen.getByRole('button', { name: /добавить/i }))

    await waitFor(() => {
      expect(mockAddExpense).toHaveBeenCalledWith(
        expect.objectContaining({
          description: 'молоко',
          amount: 250,
          projectId,
          category: 'Продукты',
          emoji: '🛒',
        })
      )
      expect(mockSaveMapping).not.toHaveBeenCalled()
    })
  })

  it('shows category select and saves mapping for manual choice', async () => {
    mockCategorize.mockReturnValue({ found: false })
    mockSaveMapping.mockResolvedValueOnce(undefined)

    render(<ProjectExpenseForm projectId={projectId} />)

    fireEvent.change(screen.getByPlaceholderText(/описание/i), {
      target: { value: 'поездка' },
    })
    fireEvent.blur(screen.getByPlaceholderText(/описание/i))
    fireEvent.change(screen.getByLabelText(/категория/i), {
      target: { value: '2' },
    })
    fireEvent.change(screen.getByPlaceholderText(/сумма/i), {
      target: { value: '700' },
    })
    fireEvent.click(screen.getByRole('button', { name: /добавить/i }))

    await waitFor(() => {
      expect(mockSaveMapping).toHaveBeenCalledWith('поездка', '2')
      expect(mockAddExpense).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId,
          category: 'Транспорт',
          emoji: '🚕',
        })
      )
    })
  })

  /** Sends «поездка» with «Транспорт» chosen by hand. */
  function submitManualCategoryOperation() {
    fireEvent.change(screen.getByPlaceholderText(/описание/i), {
      target: { value: 'поездка' },
    })
    fireEvent.blur(screen.getByPlaceholderText(/описание/i))
    fireEvent.change(screen.getByLabelText(/категория/i), {
      target: { value: '2' },
    })
    fireEvent.change(screen.getByPlaceholderText(/сумма/i), {
      target: { value: '700' },
    })
    fireEvent.click(screen.getByRole('button', { name: /добавить/i }))
  }

  it('saves the rule for a manual category only after the operation is saved', async () => {
    let finishSave: (saved: boolean) => void = () => undefined
    mockAddExpense.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        finishSave = resolve
      })
    )
    mockSaveMapping.mockResolvedValueOnce(undefined)
    render(<ProjectExpenseForm projectId={projectId} />)

    submitManualCategoryOperation()

    await waitFor(() => expect(mockAddExpense).toHaveBeenCalledTimes(1))
    expect(mockSaveMapping).not.toHaveBeenCalled()

    finishSave(true)

    await waitFor(() =>
      expect(mockSaveMapping).toHaveBeenCalledWith('поездка', '2')
    )
  })

  it('saves no rule for a manual category when the operation is rejected', async () => {
    mockAddExpense.mockResolvedValueOnce(false)
    render(<ProjectExpenseForm projectId={projectId} />)

    submitManualCategoryOperation()

    await waitFor(() => expect(mockAddExpense).toHaveBeenCalledTimes(1))
    // Let the rejected save settle before checking that no rule followed.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(mockSaveMapping).not.toHaveBeenCalled()
  })

  it('disables submit button when form is empty', () => {
    render(<ProjectExpenseForm projectId={projectId} />)
    expect(screen.getByRole('button', { name: /добавить/i })).toBeDisabled()
  })

  it('adds project movement with the technical category', async () => {
    render(<ProjectExpenseForm projectId={projectId} />)

    fireEvent.change(screen.getByLabelText(/сценарий операции проекта/i), {
      target: { value: 'project_return' },
    })
    fireEvent.change(screen.getByPlaceholderText(/описание/i), {
      target: { value: 'остаток' },
    })
    fireEvent.change(screen.getByPlaceholderText(/сумма/i), {
      target: { value: '500' },
    })
    fireEvent.click(screen.getByRole('button', { name: /добавить/i }))

    await waitFor(() => {
      expect(mockAddExpense).toHaveBeenCalledWith(
        expect.objectContaining({
          description: 'остаток',
          amount: 500,
          projectId,
          operationType: 'project_return',
          category: 'Проектные деньги',
        })
      )
    })
  })

  it('rejects a return larger than the cash on hand with an inline error', () => {
    render(<ProjectExpenseForm projectId={projectId} />)

    fireEvent.change(screen.getByLabelText(/сценарий операции проекта/i), {
      target: { value: 'project_return' },
    })
    fireEvent.change(screen.getByPlaceholderText(/описание/i), {
      target: { value: 'лишнее' },
    })
    fireEvent.change(screen.getByPlaceholderText(/сумма/i), {
      target: { value: '4001' },
    })

    expect(screen.getByRole('alert')).toHaveTextContent(
      /Нельзя вернуть больше, чем на руках: 4\s000 ₽/
    )
    expect(screen.getByRole('button', { name: /добавить/i })).toBeDisabled()
    fireEvent.submit(screen.getByRole('button', { name: /добавить/i }))
    expect(mockAddExpense).not.toHaveBeenCalled()
  })

  it('allows returning exactly the cash on hand', async () => {
    render(<ProjectExpenseForm projectId={projectId} />)

    fireEvent.change(screen.getByLabelText(/сценарий операции проекта/i), {
      target: { value: 'project_return' },
    })
    fireEvent.change(screen.getByPlaceholderText(/описание/i), {
      target: { value: 'всё' },
    })
    fireEvent.change(screen.getByPlaceholderText(/сумма/i), {
      target: { value: '4000' },
    })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /добавить/i }))
    await waitFor(() =>
      expect(mockAddExpense).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 4000,
          operationType: 'project_return',
        })
      )
    )
  })
  it('keeps a rejected operation for the restore after sign-in', async () => {
    mockAddExpense.mockResolvedValueOnce(false)
    render(<ProjectExpenseForm projectId={projectId} />)

    fireEvent.change(screen.getByLabelText(/сценарий операции проекта/i), {
      target: { value: 'project_withdrawal' },
    })
    fireEvent.change(screen.getByPlaceholderText(/описание/i), {
      target: { value: 'наличные' },
    })
    fireEvent.change(screen.getByPlaceholderText(/сумма/i), {
      target: { value: '300' },
    })
    fireEvent.click(screen.getByRole('button', { name: /добавить/i }))

    await waitFor(() => expect(mockAddExpense).toHaveBeenCalledTimes(1))
    // The form clears at once for the next entry.
    expect(screen.getByPlaceholderText(/описание/i)).toHaveValue('')
    await waitFor(() =>
      expect(persistedDraft()).toMatchObject({
        [`${DRAFT_PREFIX}:description`]: 'наличные',
        [`${DRAFT_PREFIX}:amount`]: '300',
      })
    )
  })

  it('forgets a submitted operation once it is saved', async () => {
    mockAddExpense.mockResolvedValueOnce(true)
    render(<ProjectExpenseForm projectId={projectId} />)

    fireEvent.change(screen.getByLabelText(/сценарий операции проекта/i), {
      target: { value: 'project_withdrawal' },
    })
    fireEvent.change(screen.getByPlaceholderText(/описание/i), {
      target: { value: 'наличные' },
    })
    fireEvent.change(screen.getByPlaceholderText(/сумма/i), {
      target: { value: '300' },
    })
    fireEvent.click(screen.getByRole('button', { name: /добавить/i }))

    await waitFor(() => expect(mockAddExpense).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(persistedDraft()).toMatchObject({
        [`${DRAFT_PREFIX}:description`]: '',
      })
    )
  })

  it('asks for a category again when the chosen one was deleted', async () => {
    restoreDraft({
      description: 'поездка',
      amount: '700',
      showCategorySelect: true,
      selectedCategoryId: 'deleted-category',
      hasManualCategoryOverride: true,
    })
    render(<ProjectExpenseForm projectId={projectId} />)

    expect(screen.getByLabelText(/категория/i)).toHaveValue('')
    expect(screen.getByRole('button', { name: /добавить/i })).toBeDisabled()
    fireEvent.submit(screen.getByRole('button', { name: /добавить/i }))
    expect(mockAddExpense).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText(/категория/i), {
      target: { value: '2' },
    })
    fireEvent.click(screen.getByRole('button', { name: /добавить/i }))

    await waitFor(() =>
      expect(mockAddExpense).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'Транспорт', amount: 700 })
      )
    )
  })

  it('shows the category select when the suggested category was deleted', async () => {
    restoreDraft({
      description: 'молоко',
      amount: '250',
      suggestedCategoryId: 'deleted-category',
      suggestedCategoryLabel: '🥛 Молочка',
      selectedCategoryId: 'deleted-category',
      showCategorySelect: false,
    })
    render(<ProjectExpenseForm projectId={projectId} />)

    fireEvent.click(screen.getByRole('button', { name: /добавить/i }))

    await waitFor(() =>
      expect(screen.getByLabelText(/категория/i)).toHaveValue('')
    )
    expect(screen.queryByText('🥛 Молочка')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /добавить/i })).toBeDisabled()
    expect(mockAddExpense).not.toHaveBeenCalled()
    expect(mockSaveMapping).not.toHaveBeenCalled()
  })

  it('drops a manual category when the scenario changes', async () => {
    render(<ProjectExpenseForm projectId={projectId} />)

    fireEvent.change(screen.getByPlaceholderText(/описание/i), {
      target: { value: 'поездка' },
    })
    fireEvent.change(screen.getByLabelText(/категория/i), {
      target: { value: '2' },
    })
    fireEvent.change(screen.getByLabelText(/сценарий операции проекта/i), {
      target: { value: 'project_withdrawal' },
    })
    fireEvent.change(screen.getByLabelText(/сценарий операции проекта/i), {
      target: { value: 'expense' },
    })

    mockCategorize.mockReturnValue({
      found: true,
      categoryId: '1',
      categoryName: 'Продукты',
      categoryEmoji: '🛒',
    })
    fireEvent.change(screen.getByPlaceholderText(/описание/i), {
      target: { value: 'молоко' },
    })
    expect(screen.getByText('🛒 Продукты')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText(/сумма/i), {
      target: { value: '250' },
    })
    fireEvent.click(screen.getByRole('button', { name: /добавить/i }))

    await waitFor(() =>
      expect(mockAddExpense).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'Продукты', description: 'молоко' })
      )
    )
    expect(mockSaveMapping).not.toHaveBeenCalled()
  })
})
