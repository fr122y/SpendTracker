'use client'

import { useRef, useState, type KeyboardEvent } from 'react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  ReferenceLine,
  ReferenceArea,
  Rectangle,
  type RectangleProps,
} from 'recharts'

import { useExpenseStore } from '@/entities/expense'
import { useSessionStore } from '@/entities/session'
import { type ExpenseScope, formatMoney } from '@/shared/lib'
import { Button, LoadError } from '@/shared/ui'

import { DailySpendingChartSkeleton } from './daily-spending-chart-skeleton'
import {
  getDailySpendingData,
  getWeekendSpans,
  type DailyData,
} from '../lib/daily-spending-data'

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

const SCOPE_OPTIONS: Array<{ value: ExpenseScope; label: string }> = [
  { value: 'all', label: 'Все' },
  { value: 'personal', label: 'Личные' },
  { value: 'shared', label: 'Общие' },
]

type StackedBarKey = 'personalAmount' | 'sharedAmount' | 'projectAmount'
type BarRadius = [number, number, number, number]

// Bottom to top, the order the bars are declared in the stack.
const STACK_ORDER: StackedBarKey[] = [
  'personalAmount',
  'sharedAmount',
  'projectAmount',
]
const TOP_RADIUS: BarRadius = [4, 4, 0, 0]
const FLAT_RADIUS: BarRadius = [0, 0, 0, 0]

/**
 * Only the highest non-empty segment of a day's stack gets rounded top
 * corners; a rounded segment under another one would show a notch.
 */
export function getStackedBarRadius(
  day: Pick<DailyData, StackedBarKey>,
  key: StackedBarKey
): BarRadius {
  if (!(day[key] > 0)) return FLAT_RADIUS
  const higherKeys = STACK_ORDER.slice(STACK_ORDER.indexOf(key) + 1)
  return higherKeys.some((higherKey) => day[higherKey] > 0)
    ? FLAT_RADIUS
    : TOP_RADIUS
}

function stackedBarShape(key: StackedBarKey) {
  // Recharts passes the bar geometry, its Cell props and the day as `payload`.
  return function StackedBarShape(props: unknown) {
    const { payload, ...rectangleProps } = props as RectangleProps & {
      payload?: DailyData
    }
    return (
      <Rectangle
        {...rectangleProps}
        radius={payload ? getStackedBarRadius(payload, key) : FLAT_RADIUS}
      />
    )
  }
}

const STACKED_BAR_SHAPES: Record<
  StackedBarKey,
  ReturnType<typeof stackedBarShape>
> = {
  personalAmount: stackedBarShape('personalAmount'),
  sharedAmount: stackedBarShape('sharedAmount'),
  projectAmount: stackedBarShape('projectAmount'),
}

interface CustomTooltipProps {
  scope: ExpenseScope
  active?: boolean
  payload?: Array<{ value: number; dataKey: string; payload: DailyData }>
}

function CustomTooltip({ active, payload, scope }: CustomTooltipProps) {
  if (active && payload && payload.length) {
    const data = payload[0].payload
    return (
      <div className="rounded bg-zinc-800 px-3 py-2 text-sm shadow-lg">
        <p className="text-zinc-400">
          {data.weekdayLabel}, день {data.day}
        </p>
        <p className="font-semibold text-zinc-100">
          Всего: {formatMoney(data.amount)}
        </p>
        {(scope === 'all' || scope === 'personal') && (
          <p className="text-emerald-400">
            Личные: {formatMoney(data.personalAmount)}
          </p>
        )}
        {(scope === 'all' || scope === 'shared') && (
          <p className="text-amber-400">
            Общие: {formatMoney(data.sharedAmount)}
          </p>
        )}
        {(scope === 'all' || scope === 'personal') && (
          <p className="text-sky-400">
            Проекты: {formatMoney(data.projectAmount)}
          </p>
        )}
      </div>
    )
  }
  return null
}

export function DailySpendingChart() {
  const [scope, setScope] = useState<ExpenseScope>('all')
  // Day under the tooltip cursor, moved by the pointer or the arrow keys.
  const activeDayRef = useRef<number | null>(null)
  const { selectedDate, setSelectedDate } = useSessionStore()
  const { expenses, isLoading, isError } = useExpenseStore((state) => ({
    expenses: state.expenses,
    isLoading: state.isLoading,
    isError: state.isError,
  }))

  if (isLoading) {
    return <DailySpendingChartSkeleton />
  }

  if (isError) {
    return <LoadError>Не удалось загрузить операции для графика.</LoadError>
  }

  const data = getDailySpendingData(expenses, selectedDate, scope)
  const weekStartDays = data.filter(
    (entry) => entry.isWeekStart && entry.day !== 1
  )
  const weekendSpans = getWeekendSpans(data)
  const lastDay = data[data.length - 1]?.day
  const axisTicks = data
    .filter(
      (entry) => entry.day === 1 || entry.day === lastDay || entry.isWeekStart
    )
    .map((entry) => entry.day)
  const xAxisDomain = [0.5, (lastDay ?? 1) + 0.5]
  const selectedDay = selectedDate.getDate()

  const monthName = MONTH_NAMES[selectedDate.getMonth()]
  const year = selectedDate.getFullYear()

  const totalMonthly = data.reduce((sum, d) => sum + d.amount, 0)
  const personalTotal = data.reduce((sum, d) => sum + d.personalAmount, 0)
  const sharedTotal = data.reduce((sum, d) => sum + d.sharedAmount, 0)
  const projectTotal = data.reduce((sum, d) => sum + d.projectAmount, 0)

  const handleBarClick = (data: DailyData) => {
    setSelectedDate(data.date)
  }

  const handleChartKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter') return
    const entry = data.find((item) => item.day === activeDayRef.current)
    if (!entry) return
    event.preventDefault()
    handleBarClick(entry)
  }

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      {/* Header */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-medium text-zinc-100 sm:text-lg">
            Динамика за {monthName} {year}
          </h2>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs sm:text-sm">
            {(scope === 'all' || scope === 'personal') && (
              <span
                className="text-emerald-400"
                data-testid="dynamics-header-personal"
              >
                Личные: {formatMoney(personalTotal)}
              </span>
            )}
            {(scope === 'all' || scope === 'shared') && (
              <span
                className="text-amber-400"
                data-testid="dynamics-header-shared"
              >
                Общие: {formatMoney(sharedTotal)}
              </span>
            )}
            {(scope === 'all' || scope === 'personal') && (
              <span
                className="text-sky-400"
                data-testid="dynamics-header-project"
              >
                Проекты: {formatMoney(projectTotal)}
              </span>
            )}
          </div>
        </div>
        <span
          className="text-base font-semibold text-emerald-400 sm:text-lg"
          data-testid="dynamics-header-total"
        >
          {formatMoney(totalMonthly)}
        </span>
      </div>

      <div
        role="group"
        className="flex flex-wrap gap-2"
        aria-label="Фильтр динамики"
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

      {/* Chart */}
      <div>
        {/* Enter bubbles up from the chart surface, which owns the arrow keys. */}
        <div className="h-52 sm:h-64" onKeyDown={handleChartKeyDown}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              margin={{ top: 10, right: 10, left: 10, bottom: 8 }}
              accessibilityLayer
              title="График расходов по дням"
              desc="Стрелки влево и вправо переходят по дням, Enter выбирает день"
              onMouseMove={(state) => {
                const day = Number(state?.activeLabel)
                activeDayRef.current =
                  state?.isTooltipActive && Number.isFinite(day) ? day : null
              }}
              onMouseLeave={() => {
                activeDayRef.current = null
              }}
            >
              <XAxis
                type="number"
                dataKey="day"
                domain={xAxisDomain}
                ticks={axisTicks}
                tick={{ fill: '#71717a', fontSize: 10 }}
                tickMargin={8}
                axisLine={{ stroke: '#3f3f46' }}
                tickLine={false}
                interval={0}
                height={24}
              />
              <YAxis
                tick={{ fill: '#71717a', fontSize: 10 }}
                axisLine={{ stroke: '#3f3f46' }}
                tickLine={{ stroke: '#3f3f46' }}
                tickFormatter={(value) => `${(value / 1000).toFixed(0)}k`}
                width={35}
              />
              <Tooltip
                content={<CustomTooltip scope={scope} />}
                cursor={{ fill: '#27272a' }}
              />
              {weekendSpans.map((span) => (
                <ReferenceArea
                  key={`weekend-${span.id}`}
                  x1={span.startDay - 0.5}
                  x2={span.endDay + 0.5}
                  fill="#3f3f46"
                  fillOpacity={0.18}
                  strokeOpacity={0}
                  ifOverflow="hidden"
                  data-testid="dynamics-weekend-area"
                />
              ))}
              {weekStartDays.map((entry) => (
                <ReferenceLine
                  key={`week-start-${entry.day}`}
                  x={entry.day - 0.5}
                  stroke="#52525b"
                  strokeDasharray="3 3"
                  strokeOpacity={0.7}
                  data-testid="dynamics-week-start"
                />
              ))}
              <Bar
                dataKey="personalAmount"
                stackId="daily-total"
                shape={STACKED_BAR_SHAPES.personalAmount}
                onClick={(data) => handleBarClick(data)}
                style={{ cursor: 'pointer' }}
              >
                {data.map((entry, index) => {
                  const isSelected = entry.day === selectedDay
                  return (
                    <Cell
                      key={`personal-cell-${index}`}
                      fill={isSelected ? '#34d399' : '#10b981'}
                      opacity={entry.personalAmount > 0 ? 1 : 0.2}
                    />
                  )
                })}
              </Bar>
              <Bar
                dataKey="sharedAmount"
                stackId="daily-total"
                shape={STACKED_BAR_SHAPES.sharedAmount}
                onClick={(data) => handleBarClick(data)}
                style={{ cursor: 'pointer' }}
              >
                {data.map((entry, index) => {
                  const isSelected = entry.day === selectedDay
                  return (
                    <Cell
                      key={`shared-cell-${index}`}
                      fill={isSelected ? '#fbbf24' : '#f59e0b'}
                      opacity={entry.sharedAmount > 0 ? 1 : 0.2}
                    />
                  )
                })}
              </Bar>
              <Bar
                dataKey="projectAmount"
                stackId="daily-total"
                shape={STACKED_BAR_SHAPES.projectAmount}
                onClick={(data) => handleBarClick(data)}
                style={{ cursor: 'pointer' }}
              >
                {data.map((entry, index) => {
                  const isSelected = entry.day === selectedDay
                  return (
                    <Cell
                      key={`project-cell-${index}`}
                      fill={isSelected ? '#38bdf8' : '#0ea5e9'}
                      opacity={entry.projectAmount > 0 ? 1 : 0.2}
                    />
                  )
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}
