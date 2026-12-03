'use client'

import { PieChart } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'

import {
  useCategories,
  useSharedBudgetCategoryLists,
} from '@/entities/category'
import { useExpenseStore } from '@/entities/expense'
import { useSessionStore } from '@/entities/session'
import { useSharedBudgets } from '@/entities/shared-budget'
import {
  getCategoryStats,
  type CategoryStat,
  type ExpenseScope,
  formatMoney,
} from '@/shared/lib'
import { cn } from '@/shared/lib'
import { Button, EmptyState, LoadError } from '@/shared/ui'

import { AnalysisCategoryDetailsDialog } from './analysis-category-details-dialog'
import { AnalysisSkeleton } from './analysis-skeleton'
import {
  getCategoryTileColor,
  getCategoryTileScopeLabel,
} from '../lib/category-tile-color'

const MONTH_NAMES = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
]

interface CategoryBoxProps {
  stat: CategoryStat
  maxPercent: number
  scope: ExpenseScope
  color: string
  onSelect: (stat: CategoryStat, trigger: HTMLButtonElement) => void
}

const SCOPE_OPTIONS: Array<{ value: ExpenseScope; label: string }> = [
  { value: 'all', label: 'Все' },
  { value: 'personal', label: 'Личные' },
  { value: 'shared', label: 'Общие' },
]

function CategoryBox({
  stat,
  maxPercent,
  scope,
  color,
  onSelect,
}: CategoryBoxProps) {
  const [showTooltip, setShowTooltip] = useState(false)
  // A tap fires emulated mouse events after the touch; the hover tooltip is
  // for mouse users only, so it must not appear (and cover a neighbouring
  // tile) after a tap.
  const touchedRef = useRef(false)

  // Calculate size based on percentage (min 60px/80px, max 120px/160px for mobile/desktop)
  const sizeScale = maxPercent > 0 ? stat.percent / maxPercent : 0

  // Calculate opacity based on percentage (min 0.4, max 1)
  const opacity = Math.max(0.4, Math.min(1, 0.4 + sizeScale * 0.6))
  const personalShare =
    stat.value > 0 ? (stat.personalValue / stat.value) * 100 : 0
  const sharedShare = stat.value > 0 ? (stat.sharedValue / stat.value) * 100 : 0
  const projectShare =
    stat.value > 0 ? (stat.projectValue / stat.value) * 100 : 0

  const segmentCount = [personalShare, sharedShare, projectShare].filter(
    (share) => share > 0
  ).length
  const scopeLabel = getCategoryTileScopeLabel(stat)
  const fillMode =
    segmentCount > 1
      ? 'mixed'
      : sharedShare > 0
        ? 'shared'
        : projectShare > 0
          ? 'project'
          : 'personal'

  return (
    <div
      className="relative"
      data-testid={`analysis-category-${stat.name}`}
      onTouchStart={() => {
        touchedRef.current = true
        setShowTooltip(false)
      }}
      onMouseEnter={() => {
        if (!touchedRef.current) setShowTooltip(true)
      }}
      onMouseLeave={() => {
        touchedRef.current = false
        setShowTooltip(false)
      }}
    >
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${stat.name}, ${formatMoney(stat.value)}, ${stat.percent.toFixed(0)}%. Открыть расходы`}
        onClick={(event) => {
          setShowTooltip(false)
          onSelect(stat, event.currentTarget)
        }}
        data-testid={`analysis-category-fill-${stat.name}`}
        data-fill-mode={fillMode}
        data-color={color}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center rounded-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500',
          'h-20 w-20 min-w-0 px-1 sm:h-24 sm:w-24 md:h-auto md:w-auto md:max-w-40 md:px-2'
        )}
        style={{
          // Only apply dynamic size on larger screens
          minWidth: sizeScale > 0.5 ? `${60 + sizeScale * 40}px` : undefined,
          minHeight: sizeScale > 0.5 ? `${60 + sizeScale * 40}px` : undefined,
          opacity,
          backgroundColor: color,
        }}
      >
        <span className="text-2xl sm:text-3xl">{stat.emoji}</span>
        <span
          title={stat.name}
          data-testid={`analysis-category-name-${stat.name}`}
          className="mt-1 block w-full max-w-full truncate text-center text-xs font-medium text-white sm:mt-1 sm:text-sm"
        >
          {stat.name}
        </span>
        <span className="text-xs text-white/80 sm:text-sm">
          {stat.percent.toFixed(0)}%
        </span>
        <span
          className="mt-0.5 rounded bg-black/30 px-1 text-[10px] leading-4 text-white"
          data-testid={`analysis-category-scope-${stat.name}`}
        >
          {scopeLabel}
        </span>
      </button>

      {/* Tooltip */}
      {showTooltip && (
        <div
          className="pointer-events-none absolute -top-24 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded bg-zinc-800 px-3 py-2 text-xs text-zinc-100 shadow-lg"
          data-testid={`analysis-tooltip-${stat.name}`}
        >
          <div
            className="font-semibold text-zinc-100"
            data-testid={`analysis-tooltip-total-${stat.name}`}
          >
            Всего: {formatMoney(stat.value)}
          </div>
          {(scope === 'all' || scope === 'personal') && (
            <div
              className="mt-1 text-emerald-400"
              data-testid={`analysis-tooltip-personal-${stat.name}`}
            >
              Личные: {formatMoney(stat.personalValue)}
            </div>
          )}
          {(scope === 'all' || scope === 'shared') && (
            <div
              className="text-amber-400"
              data-testid={`analysis-tooltip-shared-${stat.name}`}
            >
              Общие: {formatMoney(stat.sharedValue)}
            </div>
          )}
          {(scope === 'all' || scope === 'personal') && (
            <div
              className="text-sky-400"
              data-testid={`analysis-tooltip-project-${stat.name}`}
            >
              Проекты: {formatMoney(stat.projectValue)}
            </div>
          )}
          <div className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-zinc-800" />
        </div>
      )}
    </div>
  )
}

export function AnalysisDashboard() {
  const [scope, setScope] = useState<ExpenseScope>('all')
  const [activeCategory, setActiveCategory] = useState<CategoryStat | null>(
    null
  )
  const activeCategoryTriggerRef = useRef<HTMLButtonElement | null>(null)
  const selectedDate = useSessionStore((state) => state.selectedDate)
  const { expenses, isLoading, isError } = useExpenseStore((state) => ({
    expenses: state.expenses,
    isLoading: state.isLoading,
    isError: state.isError,
  }))
  const { data: personalCategories = [] } = useCategories()
  const { data: sharedBudgets = [] } = useSharedBudgets()
  const sharedCategories = useSharedBudgetCategoryLists(
    sharedBudgets
      .filter((budget) => !budget.archivedAt)
      .map((budget) => budget.id)
  )
  const handleSelectCategory = useCallback(
    (category: CategoryStat, trigger: HTMLButtonElement) => {
      activeCategoryTriggerRef.current = trigger
      setActiveCategory(category)
    },
    []
  )
  const handleCloseCategoryDetails = useCallback(() => {
    setActiveCategory(null)
  }, [])

  if (isLoading) {
    return <AnalysisSkeleton />
  }

  if (isError) {
    return <LoadError>Не удалось загрузить операции для анализа.</LoadError>
  }

  const stats = getCategoryStats(expenses, selectedDate, scope)
  const maxPercent =
    stats.length > 0 ? Math.max(...stats.map((s) => s.percent)) : 0
  const totalSpent = stats.reduce((sum, s) => sum + s.value, 0)
  const personalTotal = stats.reduce((sum, s) => sum + s.personalValue, 0)
  const sharedTotal = stats.reduce((sum, s) => sum + s.sharedValue, 0)
  const projectTotal = stats.reduce((sum, s) => sum + s.projectValue, 0)

  const monthName = MONTH_NAMES[selectedDate.getMonth()]
  const year = selectedDate.getFullYear()

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      {/* Header */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-medium text-zinc-100 sm:text-lg">
            Анализ за {monthName} {year}
          </h2>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs sm:text-sm">
            {(scope === 'all' || scope === 'personal') && (
              <span
                className="text-emerald-400"
                data-testid="analysis-header-personal"
              >
                Личные: {formatMoney(personalTotal)}
              </span>
            )}
            {(scope === 'all' || scope === 'shared') && (
              <span
                className="text-amber-400"
                data-testid="analysis-header-shared"
              >
                Общие: {formatMoney(sharedTotal)}
              </span>
            )}
            {(scope === 'all' || scope === 'personal') && (
              <span
                className="text-sky-400"
                data-testid="analysis-header-project"
              >
                Проекты: {formatMoney(projectTotal)}
              </span>
            )}
          </div>
        </div>
        <span
          className="whitespace-nowrap text-base font-semibold text-emerald-400 sm:text-lg"
          data-testid="analysis-header-total"
        >
          {formatMoney(totalSpent)}
        </span>
      </div>

      <div
        role="group"
        className="flex flex-wrap gap-2"
        aria-label="Фильтр аналитики"
      >
        {SCOPE_OPTIONS.map((option) => (
          <Button
            key={option.value}
            type="button"
            aria-pressed={scope === option.value}
            variant={scope === option.value ? 'primary' : 'ghost'}
            onClick={() => setScope(option.value)}
            className="px-3 py-1 text-xs wide:min-h-9"
          >
            {option.label}
          </Button>
        ))}
      </div>

      {/* Category Grid */}
      {stats.length > 0 ? (
        <div
          className="flex flex-wrap items-center justify-center gap-2 sm:gap-4"
          data-testid="analysis-category-grid"
        >
          {stats.map((stat) => (
            <CategoryBox
              key={stat.name}
              stat={stat}
              maxPercent={maxPercent}
              scope={scope}
              color={getCategoryTileColor(
                stat,
                personalCategories,
                sharedCategories
              )}
              onSelect={handleSelectCategory}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={PieChart}
          title="Нет данных за этот месяц"
          description="Добавьте операции для анализа расходов"
        />
      )}
      {activeCategory && (
        <AnalysisCategoryDetailsDialog
          key={JSON.stringify([
            activeCategory.name,
            selectedDate.getFullYear(),
            selectedDate.getMonth(),
            scope,
          ])}
          category={activeCategory}
          expenses={expenses}
          selectedDate={selectedDate}
          scope={scope}
          triggerRef={activeCategoryTriggerRef}
          onClose={handleCloseCategoryDetails}
        />
      )}
    </div>
  )
}
