'use client'

import { useState } from 'react'

import { useExpenseStore } from '@/entities/expense'
import { useSessionStore } from '@/entities/session'
import { useSettingsStore } from '@/entities/settings'
import { MonthPickerModal } from '@/features/month-picker'
import {
  PAYDAY_MAX,
  PAYDAY_MIN,
  cn,
  getPaydayInMonth,
  getScopedOperations,
  isValidPaydayDay,
  requestWidgetReveal,
  type ExpenseScope,
} from '@/shared/lib'
import { Button, LoadError } from '@/shared/ui'

import { CalendarSkeleton } from './calendar-skeleton'

const WEEKDAY_HEADERS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

const SCOPE_OPTIONS: Array<{ value: ExpenseScope; label: string }> = [
  { value: 'all', label: 'Все' },
  { value: 'personal', label: 'Личные' },
  { value: 'shared', label: 'Общие' },
]

function formatDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function isSameDay(date1: Date, date2: Date): boolean {
  return (
    date1.getFullYear() === date2.getFullYear() &&
    date1.getMonth() === date2.getMonth() &&
    date1.getDate() === date2.getDate()
  )
}

interface CalendarDay {
  date: Date
  day: number
  isCurrentMonth: boolean
  isToday: boolean
  isSelected: boolean
  hasExpense: boolean
  isSalaryDay: boolean
  isAdvanceDay: boolean
  isWeekend: boolean
}

function getCalendarDays(
  currentDate: Date,
  selectedDate: Date,
  expenseDates: Set<string>,
  // null: settings failed to load, so no day is marked as a payday.
  salaryDay: number | null,
  advanceDay: number | null
): CalendarDay[] {
  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()
  const today = new Date()

  // First day of the month
  const firstDayOfMonth = new Date(year, month, 1)
  // Get day of week (0 = Sunday, 1 = Monday, etc.)
  // Convert to Monday-based (0 = Monday, 6 = Sunday)
  let startDayOfWeek = firstDayOfMonth.getDay() - 1
  if (startDayOfWeek < 0) startDayOfWeek = 6

  // Last day of the month
  const lastDayOfMonth = new Date(year, month + 1, 0)
  const daysInMonth = lastDayOfMonth.getDate()

  // Days from previous month
  const prevMonth = new Date(year, month, 0)
  const prevMonthDays = prevMonth.getDate()

  const days: CalendarDay[] = []

  const paydayFlags = (date: Date) => ({
    isSalaryDay:
      salaryDay !== null &&
      date.getDate() ===
        getPaydayInMonth(salaryDay, date.getFullYear(), date.getMonth()),
    isAdvanceDay:
      advanceDay !== null &&
      date.getDate() ===
        getPaydayInMonth(advanceDay, date.getFullYear(), date.getMonth()),
  })

  // Add days from previous month
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const day = prevMonthDays - i
    const date = new Date(year, month - 1, day)
    const dayOfWeek = date.getDay()
    days.push({
      date,
      day,
      isCurrentMonth: false,
      isToday: isSameDay(date, today),
      isSelected: isSameDay(date, selectedDate),
      hasExpense: expenseDates.has(formatDate(date)),
      ...paydayFlags(date),
      isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
    })
  }

  // Add days from current month
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month, day)
    const dayOfWeek = date.getDay()
    days.push({
      date,
      day,
      isCurrentMonth: true,
      isToday: isSameDay(date, today),
      isSelected: isSameDay(date, selectedDate),
      hasExpense: expenseDates.has(formatDate(date)),
      ...paydayFlags(date),
      isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
    })
  }

  // Add days from next month to complete the grid (6 rows)
  const remainingDays = 42 - days.length
  for (let day = 1; day <= remainingDays; day++) {
    const date = new Date(year, month + 1, day)
    const dayOfWeek = date.getDay()
    days.push({
      date,
      day,
      isCurrentMonth: false,
      isToday: isSameDay(date, today),
      isSelected: isSameDay(date, selectedDate),
      hasExpense: expenseDates.has(formatDate(date)),
      ...paydayFlags(date),
      isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
    })
  }

  return days
}

const MONTH_NAMES_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
]

function getDayLabel(day: CalendarDay): string | undefined {
  // A day of the neighbouring month shows the same number as a day of the
  // shown month, so its name carries the month.
  if (!day.isCurrentMonth) {
    return `${day.day} ${MONTH_NAMES_GENITIVE[day.date.getMonth()]}`
  }
  if (day.isSalaryDay && day.isAdvanceDay) {
    return `${day.day}, Зарплата и аванс`
  }
  if (day.isSalaryDay) return `${day.day}, Зарплата`
  if (day.isAdvanceDay) return `${day.day}, Аванс`
  return undefined
}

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

export function Calendar() {
  const [scope, setScope] = useState<ExpenseScope>('all')
  const { selectedDate, setSelectedDate, nextMonth, prevMonth } =
    useSessionStore()
  const {
    expenses,
    isLoading: isExpensesLoading,
    isError: isExpensesError,
  } = useExpenseStore((state) => ({
    expenses: state.expenses,
    isLoading: state.isLoading,
    isError: state.isError,
  }))
  const {
    salaryDay,
    advanceDay,
    setSalaryDay,
    setAdvanceDay,
    isLoading: isSettingsLoading,
    isError: isSettingsError,
  } = useSettingsStore((state) => ({
    salaryDay: state.salaryDay,
    advanceDay: state.advanceDay,
    setSalaryDay: state.setSalaryDay,
    setAdvanceDay: state.setAdvanceDay,
    isLoading: state.isLoading,
    isError: state.isError,
  }))

  const [editingField, setEditingField] = useState<'salary' | 'advance' | null>(
    null
  )
  const [editValue, setEditValue] = useState('')
  const [editError, setEditError] = useState<string | null>(null)
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false)

  if (isExpensesLoading || isSettingsLoading) {
    return <CalendarSkeleton />
  }

  const handleStartEdit = (field: 'salary' | 'advance') => {
    // Paydays are unknown while settings failed to load: nothing to edit.
    if (isSettingsError) return
    setEditingField(field)
    setEditValue(String(field === 'salary' ? salaryDay : advanceDay))
    setEditError(null)
  }

  const handleCancelEdit = () => {
    setEditingField(null)
    setEditError(null)
  }

  const parseEditValue = (): number | null => {
    const trimmed = editValue.trim()
    if (!/^\d+$/.test(trimmed)) return null
    const value = Number(trimmed)
    return isValidPaydayDay(value) ? value : null
  }

  const handleSaveEdit = () => {
    if (isSettingsError) return
    const value = parseEditValue()
    if (value === null) {
      setEditError(`Введите день от ${PAYDAY_MIN} до ${PAYDAY_MAX}`)
      return
    }
    if (editingField === 'salary') {
      setSalaryDay(value)
    } else if (editingField === 'advance') {
      setAdvanceDay(value)
    }
    handleCancelEdit()
  }

  const handleBlur = () => {
    // Leaving the field saves a valid value and discards an invalid one;
    // an invalid value is never replaced by a nearby valid day.
    if (parseEditValue() === null) {
      handleCancelEdit()
    } else {
      handleSaveEdit()
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleSaveEdit()
    } else if (e.key === 'Escape') {
      handleCancelEdit()
    }
  }

  // A failed first load has no operations to mark, not an empty month.
  const expenseDates = isExpensesError
    ? new Set<string>()
    : new Set(
        getScopedOperations(expenses, scope).map((expense) => expense.date)
      )

  const days = getCalendarDays(
    selectedDate,
    selectedDate,
    expenseDates,
    isSettingsError ? null : salaryDay,
    isSettingsError ? null : advanceDay
  )

  const monthName = MONTH_NAMES[selectedDate.getMonth()]
  const year = selectedDate.getFullYear()

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      {/* Month Navigation */}
      <div className="flex items-center justify-between">
        <button
          onClick={prevMonth}
          className="min-h-[44px] min-w-[44px] rounded p-2 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 active:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 wide:min-h-0 wide:min-w-0"
          aria-label="Предыдущий месяц"
        >
          <svg
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M15 19l-7-7 7-7"
            />
          </svg>
        </button>
        <button
          onClick={() => setIsMonthPickerOpen(true)}
          className="text-base font-medium text-zinc-100 sm:text-lg hover:text-zinc-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded px-2 py-1 min-h-11 wide:min-h-0"
          aria-label={`Выбрать месяц, ${monthName} ${year}`}
        >
          {monthName} {year}
        </button>
        <button
          onClick={nextMonth}
          className="min-h-[44px] min-w-[44px] rounded p-2 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 active:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 wide:min-h-0 wide:min-w-0"
          aria-label="Следующий месяц"
        >
          <svg
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 5l7 7-7 7"
            />
          </svg>
        </button>
      </div>

      {isExpensesError && (
        <LoadError>
          Не удалось загрузить операции: отметки операций не показаны.
        </LoadError>
      )}
      {isSettingsError && (
        <LoadError>
          Не удалось загрузить настройки: дни зарплаты и аванса не показаны.
        </LoadError>
      )}

      {!isExpensesError && (
        <div
          role="group"
          className="flex flex-wrap gap-2"
          aria-label="Фильтр календаря"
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
      )}

      {/* Weekday Headers */}
      <div className="grid grid-cols-7 gap-1 sm:gap-3">
        {WEEKDAY_HEADERS.map((day, index) => (
          <div
            key={day}
            className={cn(
              'py-1 text-center text-xs font-medium sm:py-2',
              index >= 5 ? 'text-red-400' : 'text-zinc-500'
            )}
          >
            {day}
          </div>
        ))}
      </div>

      {/* Calendar Days */}
      <div className="grid grid-cols-7 gap-1 sm:gap-3">
        {days.map((day, index) => (
          <button
            key={index}
            onClick={() => {
              setSelectedDate(day.date)
              // On phones the journal is a collapsed section below: open it
              // so the tap has a visible effect.
              requestWidgetReveal('EXPENSE_LOG')
            }}
            aria-label={getDayLabel(day)}
            aria-pressed={day.isSelected}
            aria-current={day.isToday ? 'date' : undefined}
            className={cn(
              'relative flex min-h-[48px] items-center justify-center rounded text-sm transition-colors sm:h-14 sm:text-base',
              /* ⚡ Auto-fix: Added background highlight for salary/advance days (Principle: Contrast) */
              day.isSalaryDay &&
                !day.isAdvanceDay &&
                day.isCurrentMonth &&
                !day.isSelected &&
                'bg-emerald-950/30 ring-1 ring-emerald-500/30',
              day.isAdvanceDay &&
                !day.isSalaryDay &&
                day.isCurrentMonth &&
                !day.isSelected &&
                'bg-amber-950/30 ring-1 ring-amber-500/30',
              // Salary and advance on the same day: both colors, not one.
              day.isSalaryDay &&
                day.isAdvanceDay &&
                day.isCurrentMonth &&
                !day.isSelected &&
                'bg-gradient-to-br from-emerald-950/40 to-amber-950/40 ring-1 ring-amber-500/30',
              !day.isCurrentMonth && !day.isWeekend && 'text-zinc-600',
              !day.isCurrentMonth && day.isWeekend && 'text-red-700',
              day.isCurrentMonth && !day.isWeekend && 'text-zinc-300',
              day.isCurrentMonth && day.isWeekend && 'text-red-400',
              day.isToday && !day.isSelected && 'bg-zinc-700 text-zinc-100',
              day.isSelected && 'bg-blue-600 text-white ring-2 ring-blue-400',
              !day.isSelected &&
                !day.isToday &&
                'hover:bg-zinc-800 hover:text-zinc-100',
              /* ⚡ Auto-fix: Added focus-visible state for keyboard accessibility (Principle: Interaction States) */
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-900'
            )}
          >
            {day.day}
            {day.isCurrentMonth && (day.isSalaryDay || day.isAdvanceDay) && (
              <span
                className="absolute right-1 top-1 flex gap-0.5"
                data-testid="payday-dots"
                aria-hidden="true"
              >
                {day.isSalaryDay && (
                  <span className="h-1 w-1 rounded-full bg-emerald-400 sm:h-1.5 sm:w-1.5" />
                )}
                {day.isAdvanceDay && (
                  <span className="h-1 w-1 rounded-full bg-amber-400 sm:h-1.5 sm:w-1.5" />
                )}
              </span>
            )}
            {/* Expense indicator dot */}
            {day.hasExpense && (
              <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-green-400 shadow-sm shadow-green-400/50 sm:bottom-1 sm:h-1.5 sm:w-1.5" />
            )}
          </button>
        ))}
      </div>

      {/* ⚡ Auto-fix: Enhanced legend visibility with larger indicators and better spacing (Principle: Contrast + Repetition) */}
      {/* ⚡ Auto-fix: Enhanced border contrast with zinc-700 (Principle: Contrast) */}
      {!(isExpensesError && isSettingsError) && (
        <div className="flex flex-wrap gap-2 rounded-lg border border-zinc-700 bg-zinc-900/70 shadow-md p-2 text-xs text-zinc-400 sm:gap-4 sm:p-3 sm:text-sm">
          {!isExpensesError && (
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-green-400 shadow-sm shadow-green-400/50" />
              <span>Операция</span>
            </div>
          )}
          {!isSettingsError && (
            <>
              <PaydayLegendItem
                field="salary"
                label="Зарплата"
                inputLabel="День зарплаты"
                day={salaryDay}
                tone="emerald"
                isEditing={editingField === 'salary'}
                editValue={editValue}
                editError={editError}
                onStartEdit={handleStartEdit}
                onChange={(value) => {
                  setEditValue(value)
                  setEditError(null)
                }}
                onBlur={handleBlur}
                onKeyDown={handleKeyDown}
              />
              <PaydayLegendItem
                field="advance"
                label="Аванс"
                inputLabel="День аванса"
                day={advanceDay}
                tone="amber"
                isEditing={editingField === 'advance'}
                editValue={editValue}
                editError={editError}
                onStartEdit={handleStartEdit}
                onChange={(value) => {
                  setEditValue(value)
                  setEditError(null)
                }}
                onBlur={handleBlur}
                onKeyDown={handleKeyDown}
              />
            </>
          )}
        </div>
      )}

      <MonthPickerModal
        isOpen={isMonthPickerOpen}
        currentDate={selectedDate}
        onSelectMonth={(date) => {
          setSelectedDate(date)
          setIsMonthPickerOpen(false)
        }}
        onClose={() => setIsMonthPickerOpen(false)}
      />
    </div>
  )
}

const PAYDAY_TONES = {
  emerald: {
    dot: 'bg-emerald-400 shadow-emerald-400/50 ring-emerald-400/50',
    value: 'text-emerald-400',
    focus: 'focus-visible:ring-emerald-500',
    input: 'ring-emerald-400',
  },
  amber: {
    dot: 'bg-amber-400 shadow-amber-400/50 ring-amber-400/50',
    value: 'text-amber-400',
    focus: 'focus-visible:ring-amber-500',
    input: 'ring-amber-400',
  },
} as const

interface PaydayLegendItemProps {
  field: 'salary' | 'advance'
  label: string
  inputLabel: string
  day: number
  tone: keyof typeof PAYDAY_TONES
  isEditing: boolean
  editValue: string
  editError: string | null
  onStartEdit: (field: 'salary' | 'advance') => void
  onChange: (value: string) => void
  onBlur: () => void
  onKeyDown: (e: React.KeyboardEvent) => void
}

function PaydayLegendItem({
  field,
  label,
  inputLabel,
  day,
  tone,
  isEditing,
  editValue,
  editError,
  onStartEdit,
  onChange,
  onBlur,
  onKeyDown,
}: PaydayLegendItemProps) {
  const colors = PAYDAY_TONES[tone]
  const dot = (
    <span
      className={cn(
        'h-3 w-3 shrink-0 rounded-full shadow-sm ring-1',
        colors.dot
      )}
    />
  )

  if (!isEditing) {
    return (
      <button
        onClick={() => onStartEdit(field)}
        className={cn(
          'flex min-h-11 items-center gap-2 rounded px-2 py-1 transition-colors hover:bg-zinc-800 wide:min-h-0 hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2',
          colors.focus
        )}
      >
        {dot}
        <span>
          {label}:{' '}
          <span className={cn('font-medium', colors.value)}>{day}</span>
        </span>
      </button>
    )
  }

  const hintId = `payday-${field}-hint`
  const errorId = `payday-${field}-error`

  return (
    <div className="flex flex-col gap-1 rounded px-2 py-1">
      <div className="flex items-center gap-2">
        {dot}
        <span>{label}:</span>
        <input
          type="number"
          inputMode="numeric"
          value={editValue}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          min={PAYDAY_MIN}
          max={PAYDAY_MAX}
          autoFocus
          aria-label={inputLabel}
          aria-invalid={editError !== null}
          aria-describedby={editError ? `${hintId} ${errorId}` : hintId}
          className={cn(
            'w-14 rounded bg-zinc-800 px-2 py-0.5 text-zinc-100 outline-none ring-2',
            editError ? 'ring-red-500' : colors.input
          )}
        />
      </div>
      <span id={hintId} className="text-xs text-zinc-500">
        День {PAYDAY_MIN}–{PAYDAY_MAX} · Enter — сохранить, Esc — отмена
      </span>
      {editError && (
        <span id={errorId} role="alert" className="text-xs text-red-400">
          {editError}
        </span>
      )}
    </div>
  )
}
