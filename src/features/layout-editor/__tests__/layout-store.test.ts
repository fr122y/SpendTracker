import { wrap } from '@reatom/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'

import {
  useLayoutStore,
  resetLayoutStore,
  resizeColumnPair,
  moveWidgetToColumn,
  DEFAULT_LAYOUT,
  MIN_COLUMN_WIDTH,
} from '../model/queries'

import type { LayoutConfig } from '@/shared/types'

let layoutConfig = DEFAULT_LAYOUT

jest.mock('@/shared/api', () => ({
  queryKeys: { layout: { all: ['layout'] } },
  getLayoutConfig: jest.fn(async () => layoutConfig),
  updateLayoutConfig: jest.fn(async (nextLayout: typeof layoutConfig) => {
    layoutConfig = nextLayout
  }),
}))

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children)
  }
}

describe('useLayoutStore', () => {
  beforeEach(() => {
    layoutConfig = DEFAULT_LAYOUT
    wrap(resetLayoutStore)()
  })

  it('should have default layout config', async () => {
    const { result } = renderHook(() => useLayoutStore(), {
      wrapper: createWrapper(),
    })

    await waitFor(() => {
      expect(result.current.layoutConfig.columns).toHaveLength(3)
      expect(result.current.isEditMode).toBe(false)
    })
  })

  it('should toggle edit mode', async () => {
    const { result } = renderHook(() => useLayoutStore(), {
      wrapper: createWrapper(),
    })

    act(() => {
      result.current.toggleEditMode()
    })

    await waitFor(() => {
      expect(result.current.isEditMode).toBe(true)
    })

    act(() => {
      result.current.toggleEditMode()
    })

    await waitFor(() => {
      expect(result.current.isEditMode).toBe(false)
    })
  })

  it('should move widget between columns', async () => {
    const { result } = renderHook(() => useLayoutStore(), {
      wrapper: createWrapper(),
    })

    act(() => {
      result.current.moveWidget('CALENDAR', 'col-1', 'col-2')
    })

    await waitFor(() => {
      expect(result.current.layoutConfig.columns[0].widgets).not.toContain(
        'CALENDAR'
      )
      expect(result.current.layoutConfig.columns[1].widgets).toContain(
        'CALENDAR'
      )
    })
  })

  it('moves the divider between a column and its right neighbour', async () => {
    const { result } = renderHook(() => useLayoutStore(), {
      wrapper: createWrapper(),
    })
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    act(() => {
      result.current.resizeColumn('col-1', 10)
    })

    await waitFor(() => {
      expect(
        result.current.layoutConfig.columns.map((column) => column.width)
      ).toEqual([43, 23, 34])
    })
  })

  it('stops shrinking a column at the minimum width', async () => {
    const { result } = renderHook(() => useLayoutStore(), {
      wrapper: createWrapper(),
    })
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    act(() => {
      result.current.resizeColumn('col-1', -50)
    })

    await waitFor(() => {
      expect(
        result.current.layoutConfig.columns.map((column) => column.width)
      ).toEqual([MIN_COLUMN_WIDTH, 51, 34])
    })
  })

  it('stops growing a column when its neighbour reaches the minimum width', async () => {
    const { result } = renderHook(() => useLayoutStore(), {
      wrapper: createWrapper(),
    })
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    act(() => {
      result.current.resizeColumn('col-2', 150)
    })

    await waitFor(() => {
      expect(
        result.current.layoutConfig.columns.map((column) => column.width)
      ).toEqual([33, 52, MIN_COLUMN_WIDTH])
    })
  })

  it('drops a widget from another column at the highlighted index', async () => {
    const { result } = renderHook(() => useLayoutStore(), {
      wrapper: createWrapper(),
    })
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    act(() => {
      result.current.moveWidget('CALENDAR', 'col-1', 'col-2', 1)
    })

    await waitFor(() => {
      expect(result.current.layoutConfig.columns[0].widgets).toEqual([
        'EXPENSE_LOG',
        'CATEGORIES',
      ])
      expect(result.current.layoutConfig.columns[1].widgets).toEqual([
        'ANALYSIS',
        'CALENDAR',
        'DYNAMICS',
        'PROJECTS',
      ])
    })
  })

  it('should move widget within same column', async () => {
    const { result } = renderHook(() => useLayoutStore(), {
      wrapper: createWrapper(),
    })

    act(() => {
      result.current.moveWidgetInColumn('col-1', 0, 1)
    })

    await waitFor(() => {
      expect(result.current.layoutConfig.columns[0].widgets).toEqual([
        'EXPENSE_LOG',
        'CALENDAR',
        'CATEGORIES',
      ])
    })
  })

  it('hides a widget, keeps it hidden on move, and shows it again', async () => {
    const { result } = renderHook(() => useLayoutStore(), {
      wrapper: createWrapper(),
    })
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    act(() => {
      result.current.hideWidget('DYNAMICS')
    })
    await waitFor(() => {
      expect(result.current.layoutConfig.hidden).toEqual(['DYNAMICS'])
      expect(result.current.layoutConfig.columns[1].widgets).toEqual([
        'ANALYSIS',
        'PROJECTS',
      ])
    })

    act(() => {
      result.current.moveWidgetInColumn('col-1', 0, 1)
    })
    await waitFor(() => {
      expect(result.current.layoutConfig.columns[0].widgets[0]).toBe(
        'EXPENSE_LOG'
      )
    })
    expect(result.current.layoutConfig.hidden).toEqual(['DYNAMICS'])

    act(() => {
      result.current.showWidget('DYNAMICS')
    })
    await waitFor(() => {
      expect(result.current.layoutConfig.hidden).toBeUndefined()
      expect(result.current.layoutConfig.columns[1].widgets).toEqual([
        'ANALYSIS',
        'DYNAMICS',
        'PROJECTS',
      ])
    })
  })

  it('resets the layout to the default with every widget visible', async () => {
    layoutConfig = {
      columns: [
        { id: 'col-1', width: 60, widgets: ['CALENDAR'] },
        { id: 'col-2', width: 40, widgets: [] },
      ],
      hidden: ['ANALYSIS'],
    }
    const { result } = renderHook(() => useLayoutStore(), {
      wrapper: createWrapper(),
    })
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    act(() => {
      result.current.resetLayout()
    })
    await waitFor(() => {
      expect(result.current.layoutConfig).toEqual(DEFAULT_LAYOUT)
    })
  })
})

describe('resizeColumnPair', () => {
  const layout: LayoutConfig = {
    columns: [
      { id: 'col-1', width: 40, widgets: ['CALENDAR'] },
      { id: 'col-2', width: 35, widgets: ['ANALYSIS'] },
      { id: 'col-3', width: 25, widgets: ['SAVINGS'] },
    ],
  }

  const widths = (config: LayoutConfig) =>
    config.columns.map((column) => column.width)
  const total = (config: LayoutConfig) =>
    widths(config).reduce((sum, width) => sum + width, 0)

  it('keeps the total width for any drag distance', () => {
    for (const delta of [-500, -30, -7.5, 0.25, 12, 80, 500]) {
      const next = resizeColumnPair(layout, 'col-2', delta)
      expect(total(next)).toBeCloseTo(100, 10)
      expect(next.columns[0].width).toBe(40)
      for (const width of widths(next)) {
        expect(width).toBeGreaterThanOrEqual(MIN_COLUMN_WIDTH)
      }
    }
  })

  it('keeps widths in hundredths so repeated pixel drags do not drift', () => {
    const pixel = 100 / 1187
    let next: LayoutConfig = {
      columns: [
        { id: 'col-1', width: 33, widgets: [] },
        { id: 'col-2', width: 33, widgets: [] },
        { id: 'col-3', width: 34, widgets: [] },
      ],
    }

    for (let step = 0; step < 2000; step += 1) {
      const columnId = step % 2 === 0 ? 'col-1' : 'col-2'
      const delta = (step % 3 === 0 ? -1 : 1) * pixel * ((step % 7) + 1)
      next = resizeColumnPair(next, columnId, delta)
    }

    for (const width of widths(next)) {
      expect(width).toBe(Number(width.toFixed(2)))
      expect(width).toBeGreaterThanOrEqual(MIN_COLUMN_WIDTH)
    }
    expect(Number(total(next).toFixed(2))).toBe(100)
    expect(Math.abs(total(next) - 100)).toBeLessThan(1e-9)
  })

  it('returns the same layout when nothing changes', () => {
    expect(resizeColumnPair(layout, 'col-2', 0)).toBe(layout)
    expect(resizeColumnPair(layout, 'col-2', 0.004)).toBe(layout)
    expect(resizeColumnPair(layout, 'col-3', 10)).toBe(layout)
    expect(resizeColumnPair(layout, 'missing', 10)).toBe(layout)
  })

  it('does not narrow a saved column that is already under the minimum', () => {
    const legacy: LayoutConfig = {
      columns: [
        { id: 'col-1', width: 10, widgets: [] },
        { id: 'col-2', width: 90, widgets: [] },
      ],
    }

    expect(resizeColumnPair(legacy, 'col-1', -5)).toBe(legacy)
    expect(widths(resizeColumnPair(legacy, 'col-1', 20))).toEqual([30, 70])
  })
})

describe('moveWidgetToColumn', () => {
  const layout: LayoutConfig = {
    columns: [
      { id: 'col-1', width: 50, widgets: ['CALENDAR', 'EXPENSE_LOG'] },
      { id: 'col-2', width: 50, widgets: ['ANALYSIS', 'DYNAMICS'] },
    ],
    hidden: ['SAVINGS'],
  }

  it('inserts the widget before the highlighted widget', () => {
    const next = moveWidgetToColumn(layout, 'EXPENSE_LOG', 'col-1', 'col-2', 0)

    expect(next.columns[0].widgets).toEqual(['CALENDAR'])
    expect(next.columns[1].widgets).toEqual([
      'EXPENSE_LOG',
      'ANALYSIS',
      'DYNAMICS',
    ])
    expect(next.hidden).toEqual(['SAVINGS'])
  })

  it('appends the widget at the end drop zone or without an index', () => {
    expect(
      moveWidgetToColumn(layout, 'CALENDAR', 'col-1', 'col-2', 2).columns[1]
        .widgets
    ).toEqual(['ANALYSIS', 'DYNAMICS', 'CALENDAR'])
    expect(
      moveWidgetToColumn(layout, 'CALENDAR', 'col-1', 'col-2').columns[1]
        .widgets
    ).toEqual(['ANALYSIS', 'DYNAMICS', 'CALENDAR'])
  })
})
