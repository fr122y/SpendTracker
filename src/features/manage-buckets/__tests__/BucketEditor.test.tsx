import { render, screen, fireEvent, waitFor } from '@testing-library/react'

import { BucketEditor } from '../ui/bucket-editor'

import type { AllocationBucket } from '@/shared/types'

const defaultBuckets: AllocationBucket[] = [
  {
    id: '1',
    label: 'Накопления',
    percentage: 20,
  },
  {
    id: '2',
    label: 'Инвестиции',
    percentage: 10,
  },
]
let mockBuckets: AllocationBucket[] = defaultBuckets

const mockUpdateBuckets = jest.fn()
const mockSetSalary = jest.fn()
let mockSalary = 0
let mockBucketsLoading = false
let mockBucketsError = false
let mockSettingsLoading = false
let mockSettingsError = false
let mockUseUnstableBucketRefs = false

jest.mock('@/entities/bucket', () => ({
  useBuckets: () => ({
    data: mockUseUnstableBucketRefs ? [...mockBuckets] : mockBuckets,
    isLoading: false,
  }),
  useUpdateBuckets: () => ({ mutate: mockUpdateBuckets, isPending: false }),
  useBucketStore: (
    selector: (state: {
      buckets: typeof mockBuckets
      isLoading: boolean
      isError: boolean
      updateBuckets: jest.Mock
    }) => unknown
  ) =>
    selector({
      buckets: mockUseUnstableBucketRefs ? [...mockBuckets] : mockBuckets,
      isLoading: mockBucketsLoading,
      isError: mockBucketsError,
      updateBuckets: mockUpdateBuckets,
    }),
}))

jest.mock('@/entities/settings', () => ({
  useSettings: () => ({
    data: {
      weeklyLimit: 10000,
      salaryDay: 10,
      advanceDay: 25,
      salary: mockSalary,
    },
    isLoading: false,
  }),
  useUpdateSettings: () => ({ mutate: mockSetSalary, isPending: false }),
  useSettingsStore: (
    selector: (state: {
      salary: number
      isLoading: boolean
      isError: boolean
      setSalary: jest.Mock
    }) => unknown
  ) =>
    selector({
      salary: mockSalary,
      isLoading: mockSettingsLoading,
      isError: mockSettingsError,
      setSalary: mockSetSalary,
    }),
}))

function getOperationsSummary(): HTMLElement {
  const summary = screen
    .getByText('Операции (остаток)')
    .parentElement?.querySelector<HTMLElement>('[aria-live="polite"]')
  if (!summary) throw new Error('Operations summary is not rendered')
  return summary
}

describe('BucketEditor', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockBuckets = defaultBuckets.map((bucket) => ({ ...bucket }))
    mockSalary = 0
    mockBucketsLoading = false
    mockBucketsError = false
    mockSettingsLoading = false
    mockSettingsError = false
    mockUseUnstableBucketRefs = false
  })

  it('shows a settings load error and keeps income read-only and unsaved', () => {
    mockSettingsError = true

    render(<BucketEditor />)

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Не удалось загрузить настройки'
    )
    const salaryInput = screen.getByLabelText('Месячный доход')
    expect(salaryInput).toHaveAttribute('readonly')
    fireEvent.change(salaryInput, { target: { value: '100000' } })
    fireEvent.blur(salaryInput)
    fireEvent.keyDown(salaryInput, { key: 'Enter' })

    expect(mockSetSalary).not.toHaveBeenCalled()
    expect(salaryInput).toHaveValue('')
  })

  it('keeps bucket percentages editable while settings failed to load', async () => {
    mockSettingsError = true

    render(<BucketEditor />)

    const savingsInput = screen.getByLabelText('Процент категории Накопления')
    fireEvent.change(savingsInput, { target: { value: '25' } })
    fireEvent.blur(savingsInput)

    await waitFor(() => {
      expect(mockUpdateBuckets).toHaveBeenCalledWith([
        { ...defaultBuckets[0], percentage: 25 },
        defaultBuckets[1],
      ])
    })
  })

  it('does not loop when store returns a new buckets array reference', () => {
    mockUseUnstableBucketRefs = true

    expect(() => render(<BucketEditor />)).not.toThrow()
  })

  it('renders skeleton while data is loading', () => {
    mockBucketsLoading = true

    render(<BucketEditor />)

    expect(screen.getByTestId('bucket-editor-skeleton')).toBeInTheDocument()
    expect(screen.queryByLabelText(/доход/i)).not.toBeInTheDocument()
  })

  it('renders list of buckets with labels and percentages', () => {
    render(<BucketEditor />)

    expect(screen.getByDisplayValue('Накопления')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Инвестиции')).toBeInTheDocument()
    expect(screen.getByLabelText('Процент категории Накопления')).toHaveValue(
      '20'
    )
    expect(screen.getByLabelText('Процент категории Инвестиции')).toHaveValue(
      '10'
    )
  })

  it('shows remaining percentage for Operations', () => {
    render(<BucketEditor />)

    // Total is 30%, so Operations should be 70%
    expect(screen.getByText(/операции/i)).toBeInTheDocument()
    expect(screen.getByText(/70%/)).toBeInTheDocument()
  })

  it('updates bucket percentage on change', async () => {
    render(<BucketEditor />)

    const savingsInput = screen.getByLabelText('Процент категории Накопления')
    fireEvent.change(savingsInput, { target: { value: '25' } })
    fireEvent.blur(savingsInput)

    await waitFor(() => {
      expect(mockUpdateBuckets).toHaveBeenCalledWith([
        {
          ...defaultBuckets[0],
          percentage: 25,
        },
        defaultBuckets[1],
      ])
    })
  })

  it('saves a percentage overage and shows the exact negative remainder', async () => {
    mockSalary = 100000
    render(<BucketEditor />)

    const savingsInput = screen.getByLabelText('Процент категории Накопления')
    fireEvent.change(savingsInput, { target: { value: '95' } })
    fireEvent.blur(savingsInput)

    await waitFor(() => {
      expect(mockUpdateBuckets).toHaveBeenCalledWith([
        {
          ...defaultBuckets[0],
          percentage: 95,
        },
        defaultBuckets[1],
      ])
    })
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Распределено больше дохода на 5\s*000 ₽/
    )
    expect(getOperationsSummary()).toHaveTextContent(/−5%[\s\S]*−5\s*000 ₽/)
    expect(screen.queryByText(/превышает 100%/i)).not.toBeInTheDocument()
  })

  it('uses an amount entry to set a full-precision percentage', async () => {
    mockSalary = 80000
    render(<BucketEditor />)

    const savingsInput = screen.getByLabelText('Сумма категории Накопления')
    fireEvent.change(savingsInput, { target: { value: '15000' } })
    fireEvent.blur(savingsInput)

    await waitFor(() => {
      expect(mockUpdateBuckets).toHaveBeenCalledWith([
        {
          ...defaultBuckets[0],
          percentage: 18.75,
        },
        defaultBuckets[1],
      ])
    })
    expect(screen.getByLabelText('Процент категории Накопления')).toHaveValue(
      '18,75'
    )
    expect(screen.getByLabelText('Сумма категории Накопления')).toHaveValue(
      '15000'
    )
  })

  it('saves a direct amount over income and shows the exact overage', async () => {
    mockSalary = 10000
    mockBuckets[1] = { ...mockBuckets[1], percentage: 0 }
    render(<BucketEditor />)

    const savingsInput = screen.getByLabelText('Сумма категории Накопления')
    fireEvent.change(savingsInput, { target: { value: '15000' } })
    fireEvent.blur(savingsInput)

    await waitFor(() => {
      expect(mockUpdateBuckets).toHaveBeenCalledWith([
        {
          ...defaultBuckets[0],
          percentage: 150,
        },
        { ...defaultBuckets[1], percentage: 0 },
      ])
    })
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Распределено больше дохода на 5\s*000 ₽/
    )
    expect(getOperationsSummary()).toHaveTextContent(/−50%[\s\S]*−5\s*000 ₽/)
  })

  it('keeps kopeck-level amount conversion after percentage display rounding', async () => {
    mockSalary = 1_000_000
    render(<BucketEditor />)

    const savingsInput = screen.getByLabelText('Сумма категории Накопления')
    fireEvent.change(savingsInput, { target: { value: '333333,33' } })
    fireEvent.blur(savingsInput)

    await waitFor(() => expect(mockUpdateBuckets).toHaveBeenCalledTimes(1))
    const [savedBuckets] = mockUpdateBuckets.mock.calls[0] as [
      AllocationBucket[],
    ]
    expect(savedBuckets[0].percentage).toBeCloseTo(33.333333, 12)
    expect(screen.getByLabelText('Процент категории Накопления')).toHaveValue(
      '33,33'
    )
    expect(screen.getByLabelText('Сумма категории Накопления')).toHaveValue(
      '333333,33'
    )
  })

  it('does not change a precise percentage on an untouched rounded display blur', () => {
    mockSalary = 73000
    mockBuckets[0] = {
      ...mockBuckets[0],
      percentage: 13.6986301369863,
    }

    render(<BucketEditor />)

    const percentageInput = screen.getByLabelText(
      'Процент категории Накопления'
    )
    expect(percentageInput).toHaveValue('13,7')
    fireEvent.focus(percentageInput)
    fireEvent.blur(percentageInput)

    expect(mockUpdateBuckets).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Сумма категории Накопления')).toHaveValue(
      '10000'
    )
  })

  it('allows adding new bucket', async () => {
    render(<BucketEditor />)

    const addButton = screen.getByRole('button', { name: /добавить/i })
    expect(addButton).toBeInTheDocument()

    fireEvent.click(addButton)

    const labelInputs = screen.getAllByLabelText('Название категории')
    const newLabelInput = labelInputs[labelInputs.length - 1]
    expect(newLabelInput).toHaveValue('')
    expect(mockUpdateBuckets).not.toHaveBeenCalled()

    fireEvent.change(newLabelInput, { target: { value: 'Отпуск' } })
    fireEvent.blur(newLabelInput)

    await waitFor(() => {
      expect(mockUpdateBuckets).toHaveBeenCalledWith([
        defaultBuckets[0],
        defaultBuckets[1],
        expect.objectContaining({
          label: 'Отпуск',
          percentage: 0,
        }),
      ])
    })
  })

  it('does not save an added category until it has a name', () => {
    render(<BucketEditor />)

    const addButton = screen.getByRole('button', { name: /добавить/i })
    fireEvent.click(addButton)
    fireEvent.click(addButton)
    fireEvent.click(addButton)

    const labelInputs = screen.getAllByLabelText('Название категории')
    expect(labelInputs).toHaveLength(defaultBuckets.length + 1)

    const newLabelInput = labelInputs[labelInputs.length - 1]
    fireEvent.change(newLabelInput, { target: { value: '   ' } })
    fireEvent.blur(newLabelInput)

    // The saved categories did not change either, so nothing is sent.
    expect(mockUpdateBuckets).not.toHaveBeenCalled()
    expect(screen.getAllByLabelText('Название категории')).toHaveLength(
      defaultBuckets.length + 1
    )
  })

  it('removes an unnamed added category without saving', () => {
    render(<BucketEditor />)

    fireEvent.click(screen.getByRole('button', { name: /добавить/i }))
    const deleteButtons = screen.getAllByRole('button', { name: /удалить/i })
    fireEvent.click(deleteButtons[deleteButtons.length - 1])
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }))

    expect(screen.getAllByLabelText('Название категории')).toHaveLength(
      defaultBuckets.length
    )
    expect(mockUpdateBuckets).not.toHaveBeenCalled()
  })

  it('opens confirmation dialog when delete bucket button is clicked', () => {
    render(<BucketEditor />)

    const deleteButtons = screen.getAllByRole('button', { name: /удалить/i })
    fireEvent.click(deleteButtons[0])

    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(screen.getByText('Удалить категорию бюджета?')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Категория «Накопления» будет удалена из распределения бюджета.'
      )
    ).toBeInTheDocument()
    expect(mockUpdateBuckets).not.toHaveBeenCalled()
  })

  it('does not delete a bucket when deletion is canceled', () => {
    render(<BucketEditor />)

    const deleteButtons = screen.getAllByRole('button', { name: /удалить/i })
    fireEvent.click(deleteButtons[0])
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }))

    expect(mockUpdateBuckets).not.toHaveBeenCalled()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('allows deleting a bucket when deletion is confirmed', async () => {
    render(<BucketEditor />)

    const deleteButtons = screen.getAllByRole('button', { name: /удалить/i })
    fireEvent.click(deleteButtons[0])
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }))

    await waitFor(() => {
      expect(mockUpdateBuckets).toHaveBeenCalledWith([defaultBuckets[1]])
    })
  })

  it('allows editing bucket label', async () => {
    render(<BucketEditor />)

    const labelInput = screen.getByDisplayValue('Накопления')
    fireEvent.change(labelInput, { target: { value: 'Сбережения' } })
    fireEvent.blur(labelInput)

    await waitFor(() => {
      expect(mockUpdateBuckets).toHaveBeenCalledWith([
        { ...defaultBuckets[0], label: 'Сбережения' },
        defaultBuckets[1],
      ])
    })
  })

  it('shows total allocation percentage', () => {
    render(<BucketEditor />)

    expect(screen.getByText(/30%/)).toBeInTheDocument() // Total of buckets
  })

  it('renders salary input field', () => {
    render(<BucketEditor />)

    expect(screen.getByLabelText(/доход/i)).toBeInTheDocument()
  })

  it('updates salary on input change', async () => {
    render(<BucketEditor />)

    const salaryInput = screen.getByLabelText(/доход/i)
    fireEvent.change(salaryInput, { target: { value: '100000' } })
    fireEvent.blur(salaryInput)

    await waitFor(() => {
      expect(mockSetSalary).toHaveBeenCalledWith(100000)
    })
  })

  it('shows calculated amounts when salary is set', () => {
    mockSalary = 100000
    render(<BucketEditor />)

    // 20% of 100000 = 20000, 10% of 100000 = 10000
    expect(screen.getByLabelText('Сумма категории Накопления')).toHaveValue(
      '20000'
    )
    expect(screen.getByLabelText('Сумма категории Инвестиции')).toHaveValue(
      '10000'
    )
  })

  it('shows calculated amount for operations remainder', () => {
    mockSalary = 100000
    render(<BucketEditor />)

    // Operations = 70% of 100000 = 70000
    expect(screen.getByText(/70\s?000/)).toBeInTheDocument()
  })

  it('disables amount entry without income while keeping percentage editable', () => {
    mockSalary = 0
    render(<BucketEditor />)

    const amountInput = screen.getByLabelText('Сумма категории Накопления')
    expect(amountInput).toBeDisabled()
    expect(
      screen.getAllByText(/укажите месячный доход, чтобы распределять суммой/i)
    ).toHaveLength(defaultBuckets.length)
    expect(screen.getByLabelText('Процент категории Накопления')).toBeEnabled()
    expect(mockUpdateBuckets).not.toHaveBeenCalled()
  })

  it('calculates the amount from the canonical percentage when income is set', () => {
    mockSalary = 80000
    mockBuckets[0] = {
      ...mockBuckets[0],
      percentage: 18.75,
    }
    render(<BucketEditor />)

    expect(screen.getByLabelText('Процент категории Накопления')).toHaveValue(
      '18,75'
    )
    expect(screen.getByLabelText('Сумма категории Накопления')).toHaveValue(
      '15000'
    )
  })

  it('recalculates amount while preserving percentage when income changes', async () => {
    mockSalary = 80000
    render(<BucketEditor />)

    const salaryInput = screen.getByLabelText(/доход/i)
    fireEvent.change(salaryInput, { target: { value: '100000' } })
    fireEvent.blur(salaryInput)

    await waitFor(() => {
      expect(mockSetSalary).toHaveBeenCalledWith(100000)
    })
    expect(screen.getByLabelText('Сумма категории Накопления')).toHaveValue(
      '20000'
    )
    expect(screen.getByLabelText('Процент категории Накопления')).toHaveValue(
      '20'
    )
    expect(screen.getByLabelText('Сумма категории Инвестиции')).toHaveValue(
      '10000'
    )
  })

  it('keeps an over-budget percentage and recalculates the warning when income falls', async () => {
    mockSalary = 10000
    mockBuckets = [
      { ...defaultBuckets[0], percentage: 150 },
      { ...defaultBuckets[1], percentage: 0 },
    ]
    render(<BucketEditor />)

    const salaryInput = screen.getByLabelText(/доход/i)
    fireEvent.change(salaryInput, { target: { value: '8000' } })
    fireEvent.blur(salaryInput)

    await waitFor(() => {
      expect(mockSetSalary).toHaveBeenCalledWith(8000)
    })
    expect(screen.getByLabelText('Сумма категории Накопления')).toHaveValue(
      '12000'
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Распределено больше дохода на 4\s*000 ₽/
    )
    expect(getOperationsSummary()).toHaveTextContent(/−50%[\s\S]*−4\s*000 ₽/)
  })

  it('rejects an amount outside the safe kopeck range without throwing', () => {
    mockSalary = 100000
    render(<BucketEditor />)

    const savingsInput = screen.getByLabelText('Сумма категории Накопления')
    fireEvent.change(savingsInput, {
      target: { value: String(Number.MAX_SAFE_INTEGER) },
    })
    fireEvent.blur(savingsInput)

    expect(screen.getByText('Не больше 100 000 000 ₽')).toBeInTheDocument()
    expect(mockUpdateBuckets).not.toHaveBeenCalled()
  })

  it('shows a load error instead of the buckets and saves nothing when buckets failed to load', () => {
    mockBucketsError = true
    mockBuckets = []
    mockSalary = 100000

    render(<BucketEditor />)

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Не удалось загрузить накопления.'
    )
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Добавить категорию' })
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Распределено')).not.toBeInTheDocument()

    // Income is a separate setting and stays editable; it saves no buckets.
    const salaryInput = screen.getByLabelText('Месячный доход')
    fireEvent.change(salaryInput, { target: { value: '120000' } })
    fireEvent.blur(salaryInput)

    expect(mockSetSalary).toHaveBeenCalledWith(120000)
    expect(mockUpdateBuckets).not.toHaveBeenCalled()
  })

  it('returns a cleared percentage to the saved value on blur and saves nothing', () => {
    render(<BucketEditor />)

    const savingsInput = screen.getByLabelText('Процент категории Накопления')
    const savedValue = (savingsInput as HTMLInputElement).value
    fireEvent.change(savingsInput, { target: { value: '' } })
    fireEvent.blur(savingsInput)

    expect(savingsInput).toHaveValue(savedValue)
    expect(mockUpdateBuckets).not.toHaveBeenCalled()

    // The next real edit still saves.
    fireEvent.change(savingsInput, { target: { value: '25' } })
    fireEvent.blur(savingsInput)
    expect(mockUpdateBuckets).toHaveBeenCalledWith([
      { ...defaultBuckets[0], percentage: 25 },
      defaultBuckets[1],
    ])
  })

  it('returns a cleared bucket amount to the saved value on blur and saves nothing', () => {
    mockSalary = 100000
    render(<BucketEditor />)

    const amountInput = screen.getByLabelText('Сумма категории Накопления')
    expect(amountInput).toHaveValue('20000')
    fireEvent.change(amountInput, { target: { value: '   ' } })
    fireEvent.blur(amountInput)

    expect(amountInput).toHaveValue('20000')
    expect(mockUpdateBuckets).not.toHaveBeenCalled()
  })

  it('returns a cleared income to the saved value on blur and saves nothing', () => {
    mockSalary = 100000
    render(<BucketEditor />)

    const salaryInput = screen.getByLabelText('Месячный доход')
    expect(salaryInput).toHaveValue('100000')
    fireEvent.change(salaryInput, { target: { value: '' } })
    fireEvent.blur(salaryInput)

    expect(salaryInput).toHaveValue('100000')
    expect(mockSetSalary).not.toHaveBeenCalled()
  })

  it('restores an erased saved bucket name on blur and saves nothing', () => {
    render(<BucketEditor />)

    const labelInput = screen.getByDisplayValue('Накопления')
    fireEvent.change(labelInput, { target: { value: '   ' } })
    fireEvent.blur(labelInput)

    expect(labelInput).toHaveValue('Накопления')
    expect(mockUpdateBuckets).not.toHaveBeenCalled()
  })

  it('limits a bucket name to 100 characters and saves it trimmed', () => {
    render(<BucketEditor />)

    const labelInput = screen.getByDisplayValue('Накопления')
    expect(labelInput).toHaveAttribute('maxLength', '100')
    fireEvent.change(labelInput, { target: { value: '  Подушка  ' } })
    fireEvent.blur(labelInput)

    expect(mockUpdateBuckets).toHaveBeenCalledWith([
      { ...defaultBuckets[0], label: 'Подушка' },
      defaultBuckets[1],
    ])
  })

  it('saves nothing when a bucket name is left unchanged', () => {
    render(<BucketEditor />)

    const labelInput = screen.getByDisplayValue('Накопления')
    fireEvent.focus(labelInput)
    fireEvent.blur(labelInput)
    fireEvent.change(labelInput, { target: { value: '  Накопления ' } })
    fireEvent.blur(labelInput)

    expect(labelInput).toHaveValue('Накопления')
    expect(mockUpdateBuckets).not.toHaveBeenCalled()
  })

  it('saves nothing when the income is left unchanged', () => {
    mockSalary = 100000
    render(<BucketEditor />)

    const salaryInput = screen.getByLabelText('Месячный доход')
    fireEvent.focus(salaryInput)
    fireEvent.blur(salaryInput)
    fireEvent.change(salaryInput, { target: { value: '100000' } })
    fireEvent.keyDown(salaryInput, { key: 'Enter' })
    fireEvent.blur(salaryInput)

    expect(salaryInput).toHaveValue('100000')
    expect(mockSetSalary).not.toHaveBeenCalled()
  })

  it('clears the editor error when the saved income is typed back', () => {
    mockSalary = 100000000
    render(<BucketEditor />)

    // A percentage whose amount exceeds the supported range is rejected.
    const percentInput = screen.getByLabelText('Процент категории Накопления')
    fireEvent.change(percentInput, { target: { value: '100000000' } })
    fireEvent.blur(percentInput)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(mockUpdateBuckets).not.toHaveBeenCalled()

    const salaryInput = screen.getByLabelText('Месячный доход')
    fireEvent.change(salaryInput, { target: { value: '100000000' } })
    fireEvent.blur(salaryInput)

    expect(mockSetSalary).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
