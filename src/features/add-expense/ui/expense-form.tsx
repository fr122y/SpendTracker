'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

import {
  useCategorize,
  useSharedCategorize,
  useCategoryStore,
  useSharedBudgetCategories,
} from '@/entities/category'
import { useExpenseStore } from '@/entities/expense'
import { POCKET_PURCHASE_HINT, usePockets } from '@/entities/pocket'
import { useProjectStore } from '@/entities/project'
import { useSessionStore } from '@/entities/session'
import {
  getActiveSharedBudget,
  useSharedBudgets,
} from '@/entities/shared-budget'
import {
  formatDate,
  getProjectCashOnHand,
  parseAmountInput,
  EXPENSE_DESCRIPTION_MAX_LENGTH,
  EXPENSE_DESCRIPTION_TOO_LONG_MESSAGE,
  getTextLimitMessage,
  holdSubmittedDraft,
  useFormDraft,
  useSubmitLock,
  formatMoney,
} from '@/shared/lib'
import { Button, Input, MathInput, Select } from '@/shared/ui'

import type { Expense, MoneyOperationType, SharedBudget } from '@/shared/types'

const DRAFT_KEY = 'expense-form'
const PROJECT_MONEY_CATEGORY = 'Проектные деньги'
const PROJECT_MONEY_EMOJI = '💼'
type OperationScenario =
  | 'personal_expense'
  | 'shared_expense'
  | 'project_expense'
  | 'project_withdrawal'
  | 'project_return'
  | 'pocket_purchase'

function getSharedBudgetOptions(budgets: SharedBudget[]) {
  const activeBudget = getActiveSharedBudget(budgets)
  const activeBudgets = budgets.filter((budget) => !budget.archivedAt)
  const activeBudgetId = activeBudget?.id

  return activeBudgets.sort((a, b) => {
    if (a.id === activeBudgetId) return -1
    if (b.id === activeBudgetId) return 1
    return a.name.localeCompare(b.name, 'ru')
  })
}

/** What a submission held, to put back into the form if the save is rejected. */
interface SubmittedDraft {
  description: string
  amount: string
  suggestedCategoryId: string | null
  suggestedCategoryLabel: string
  showCategorySelect: boolean
  selectedCategoryId: string
  hasManualCategoryOverride: boolean
}

function isProjectScenario(scenario: OperationScenario): boolean {
  return (
    scenario === 'project_expense' ||
    scenario === 'project_withdrawal' ||
    scenario === 'project_return'
  )
}

export function ExpenseForm() {
  const [chosenScenario, setScenario] = useFormDraft<OperationScenario>(
    DRAFT_KEY,
    'chosenScenario',
    'personal_expense'
  )
  const [selectedProjectId, setSelectedProjectId] = useFormDraft(
    DRAFT_KEY,
    'selectedProjectId',
    ''
  )
  const [selectedPocketId, setSelectedPocketId] = useFormDraft(
    DRAFT_KEY,
    'selectedPocketId',
    ''
  )
  const [selectedSharedBudgetId, setSelectedSharedBudgetId] = useFormDraft(
    DRAFT_KEY,
    'selectedSharedBudgetId',
    ''
  )
  const [description, setDescription] = useFormDraft(
    DRAFT_KEY,
    'description',
    '',
    { input: true }
  )
  const [amount, setAmount] = useFormDraft(DRAFT_KEY, 'amount', '', {
    input: true,
  })
  const [suggestedCategoryId, setSuggestedCategoryId] = useFormDraft<
    string | null
  >(DRAFT_KEY, 'suggestedCategoryId', null)
  const [suggestedCategoryLabel, setSuggestedCategoryLabel] = useFormDraft(
    DRAFT_KEY,
    'suggestedCategoryLabel',
    ''
  )
  const [showCategorySelect, setShowCategorySelect] = useFormDraft(
    DRAFT_KEY,
    'showCategorySelect',
    false
  )
  const [selectedCategoryId, setSelectedCategoryId] = useFormDraft(
    DRAFT_KEY,
    'selectedCategoryId',
    ''
  )
  const [hasManualCategoryOverride, setHasManualCategoryOverride] =
    useFormDraft(DRAFT_KEY, 'hasManualCategoryOverride', false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  // The latest committed input, read when a save comes back rejected.
  const typedInputRef = useRef({ description, amount })
  useEffect(() => {
    typedInputRef.current = { description, amount }
  })

  const addExpense = useExpenseStore((state) => state.addExpense)
  const runLocked = useSubmitLock()
  const expenses = useExpenseStore((state) => state.expenses)
  const categories = useCategoryStore((state) => state.categories)
  const categoriesLoading = useCategoryStore((state) => state.isLoading)
  const projects = useProjectStore((state) => state.projects)
  const selectedDate = useSessionStore((state) => state.selectedDate)
  const { data: loadedSharedBudgets } = useSharedBudgets()
  const sharedBudgets = useMemo(
    () => loadedSharedBudgets ?? [],
    [loadedSharedBudgets]
  )
  const { data: pockets } = usePockets()
  const { categorize, saveMappingAndGetResult, mappingsLoaded } =
    useCategorize()

  const activePockets = useMemo(
    () => (pockets ?? []).filter((pocket) => !pocket.archivedAt),
    [pockets]
  )
  const hasProjects = projects.length > 0
  const sharedBudgetOptions = useMemo(
    () => getSharedBudgetOptions(sharedBudgets),
    [sharedBudgets]
  )
  // The pocket scenario exists only while a non-archived pocket does; if the
  // last one is archived elsewhere, the form falls back to a personal expense.
  // Project scenarios likewise exist only while the user has a project, and
  // the shared scenario only while a loaded list has an active shared budget.
  const scenario: OperationScenario =
    (chosenScenario === 'pocket_purchase' && activePockets.length === 0) ||
    (isProjectScenario(chosenScenario) && !hasProjects) ||
    (chosenScenario === 'shared_expense' &&
      loadedSharedBudgets !== undefined &&
      sharedBudgetOptions.length === 0)
      ? 'personal_expense'
      : chosenScenario
  const isPocketPurchase = scenario === 'pocket_purchase'
  // A single active pocket needs no choice; several require an explicit one.
  const selectedPocket =
    activePockets.find((pocket) => pocket.id === selectedPocketId) ??
    (activePockets.length === 1 ? activePockets[0] : undefined)
  // A project deleted elsewhere leaves its id in the draft; it is no choice.
  const selectedProject = projects.find(
    (project) => project.id === selectedProjectId
  )
  const selectedSharedBudget =
    sharedBudgetOptions.find(
      (budget) => budget.id === selectedSharedBudgetId
    ) ?? sharedBudgetOptions[0]
  const isSharedExpense = scenario === 'shared_expense'
  const { data: sharedCategories = [] } = useSharedBudgetCategories(
    isSharedExpense ? selectedSharedBudget?.id : undefined
  )
  const {
    categorize: categorizeShared,
    saveMappingAndGetResult: saveSharedMappingAndGetResult,
    mappingsLoaded: sharedMappingsLoaded,
  } = useSharedCategorize(
    isSharedExpense ? selectedSharedBudget?.id : undefined
  )

  useEffect(() => {
    if (selectedSharedBudgetId) {
      const exists = sharedBudgetOptions.some(
        (budget) => budget.id === selectedSharedBudgetId
      )
      if (exists) return
    }

    setSelectedSharedBudgetId(selectedSharedBudget?.id ?? '')
  }, [
    selectedSharedBudget?.id,
    selectedSharedBudgetId,
    setSelectedSharedBudgetId,
    sharedBudgetOptions,
  ])

  const personalCategoryOptions = categories.map((category) => ({
    value: category.id,
    label: `${category.emoji} ${category.name}`,
  }))
  const sharedCategoryOptions = sharedCategories.map((category) => ({
    value: category.id,
    label: `${category.emoji} ${category.name}`,
  }))
  const projectOptions = projects.map((project) => ({
    value: project.id,
    label: project.name,
  }))
  const pocketOptions = activePockets.map((pocket) => ({
    value: pocket.id,
    label: pocket.name,
  }))
  const sharedBudgetSelectOptions = sharedBudgetOptions.map((budget) => ({
    value: budget.id,
    label: budget.name,
  }))
  const operationType: MoneyOperationType =
    scenario === 'project_withdrawal' || scenario === 'project_return'
      ? scenario
      : 'expense'
  const isMovement = operationType !== 'expense'
  const needsProject = isProjectScenario(scenario)
  // A personal category deleted elsewhere leaves its id in the draft. While
  // the categories load, the saved id is trusted.
  const hasSelectedCategory =
    !!selectedCategoryId &&
    (isSharedExpense ||
      categoriesLoading ||
      categories.some((category) => category.id === selectedCategoryId))
  const parsedAmountInput = parseAmountInput(amount)
  const parsedAmountValue = parsedAmountInput.ok ? parsedAmountInput.value : 0
  const projectCashOnHand =
    scenario === 'project_return' && selectedProject
      ? Math.max(getProjectCashOnHand(expenses, selectedProject.id), 0)
      : null
  const returnExceedsCash =
    projectCashOnHand !== null &&
    parsedAmountInput.ok &&
    parsedAmountValue > projectCashOnHand

  // Puts a rejected submission back into the form, unless the user has
  // already started the next entry.
  const restoreRejectedDraft = (draft: SubmittedDraft) => {
    // What the user typed while the save was pending wins over the draft.
    const typed = typedInputRef.current
    if (typed.description.trim() || typed.amount.trim()) return

    setDescription(draft.description)
    setAmount(draft.amount)
    setSuggestedCategoryId(draft.suggestedCategoryId)
    setSuggestedCategoryLabel(draft.suggestedCategoryLabel)
    setShowCategorySelect(draft.showCategorySelect)
    setSelectedCategoryId(draft.selectedCategoryId)
    setHasManualCategoryOverride(draft.hasManualCategoryOverride)
  }

  // The form clears at once for the next entry, but keeps what was submitted
  // until the save succeeds: a rejected save comes back into the form, and an
  // expired session brings it back after sign-in. A rule for a manually chosen
  // category is learned only from a saved expense.
  const submitExpense = (
    expense: Expense,
    draft: SubmittedDraft,
    saveRule?: () => Promise<void>
  ) => {
    const release = holdSubmittedDraft(DRAFT_KEY)
    void Promise.resolve(addExpense(expense)).then((saved) => {
      if (saved === false) {
        restoreRejectedDraft(draft)
        return
      }
      release()
      // The rule mutation shows its own rollback toast.
      void Promise.resolve()
        .then(saveRule)
        .catch(() => undefined)
    })
  }

  const resetForm = () => {
    setDescription('')
    setAmount('')
    setSuggestedCategoryId(null)
    setSuggestedCategoryLabel('')
    setShowCategorySelect(false)
    setSelectedCategoryId('')
    setHasManualCategoryOverride(false)
  }

  const resetCategorySelection = () => {
    setSuggestedCategoryId(null)
    setSuggestedCategoryLabel('')
    setShowCategorySelect(false)
    setSelectedCategoryId('')
    setHasManualCategoryOverride(false)
  }

  // The chosen category no longer exists: ask for a category again.
  const askForCategoryAgain = () => {
    resetCategorySelection()
    setShowCategorySelect(true)
  }

  // Recomputed on every description change, not only on blur, so the
  // suggestion label always matches the category that submit will save.
  // A manually chosen category is never overwritten.
  const updateSuggestion = (value: string) => {
    if (isMovement) return
    if (hasManualCategoryOverride) return
    const normalizedDescription = value.trim()
    if (!normalizedDescription) {
      resetCategorySelection()
      return
    }

    if (isSharedExpense) {
      if (!sharedMappingsLoaded) return

      const result = categorizeShared(normalizedDescription)
      if (result.found) {
        setSuggestedCategoryId(result.categoryId)
        setSuggestedCategoryLabel(
          `${result.categoryEmoji} ${result.categoryName}`
        )
        setSelectedCategoryId(result.categoryId)
        setShowCategorySelect(false)
        return
      }

      setSuggestedCategoryId(null)
      setSuggestedCategoryLabel('')
      setSelectedCategoryId('')
      setShowCategorySelect(true)
      return
    }

    if (!mappingsLoaded) return

    const result = categorize(normalizedDescription)
    if (result.found) {
      setSuggestedCategoryId(result.categoryId)
      setSuggestedCategoryLabel(
        `${result.categoryEmoji} ${result.categoryName}`
      )
      setSelectedCategoryId(result.categoryId)
      setShowCategorySelect(false)
      return
    }

    setSuggestedCategoryId(null)
    setSuggestedCategoryLabel('')
    setSelectedCategoryId('')
    setShowCategorySelect(true)
  }

  const submittedDraft = (
    category: Partial<SubmittedDraft>
  ): SubmittedDraft => ({
    description,
    amount,
    suggestedCategoryId,
    suggestedCategoryLabel,
    showCategorySelect,
    selectedCategoryId,
    hasManualCategoryOverride,
    ...category,
  })

  const submit = async () => {
    const normalizedDescription = description.trim()
    if (!normalizedDescription || !parsedAmountInput.ok) return
    const parsedAmount = parsedAmountInput.value
    if (needsProject && !selectedProject) return
    if (returnExceedsCash) return
    if (isPocketPurchase && !selectedPocket) return
    if (isSharedExpense && !selectedSharedBudget?.id) return

    setIsSubmitting(true)

    if (isMovement) {
      submitExpense(
        {
          id: crypto.randomUUID(),
          description: normalizedDescription,
          amount: parsedAmount,
          date: formatDate(selectedDate),
          category: PROJECT_MONEY_CATEGORY,
          emoji: PROJECT_MONEY_EMOJI,
          projectId: selectedProject?.id,
          operationType,
        },
        submittedDraft({})
      )

      resetForm()
      setIsSubmitting(false)
      return
    }

    if (isSharedExpense) {
      let resolvedSuggestedCategoryId = suggestedCategoryId
      let resolvedSuggestedCategoryLabel = suggestedCategoryLabel
      let resolvedShowCategorySelect = showCategorySelect

      if (
        !resolvedSuggestedCategoryId &&
        sharedMappingsLoaded &&
        !hasManualCategoryOverride
      ) {
        const result = categorizeShared(normalizedDescription)
        if (result.found) {
          resolvedSuggestedCategoryId = result.categoryId
          resolvedSuggestedCategoryLabel = `${result.categoryEmoji} ${result.categoryName}`
          setSuggestedCategoryId(result.categoryId)
          setSuggestedCategoryLabel(resolvedSuggestedCategoryLabel)
          setSelectedCategoryId(result.categoryId)
          setShowCategorySelect(false)
        } else {
          resolvedShowCategorySelect = true
          setShowCategorySelect(true)
        }
      }

      if (
        (resolvedShowCategorySelect || !resolvedSuggestedCategoryId) &&
        !selectedCategoryId
      ) {
        setIsSubmitting(false)
        return
      }

      const categoryId =
        resolvedShowCategorySelect || !resolvedSuggestedCategoryId
          ? selectedCategoryId
          : resolvedSuggestedCategoryId
      const sharedCategory = sharedCategories.find(
        (item) => item.id === categoryId
      )

      if (!selectedSharedBudget || !sharedCategory) {
        if (!sharedCategory) askForCategoryAgain()
        setIsSubmitting(false)
        return
      }

      const isManualSharedCategory =
        resolvedShowCategorySelect || !resolvedSuggestedCategoryId

      submitExpense(
        {
          id: crypto.randomUUID(),
          description: normalizedDescription,
          amount: parsedAmount,
          date: formatDate(selectedDate),
          category: sharedCategory.name,
          emoji: sharedCategory.emoji,
          sharedBudgetId: selectedSharedBudget.id,
          sharedBudgetCategoryId: sharedCategory.id,
          sharedBudgetName: selectedSharedBudget.name,
          operationType,
        },
        submittedDraft({
          suggestedCategoryId: resolvedSuggestedCategoryId,
          suggestedCategoryLabel: resolvedSuggestedCategoryLabel,
          showCategorySelect: resolvedShowCategorySelect,
          selectedCategoryId: sharedCategory.id,
        }),
        isManualSharedCategory
          ? () =>
              saveSharedMappingAndGetResult(
                normalizedDescription,
                sharedCategory.id
              )
          : undefined
      )

      resetForm()
      setIsSubmitting(false)
      return
    }

    let resolvedSuggestedCategoryId = suggestedCategoryId
    let resolvedSuggestedCategoryLabel = suggestedCategoryLabel
    let resolvedShowCategorySelect = showCategorySelect

    if (!resolvedSuggestedCategoryId && mappingsLoaded) {
      const result = categorize(normalizedDescription)
      if (result.found) {
        resolvedSuggestedCategoryId = result.categoryId
        resolvedSuggestedCategoryLabel = `${result.categoryEmoji} ${result.categoryName}`
        setSuggestedCategoryId(result.categoryId)
        setSuggestedCategoryLabel(resolvedSuggestedCategoryLabel)
        setSelectedCategoryId(result.categoryId)
        setShowCategorySelect(false)
      } else {
        resolvedShowCategorySelect = true
        setShowCategorySelect(true)
      }
    }

    const shouldUseManualCategory =
      resolvedShowCategorySelect || !resolvedSuggestedCategoryId
    if (shouldUseManualCategory && !selectedCategoryId) {
      setShowCategorySelect(true)
      setIsSubmitting(false)
      return
    }

    const category = shouldUseManualCategory
      ? categories.find((item) => item.id === selectedCategoryId)
      : categories.find((item) => item.id === resolvedSuggestedCategoryId)
    if (!category) {
      // The chosen or suggested category is gone: let the user pick one.
      askForCategoryAgain()
      setIsSubmitting(false)
      return
    }

    submitExpense(
      {
        id: crypto.randomUUID(),
        description: normalizedDescription,
        amount: parsedAmount,
        date: formatDate(selectedDate),
        category: category.name,
        emoji: category.emoji,
        projectId:
          scenario === 'project_expense' ? selectedProject?.id : undefined,
        ...(isPocketPurchase && selectedPocket
          ? { pocketId: selectedPocket.id }
          : {}),
        operationType,
      },
      submittedDraft({
        suggestedCategoryId: resolvedSuggestedCategoryId,
        suggestedCategoryLabel: resolvedSuggestedCategoryLabel,
        showCategorySelect: shouldUseManualCategory,
        selectedCategoryId: category.id,
      }),
      shouldUseManualCategory
        ? () => saveMappingAndGetResult(normalizedDescription, category.id)
        : undefined
    )

    resetForm()
    setIsSubmitting(false)
  }

  // Picking the category needs the keyword rules and the categories. A submit
  // made before they load (right after sign-in or a fresh load) waits for them
  // with the button in its loading state instead of being dropped.
  const categoryDataReady =
    isMovement ||
    (isSharedExpense
      ? sharedMappingsLoaded
      : mappingsLoaded && !categoriesLoading)
  const [queuedSubmit, setQueuedSubmit] = useState(false)

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    // Enter in the amount field submits through requestSubmit, which does not
    // respect the disabled submit button.
    if (!isFormValid) return
    if (!categoryDataReady) {
      setQueuedSubmit(true)
      return
    }
    void runLocked(submit)
  }

  const isFormValid =
    description.trim() &&
    parsedAmountInput.ok &&
    (!needsProject || !!selectedProject) &&
    !returnExceedsCash &&
    (!isPocketPurchase || !!selectedPocket) &&
    (!isSharedExpense ||
      (!!selectedSharedBudget?.id && !!selectedCategoryId)) &&
    (!showCategorySelect || hasSelectedCategory)

  // The queued submit runs with this render's values.
  const submitRef = useRef(submit)
  useEffect(() => {
    submitRef.current = submit
  })
  useEffect(() => {
    if (!queuedSubmit || !categoryDataReady) return
    setQueuedSubmit(false)
    if (isFormValid) void runLocked(() => submitRef.current())
  }, [queuedSubmit, categoryDataReady, isFormValid, runLocked])

  const scenarioOptions = [
    { value: 'personal_expense', label: 'Личный расход' },
    ...(sharedBudgetOptions.length > 0
      ? [{ value: 'shared_expense', label: 'Общий расход' }]
      : []),
    ...(hasProjects
      ? [
          { value: 'project_expense', label: 'Проектный расход' },
          { value: 'project_withdrawal', label: 'Взял из проекта' },
          { value: 'project_return', label: 'Вернул в проект' },
        ]
      : []),
    ...(activePockets.length > 0
      ? [{ value: 'pocket_purchase', label: 'Покупка из кармана' }]
      : []),
  ]

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:gap-4">
      <div>
        <Select
          aria-label="Сценарий операции"
          options={scenarioOptions}
          value={scenario}
          onChange={(e) => {
            const nextScenario = e.target.value as OperationScenario
            setScenario(nextScenario)
            resetCategorySelection()

            if (
              nextScenario === 'project_withdrawal' ||
              nextScenario === 'project_return'
            ) {
              return
            }

            if (nextScenario === 'shared_expense') {
              setSelectedSharedBudgetId(selectedSharedBudget?.id ?? '')
            }
          }}
          disabled={isSubmitting}
        />
        {!hasProjects && (
          <p className="mt-1 text-xs text-zinc-400">
            Проектные операции появятся после создания проекта в разделе
            «Проекты».
          </p>
        )}
      </div>
      {isSharedExpense && sharedBudgetOptions.length > 1 && (
        <Select
          aria-label="Общий бюджет"
          options={sharedBudgetSelectOptions}
          value={selectedSharedBudget?.id ?? ''}
          onChange={(e) => {
            setSelectedSharedBudgetId(e.target.value)
            resetCategorySelection()
          }}
          placeholder="Выберите общий бюджет"
          disabled={isSubmitting}
        />
      )}
      {needsProject && (
        <Select
          aria-label="Проект"
          options={projectOptions}
          value={selectedProject?.id ?? ''}
          onChange={(e) => setSelectedProjectId(e.target.value)}
          placeholder="Выберите проект"
          disabled={isSubmitting}
        />
      )}
      {isPocketPurchase && (
        <p className="text-xs text-zinc-400">{POCKET_PURCHASE_HINT}</p>
      )}
      {isPocketPurchase && (
        <Select
          aria-label="Карман"
          options={pocketOptions}
          value={selectedPocket?.id ?? ''}
          onChange={(e) => setSelectedPocketId(e.target.value)}
          placeholder="Выберите карман"
          disabled={isSubmitting}
        />
      )}
      <Input
        placeholder="Описание расхода"
        aria-label="Описание расхода"
        value={description}
        onChange={(e) => {
          setDescription(e.target.value)
          updateSuggestion(e.target.value)
        }}
        onBlur={() => updateSuggestion(description)}
        maxLength={EXPENSE_DESCRIPTION_MAX_LENGTH}
        error={getTextLimitMessage(
          description,
          EXPENSE_DESCRIPTION_MAX_LENGTH,
          EXPENSE_DESCRIPTION_TOO_LONG_MESSAGE
        )}
        disabled={isSubmitting}
      />
      <MathInput
        placeholder="Сумма, напр. 500+50"
        aria-label="Сумма расхода"
        value={amount}
        onValueChange={(value) => setAmount(value)}
        disabled={isSubmitting}
        className="text-base sm:text-sm"
      />
      {returnExceedsCash && projectCashOnHand !== null && (
        <p role="alert" className="text-sm text-red-400">
          Нельзя вернуть больше, чем на руках: {formatMoney(projectCashOnHand)}
        </p>
      )}
      {suggestedCategoryId && !showCategorySelect && !isMovement && (
        <div className="text-sm text-zinc-300">
          <span className="mr-2">Категория:</span>
          <span className="font-medium">{suggestedCategoryLabel}</span>
          <button
            type="button"
            onClick={() => setShowCategorySelect(true)}
            className="ml-3 text-blue-400 underline underline-offset-2"
            disabled={isSubmitting}
          >
            Изменить
          </button>
        </div>
      )}
      {isSharedExpense && (!suggestedCategoryId || showCategorySelect) && (
        <Select
          aria-label="Категория общего бюджета"
          options={sharedCategoryOptions}
          value={selectedCategoryId}
          onChange={(e) => {
            setSelectedCategoryId(e.target.value)
            setHasManualCategoryOverride(true)
          }}
          placeholder="Выберите категорию"
          disabled={isSubmitting}
        />
      )}
      {showCategorySelect && !isMovement && !isSharedExpense && (
        <Select
          aria-label="Категория"
          options={personalCategoryOptions}
          value={hasSelectedCategory ? selectedCategoryId : ''}
          onChange={(e) => {
            setSelectedCategoryId(e.target.value)
            setHasManualCategoryOverride(true)
          }}
          placeholder="Выберите категорию"
          disabled={isSubmitting}
        />
      )}
      <Button
        type="submit"
        disabled={!isFormValid || isSubmitting || queuedSubmit}
        isLoading={isSubmitting || queuedSubmit}
        className="w-full sm:w-auto"
      >
        Добавить
      </Button>
    </form>
  )
}
