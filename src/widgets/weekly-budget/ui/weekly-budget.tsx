'use client'

import { Archive, Copy, Link2, Plus, Users } from 'lucide-react'
import { useEffect, useId, useMemo, useState } from 'react'

import { useExpenseStore } from '@/entities/expense'
import { usePockets } from '@/entities/pocket'
import { useProjectStore } from '@/entities/project'
import { useSessionStore } from '@/entities/session'
import { useSettingsStore } from '@/entities/settings'
import {
  getActiveSharedBudget,
  getEffectiveSharedWeeklyLimit,
  useArchiveSharedBudget,
  useCreateSharedBudget,
  useCreateSharedBudgetInvite,
  useSetActiveSharedBudget,
  useSetSharedWeeklyLimitForWeek,
  useSharedBudgets,
} from '@/entities/shared-budget'
import {
  getSharedWeeklyBudgetCoverage,
  getWeekBoundaries,
  getWeeklyBudgetCoverage,
  getWeeklyBudgetSummary,
  isValidWeeklyLimitAmount,
  parseAmountInput,
  cn,
  type WeeklyBudgetCoverage,
  formatMoney,
  formatAmountInput,
  SHARED_BUDGET_NAME_MAX_LENGTH,
} from '@/shared/lib'
import {
  Button,
  ConfirmDialog,
  Input,
  LoadError,
  MathInput,
  Select,
} from '@/shared/ui'

import { WeeklyBudgetSkeleton } from './weekly-budget-skeleton'

import type { Project, SharedBudget } from '@/shared/types'

const LIMIT_ERROR = 'Лимит должен быть больше 0'

function formatCurrency(value: number): string {
  return formatMoney(value)
}

function formatWeekDate(dateStr: string) {
  const date = new Date(dateStr)
  const months = [
    'янв',
    'фев',
    'мар',
    'апр',
    'мая',
    'июн',
    'июл',
    'авг',
    'сен',
    'окт',
    'ноя',
    'дек',
  ]
  return `${date.getDate()} ${months[date.getMonth()]}`
}

function getSegmentWidth(value: number, max: number) {
  return `${(value / max) * 100}%`
}

function BudgetProgress({
  coverage,
  label,
  projectById,
  pocketById,
}: {
  coverage: WeeklyBudgetCoverage
  label: string
  projectById?: Map<string, Project>
  pocketById?: Map<string, { id: string; name: string }>
}) {
  const isOverBudget = coverage.uncovered > 0
  const progressMax = Math.max(
    coverage.totalAvailable,
    coverage.personalSpent,
    1
  )
  // The label shows real spending against the limit, so it can pass 100%;
  // the bar itself stays scaled to whichever is larger. A zero limit (a week
  // before a shared budget's first limit) has no meaningful percentage.
  const spentPercent =
    coverage.totalAvailable > 0
      ? Math.round((coverage.personalSpent / coverage.totalAvailable) * 100)
      : null
  const labelId = useId()

  return (
    <div className="space-y-2">
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span id={labelId} className="text-sm text-zinc-400">
            {label}
          </span>
          {spentPercent !== null && (
            <span
              className={cn(
                'font-mono text-sm font-medium',
                isOverBudget ? 'text-red-400' : 'text-zinc-300'
              )}
            >
              {spentPercent}%
            </span>
          )}
        </div>
        <div
          role="progressbar"
          aria-labelledby={labelId}
          aria-valuenow={coverage.personalSpent}
          aria-valuemin={0}
          aria-valuemax={progressMax}
          aria-valuetext={`${formatCurrency(coverage.personalSpent)} из ${formatCurrency(coverage.totalAvailable)}`}
          className="flex h-2.5 w-full overflow-hidden rounded-full bg-zinc-800 shadow-inner shadow-black/30"
        >
          <div
            className="h-full bg-emerald-500 transition-all duration-500"
            style={{
              width: getSegmentWidth(coverage.personalCovered, progressMax),
            }}
            title="Личный бюджет"
          />
          {(coverage.projectSegments ?? []).map((segment) => {
            const project = projectById?.get(segment.projectId)
            return (
              <div
                key={segment.projectId}
                className="h-full transition-all duration-500"
                style={{
                  width: getSegmentWidth(segment.covered, progressMax),
                  backgroundColor: project?.color ?? '#38bdf8',
                }}
                title={project?.name ?? 'Проектная добавка'}
              />
            )
          })}
          {(coverage.pocketSegments ?? []).map((segment) => {
            const pocket = pocketById?.get(segment.pocketId)
            return (
              <div
                key={segment.pocketId}
                className="h-full bg-violet-400 transition-all duration-500"
                style={{
                  width: getSegmentWidth(segment.covered, progressMax),
                }}
                title={pocket?.name ?? 'Перевод из кармана'}
              />
            )
          })}
          {coverage.uncovered > 0 && (
            <div
              className="h-full bg-red-500 transition-all duration-500"
              style={{
                width: getSegmentWidth(coverage.uncovered, progressMax),
              }}
              title="Сверх бюджета"
            />
          )}
        </div>
      </div>
    </div>
  )
}

function BudgetSummary({
  coverage,
  title,
}: {
  coverage: WeeklyBudgetCoverage
  title: string
}) {
  const summary = getWeeklyBudgetSummary(coverage)
  const isOverBudget = summary.overBudget > 0

  return (
    <div className="flex flex-col gap-1 text-xs sm:text-sm">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-zinc-400">
          {title}:{' '}
          <span
            className={cn(
              'font-semibold',
              isOverBudget ? 'text-red-400' : 'text-emerald-400'
            )}
          >
            {formatCurrency(summary.spent)} /{' '}
            {formatCurrency(summary.effectiveLimit)}
          </span>
        </span>
        {isOverBudget ? (
          <span className="text-zinc-400">
            Сверх бюджета:{' '}
            <span className="whitespace-nowrap font-semibold text-red-400">
              {formatCurrency(summary.overBudget)}
            </span>
          </span>
        ) : (
          <span className="text-zinc-400">
            Осталось:{' '}
            <span className="font-semibold text-zinc-100">
              {formatCurrency(summary.remaining)}
            </span>
          </span>
        )}
      </div>
      {summary.topUp > 0 && (
        <span className="text-zinc-500">
          Лимит{' '}
          <span className="whitespace-nowrap">
            {formatCurrency(summary.baseLimit)}
          </span>{' '}
          + пополнения{' '}
          <span className="whitespace-nowrap">
            {formatCurrency(summary.topUp)}
          </span>
        </span>
      )}
    </div>
  )
}

function PersonalBudgetSection({
  coverage,
  inputValue,
  limitError,
  onLimitChange,
  projectById,
  pocketById,
  isSettingsUnavailable,
}: {
  coverage: WeeklyBudgetCoverage
  inputValue: string
  limitError: string | null
  onLimitChange: (value: string, evaluated: number | null) => void
  projectById: Map<string, Project>
  pocketById: Map<string, { id: string; name: string }>
  /**
   * Settings failed to load: the limit is unknown, so coverage is not shown
   * and the limit field is read-only.
   */
  isSettingsUnavailable: boolean
}) {
  const limitInputId = useId()

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-zinc-200">Личный бюджет</h3>
      </div>

      {isSettingsUnavailable ? (
        <LoadError>
          Не удалось загрузить настройки: лимит недели неизвестен.
        </LoadError>
      ) : (
        <PersonalBudgetCoverage
          coverage={coverage}
          projectById={projectById}
          pocketById={pocketById}
        />
      )}

      <div className="space-y-1">
        <div className="flex items-center gap-2 sm:gap-3">
          <label
            htmlFor={limitInputId}
            className="text-xs text-zinc-400 sm:text-sm"
          >
            Лимит:
          </label>
          <MathInput
            id={limitInputId}
            value={isSettingsUnavailable ? '' : inputValue}
            onValueChange={onLimitChange}
            error={limitError ?? undefined}
            readOnly={isSettingsUnavailable}
            className="w-24 sm:w-32"
          />
          <span className="text-xs text-zinc-500 sm:text-sm">₽</span>
        </div>
      </div>
    </section>
  )
}

function PersonalBudgetCoverage({
  coverage,
  projectById,
  pocketById,
}: {
  coverage: WeeklyBudgetCoverage
  projectById: Map<string, Project>
  pocketById: Map<string, { id: string; name: string }>
}) {
  return (
    <>
      <BudgetProgress
        coverage={coverage}
        label="Покрытие недели"
        projectById={projectById}
        pocketById={pocketById}
      />
      <BudgetSummary coverage={coverage} title="Личный бюджет" />

      <div className="space-y-2">
        {(coverage.projectTopUp > 0 || coverage.pocketTopUp > 0) && (
          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 sm:text-sm">
            {coverage.projectTopUp > 0 && (
              <span className="flex flex-col gap-0.5">
                <span className="text-zinc-500">Пополнение из проектов</span>
                <span className="whitespace-nowrap font-semibold text-sky-300">
                  {formatCurrency(coverage.projectTopUp)}
                </span>
                <span className="text-zinc-500">
                  ушло на перерасход:{' '}
                  <span className="whitespace-nowrap text-sky-300">
                    {formatCurrency(coverage.projectCovered)}
                  </span>
                </span>
              </span>
            )}
            {coverage.pocketTopUp > 0 && (
              <span className="flex flex-col gap-0.5">
                <span className="text-zinc-500">Переводы из карманов</span>
                <span className="whitespace-nowrap font-semibold text-violet-300">
                  {formatCurrency(coverage.pocketTopUp)}
                </span>
                <span className="text-zinc-500">
                  ушло на перерасход:{' '}
                  <span className="whitespace-nowrap text-violet-300">
                    {formatCurrency(coverage.pocketCovered)}
                  </span>
                </span>
              </span>
            )}
          </div>
        )}

        {coverage.projectSegments.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-xs sm:text-sm">
            {coverage.projectSegments.map((segment) => {
              const project = projectById.get(segment.projectId)
              return (
                <span
                  key={segment.projectId}
                  className="inline-flex max-w-full min-w-0 items-center gap-1.5 text-zinc-400"
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: project?.color ?? '#38bdf8' }}
                  />
                  <span className="min-w-0 truncate">
                    {project?.name ?? 'Проект'}
                  </span>
                  <span className="whitespace-nowrap text-zinc-500">
                    {formatCurrency(segment.available)}
                  </span>
                </span>
              )
            })}
          </div>
        )}
        {(coverage.pocketSegments ?? []).length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-xs sm:text-sm">
            {coverage.pocketSegments.map((segment) => {
              const pocket = pocketById.get(segment.pocketId)
              return (
                <span
                  key={segment.pocketId}
                  className="inline-flex max-w-full min-w-0 items-center gap-1.5 text-zinc-400"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-violet-400" />
                  <span className="min-w-0 truncate">
                    {pocket?.name ?? 'Карман'}
                  </span>
                  <span className="whitespace-nowrap text-zinc-500">
                    {formatCurrency(segment.available)}
                  </span>
                </span>
              )
            })}
          </div>
        )}
      </div>
    </>
  )
}

function MemberList({ budget }: { budget: SharedBudget }) {
  return (
    <div className="flex flex-wrap gap-1.5 text-xs">
      {budget.members.length === 0 ? (
        <span className="text-zinc-500">
          Участники появятся после синхронизации
        </span>
      ) : (
        budget.members.map((member) => (
          <span
            key={member.userId}
            className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900/70 px-2 py-1 text-zinc-300"
          >
            <Users className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            <span className="min-w-0 truncate">
              {member.name ?? member.email ?? 'Участник'}
            </span>
            <span className="text-zinc-600">
              {member.role === 'owner' ? 'владелец' : 'участник'}
            </span>
          </span>
        ))
      )}
    </div>
  )
}

function SharedBudgetSection({
  budgets,
  activeBudget,
  coverage,
  selectedDate,
}: {
  budgets: SharedBudget[]
  activeBudget: SharedBudget | undefined
  coverage: WeeklyBudgetCoverage | undefined
  selectedDate: Date
}) {
  const createSharedBudget = useCreateSharedBudget()
  const setActiveSharedBudget = useSetActiveSharedBudget()
  const setSharedWeeklyLimit = useSetSharedWeeklyLimitForWeek()
  const archiveSharedBudget = useArchiveSharedBudget()
  const createInvite = useCreateSharedBudgetInvite()

  const [name, setName] = useState('')
  const [initialLimit, setInitialLimit] = useState('8000')
  const [sharedLimitInput, setSharedLimitInput] = useState('0')
  const [inviteUrl, setInviteUrl] = useState('')
  const [copyLabel, setCopyLabel] = useState('Копировать')
  const [isArchiveOpen, setIsArchiveOpen] = useState(false)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const sharedLimitInputId = useId()
  const [sharedLimitError, setSharedLimitError] = useState<string | null>(null)
  const [createLimitError, setCreateLimitError] = useState<string | null>(null)

  const activeBudgetId = activeBudget?.id
  const effectiveWeekStart = getWeekBoundaries(selectedDate).start
  const currentSharedLimit = activeBudget
    ? getEffectiveSharedWeeklyLimit(activeBudget, selectedDate)
    : null

  // A refreshed copy of the same budget (an optimistic limit change, a
  // refetch) keeps the invite link; only another budget clears it.
  useEffect(() => {
    setInviteUrl('')
  }, [activeBudgetId])

  useEffect(() => {
    if (currentSharedLimit === null) {
      setSharedLimitInput('0')
      return
    }

    setSharedLimitInput(formatAmountInput(currentSharedLimit))
    setSharedLimitError(null)
  }, [activeBudgetId, currentSharedLimit, effectiveWeekStart])

  const activeBudgets = budgets.filter((budget) => !budget.archivedAt)
  const isOwner = activeBudget?.role === 'owner'

  const handleCreate = () => {
    const trimmedName = name.trim()
    const parsedLimit = parseAmountInput(initialLimit)

    if (!trimmedName) {
      return
    }
    if (!parsedLimit.ok) {
      setCreateLimitError(parsedLimit.error)
      return
    }
    const limit = parsedLimit.value

    setCreateLimitError(null)

    // The form stays filled until the server creates the budget, so a failed
    // request leaves the typed name for another try.
    createSharedBudget.mutate(
      {
        name: trimmedName,
        initialWeeklyLimit: limit,
        effectiveWeekStart,
      },
      {
        onSuccess: () => {
          setName('')
          setIsCreateOpen(false)
        },
      }
    )
  }

  const handleSharedLimitChange = (value: string, evaluated: number | null) => {
    if (!activeBudget) return

    setSharedLimitInput(value)
    if (evaluated === null) return

    if (!isValidWeeklyLimitAmount(evaluated)) {
      setSharedLimitError(LIMIT_ERROR)
      return
    }

    setSharedLimitError(null)
    // Leaving the field with the limit it already shows saves nothing.
    if (evaluated === currentSharedLimit) return

    setSharedWeeklyLimit.mutate({
      sharedBudgetId: activeBudget.id,
      effectiveWeekStart,
      amount: evaluated,
    })
  }

  const handleInvite = () => {
    if (!activeBudget) return

    createInvite.mutate(activeBudget.id, {
      onSuccess: (result) => {
        setInviteUrl(result.inviteUrl)
        setCopyLabel('Копировать')
      },
    })
  }

  const handleCopy = async () => {
    if (!inviteUrl) return

    await navigator.clipboard?.writeText(inviteUrl)
    setCopyLabel('Скопировано')
  }

  const handleArchive = () => {
    if (!activeBudget) return

    archiveSharedBudget.mutate(activeBudget.id, {
      onSuccess: () => setIsArchiveOpen(false),
    })
  }

  return (
    <section className="space-y-3 border-t border-zinc-800 pt-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h3 className="text-sm font-medium text-zinc-200">Общий бюджет</h3>
        {activeBudgets.length > 0 && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Select
              aria-label="Общий бюджет"
              value={activeBudget?.id ?? ''}
              onChange={(event) =>
                setActiveSharedBudget.mutate(event.target.value)
              }
              options={activeBudgets.map((budget) => ({
                value: budget.id,
                label: budget.name,
              }))}
              className="sm:w-52"
            />
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsCreateOpen((value) => !value)}
              className="w-full sm:w-auto"
            >
              <Plus className="h-4 w-4" />
              Новый
            </Button>
          </div>
        )}
      </div>

      {(activeBudgets.length === 0 || isCreateOpen) && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_8rem_auto]">
          <Input
            aria-label="Название общего бюджета"
            placeholder="Общий бюджет"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={SHARED_BUDGET_NAME_MAX_LENGTH}
          />
          <MathInput
            aria-label="Лимит общего бюджета"
            value={initialLimit}
            onValueChange={(value, evaluated) => {
              setCreateLimitError(null)
              setInitialLimit(
                evaluated === null ? value : formatAmountInput(evaluated)
              )
            }}
            error={createLimitError ?? undefined}
          />
          <Button
            type="button"
            onClick={handleCreate}
            isLoading={createSharedBudget.isPending}
            disabled={!name.trim()}
            className="w-full sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            Создать
          </Button>
        </div>
      )}

      {activeBudgets.length > 0 && !activeBudget && (
        <span className="text-sm text-zinc-500">
          Выберите общий бюджет для этой недели
        </span>
      )}

      {activeBudget && coverage && (
        <div className="space-y-3">
          <BudgetProgress coverage={coverage} label="Общие расходы" />
          <BudgetSummary coverage={coverage} title="Общий бюджет" />

          <MemberList budget={activeBudget} />

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 sm:gap-3">
              <label
                htmlFor={sharedLimitInputId}
                className="text-xs text-zinc-400 sm:text-sm"
              >
                Лимит:
              </label>
              <MathInput
                id={sharedLimitInputId}
                value={sharedLimitInput}
                onValueChange={handleSharedLimitChange}
                error={sharedLimitError ?? undefined}
                className="w-24 sm:w-32"
              />
              <span className="text-xs text-zinc-500 sm:text-sm">₽</span>
            </div>

            <div className="flex flex-wrap gap-2 sm:ml-auto">
              {isOwner && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleInvite}
                  isLoading={createInvite.isPending}
                  className="w-full sm:w-auto"
                >
                  <Link2 className="h-4 w-4" />
                  Ссылка
                </Button>
              )}
              {isOwner && (
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => setIsArchiveOpen(true)}
                  isLoading={archiveSharedBudget.isPending}
                  className="w-full sm:w-auto"
                >
                  <Archive className="h-4 w-4" />
                  Архив
                </Button>
              )}
            </div>
          </div>

          {inviteUrl && (
            <div className="flex flex-col gap-2 rounded-md border border-zinc-800 bg-zinc-900/60 p-2 sm:flex-row sm:items-center">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-300">
                {inviteUrl}
              </span>
              <Button
                type="button"
                variant="ghost"
                onClick={handleCopy}
                className="w-full sm:w-auto"
              >
                <Copy className="h-4 w-4" />
                {copyLabel}
              </Button>
            </div>
          )}

          <ConfirmDialog
            isOpen={isArchiveOpen}
            title="Архивировать общий бюджет?"
            description="Он исчезнет из выбора для новых расходов."
            confirmLabel="Архивировать"
            isConfirming={archiveSharedBudget.isPending}
            onConfirm={handleArchive}
            onClose={() => setIsArchiveOpen(false)}
          />
        </div>
      )}
    </section>
  )
}

export function WeeklyBudget() {
  const selectedDate = useSessionStore((state) => state.selectedDate)
  const {
    weeklyLimit,
    setWeeklyLimitForDate,
    isLoading: isSettingsLoading,
    isError: isSettingsError,
  } = useSettingsStore((state) => ({
    weeklyLimit: state.getWeeklyLimitForDate(selectedDate),
    setWeeklyLimitForDate: state.setWeeklyLimitForDate,
    isLoading: state.isLoading,
    isError: state.isError,
  }))
  const {
    expenses,
    isLoading: isExpensesLoading,
    isError: isExpensesError,
  } = useExpenseStore((state) => ({
    expenses: state.expenses,
    isLoading: state.isLoading,
    isError: state.isError,
  }))
  const { projects, isLoading: isProjectsLoading } = useProjectStore(
    (state) => ({
      projects: state.projects,
      isLoading: state.isLoading,
    })
  )
  const {
    data: sharedBudgetsData,
    isLoading: isSharedBudgetsLoading,
    isError: hasSharedBudgetsQueryError,
    refetch: refetchSharedBudgets,
  } = useSharedBudgets()
  const sharedBudgets = useMemo(
    () => sharedBudgetsData ?? [],
    [sharedBudgetsData]
  )
  // Only a failed first load is an error; a failed refresh keeps the list.
  const isSharedBudgetsError =
    hasSharedBudgetsQueryError && sharedBudgetsData === undefined
  const { data: pockets = [], isLoading: arePocketsLoading } = usePockets()
  const [inputValue, setInputValue] = useState(formatAmountInput(weeklyLimit))
  const [limitError, setLimitError] = useState<string | null>(null)

  useEffect(() => {
    setInputValue(formatAmountInput(weeklyLimit))
    setLimitError(null)
  }, [weeklyLimit])

  const activeSharedBudget = getActiveSharedBudget(sharedBudgets)
  const personalCoverage = getWeeklyBudgetCoverage(
    expenses,
    selectedDate,
    weeklyLimit
  )
  const sharedCoverage = activeSharedBudget
    ? getSharedWeeklyBudgetCoverage(
        expenses,
        activeSharedBudget.id,
        selectedDate,
        getEffectiveSharedWeeklyLimit(activeSharedBudget, selectedDate)
      )
    : undefined
  const projectById = useMemo(
    () => new Map(projects.map((project) => [project.id, project])),
    [projects]
  )
  const pocketById = useMemo(
    () => new Map(pockets.map((pocket) => [pocket.id, pocket])),
    [pockets]
  )

  if (
    isSettingsLoading ||
    isExpensesLoading ||
    isProjectsLoading ||
    arePocketsLoading ||
    isSharedBudgetsLoading
  ) {
    return <WeeklyBudgetSkeleton />
  }

  const handleLimitChange = (value: string, evaluated: number | null) => {
    // The limit is unknown while settings failed to load: nothing is saved.
    if (isSettingsError) return

    if (evaluated === null) {
      setInputValue(value)
      return
    }

    setInputValue(value)
    if (!isValidWeeklyLimitAmount(evaluated)) {
      setLimitError(LIMIT_ERROR)
      return
    }

    setLimitError(null)
    // Leaving the field with the limit it already shows saves nothing.
    if (evaluated === weeklyLimit) return

    setWeeklyLimitForDate(selectedDate, evaluated)
  }

  const header = (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
      <h2 className="text-base font-medium text-zinc-100 sm:text-lg">
        Бюджет на неделю
      </h2>
      <span className="text-xs text-zinc-500 sm:text-sm">
        {formatWeekDate(personalCoverage.start)} -{' '}
        {formatWeekDate(personalCoverage.end)}
      </span>
    </div>
  )

  if (isExpensesError) {
    return (
      <div className="flex flex-col gap-3 sm:gap-4">
        {header}
        <LoadError>Не удалось загрузить операции.</LoadError>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      {header}

      <PersonalBudgetSection
        coverage={personalCoverage}
        inputValue={inputValue}
        limitError={limitError}
        onLimitChange={handleLimitChange}
        projectById={projectById}
        pocketById={pocketById}
        isSettingsUnavailable={isSettingsError}
      />

      {isSharedBudgetsError ? (
        <section className="space-y-3 border-t border-zinc-800 pt-3">
          <h3 className="text-sm font-medium text-zinc-200">Общий бюджет</h3>
          <LoadError onRetry={() => void refetchSharedBudgets()}>
            Не удалось загрузить общие бюджеты.
          </LoadError>
        </section>
      ) : (
        <SharedBudgetSection
          budgets={sharedBudgets}
          activeBudget={activeSharedBudget}
          coverage={sharedCoverage}
          selectedDate={selectedDate}
        />
      )}
    </div>
  )
}
