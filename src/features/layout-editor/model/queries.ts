'use client'

import { wrap } from '@reatom/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { getLayoutConfig, queryKeys, updateLayoutConfig } from '@/shared/api'
import {
  DEFAULT_LAYOUT as SHARED_DEFAULT_LAYOUT,
  hideWidget as hideWidgetInLayout,
  resetLayout as createDefaultLayout,
  showWidget as showWidgetInLayout,
} from '@/shared/lib'

import { resetEditMode, useEditMode } from './edit-mode-store'

import type { LayoutConfig, WidgetId } from '@/shared/types'

export const DEFAULT_LAYOUT = SHARED_DEFAULT_LAYOUT

/** A divider drag never makes a column narrower than this, in percent. */
export const MIN_COLUMN_WIDTH = 15

/**
 * Rounds a width in percent to hundredths, so pixel-sized drags cannot pile
 * up floating-point error in the saved widths.
 */
function toHundredths(value: number): number {
  return Math.round(value * 100) / 100
}

/**
 * Moves the divider to the right of `columnId` by `deltaPercent`: the column
 * and its right neighbour change by the same amount in opposite directions,
 * so the total width stays the same. The step and both new widths are kept in
 * hundredths of a percent. Neither of the two goes below `MIN_COLUMN_WIDTH`;
 * a saved column already below it is left as it is and can only grow.
 * Returns the same object when nothing changes.
 */
export function resizeColumnPair(
  layout: LayoutConfig,
  columnId: string,
  deltaPercent: number
): LayoutConfig {
  const index = layout.columns.findIndex((column) => column.id === columnId)
  const left = layout.columns[index]
  const right = layout.columns[index + 1]
  if (index < 0 || !right || !Number.isFinite(deltaPercent)) return layout

  const lowest = Math.min(0, MIN_COLUMN_WIDTH - left.width)
  const highest = Math.max(0, right.width - MIN_COLUMN_WIDTH)
  const delta = Math.min(highest, Math.max(lowest, toHundredths(deltaPercent)))
  if (delta === 0) return layout

  const columns = layout.columns.map((column, columnIndex) => {
    if (columnIndex === index) {
      return { ...column, width: toHundredths(left.width + delta) }
    }
    if (columnIndex === index + 1) {
      return { ...column, width: toHundredths(right.width - delta) }
    }
    return column
  })

  return { ...layout, columns }
}

/**
 * Moves a widget to another column and inserts it at `toIndex` of that
 * column, which is the highlighted drop position. Without an index, or with
 * the end drop zone index, the widget goes to the end.
 */
export function moveWidgetToColumn(
  layout: LayoutConfig,
  widgetId: WidgetId,
  fromColumnId: string,
  toColumnId: string,
  toIndex?: number
): LayoutConfig {
  const columns = layout.columns.map((column) => {
    if (column.id === fromColumnId) {
      return {
        ...column,
        widgets: column.widgets.filter((widget) => widget !== widgetId),
      }
    }

    if (column.id === toColumnId) {
      const widgets = [...column.widgets]
      widgets.splice(toIndex ?? widgets.length, 0, widgetId)
      return { ...column, widgets }
    }

    return column
  })

  return { ...layout, columns }
}

export function useLayoutConfig() {
  return useQuery({
    queryKey: queryKeys.layout.all,
    queryFn: getLayoutConfig,
  })
}

export function useUpdateLayout() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (config: LayoutConfig) => updateLayoutConfig(config),
    onMutate: async (newConfig) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.layout.all })
      const previous = queryClient.getQueryData<LayoutConfig>(
        queryKeys.layout.all
      )
      queryClient.setQueryData(queryKeys.layout.all, newConfig)
      return { previous }
    },
    onError: (_error, _newConfig, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.layout.all, context.previous)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.layout.all })
    },
  })
}

interface LayoutState {
  layoutConfig: LayoutConfig
  isLoading: boolean
  isEditMode: boolean
  toggleEditMode: () => void
  moveWidget: (
    widgetId: WidgetId,
    fromColumnId: string,
    toColumnId: string,
    toIndex?: number
  ) => void
  moveWidgetInColumn: (
    columnId: string,
    fromIndex: number,
    toIndex: number
  ) => void
  /** Moves the divider to the right of the column; see `resizeColumnPair`. */
  resizeColumn: (columnId: string, deltaPercent: number) => void
  hideWidget: (widgetId: WidgetId) => void
  showWidget: (widgetId: WidgetId) => void
  resetLayout: () => void
}

export function useLayoutStore(): LayoutState
export function useLayoutStore<T>(selector: (state: LayoutState) => T): T
export function useLayoutStore<T>(selector?: (state: LayoutState) => T) {
  const { data: layoutConfig = DEFAULT_LAYOUT, isLoading } = useLayoutConfig()
  const updateLayout = useUpdateLayout()
  const { isEditMode, toggleEditMode } = useEditMode()

  const moveWidget = (
    widgetId: WidgetId,
    fromColumnId: string,
    toColumnId: string,
    toIndex?: number
  ) => {
    updateLayout.mutate(
      moveWidgetToColumn(
        layoutConfig,
        widgetId,
        fromColumnId,
        toColumnId,
        toIndex
      )
    )
  }

  const moveWidgetInColumn = (
    columnId: string,
    fromIndex: number,
    toIndex: number
  ) => {
    const newColumns = layoutConfig.columns.map((column) => {
      if (column.id !== columnId) {
        return column
      }

      const newWidgets = [...column.widgets]
      const [removed] = newWidgets.splice(fromIndex, 1)
      newWidgets.splice(toIndex, 0, removed)

      return { ...column, widgets: newWidgets }
    })

    updateLayout.mutate({ ...layoutConfig, columns: newColumns })
  }

  const resizeColumn = (columnId: string, deltaPercent: number) => {
    const next = resizeColumnPair(layoutConfig, columnId, deltaPercent)
    if (next !== layoutConfig) updateLayout.mutate(next)
  }

  const hideWidget = (widgetId: WidgetId) => {
    const next = hideWidgetInLayout(layoutConfig, widgetId)
    if (next !== layoutConfig) updateLayout.mutate(next)
  }

  const showWidget = (widgetId: WidgetId) => {
    const next = showWidgetInLayout(layoutConfig, widgetId)
    if (next !== layoutConfig) updateLayout.mutate(next)
  }

  const resetLayout = () => {
    updateLayout.mutate(createDefaultLayout())
  }

  const state: LayoutState = {
    layoutConfig,
    isLoading,
    isEditMode,
    toggleEditMode,
    moveWidget,
    moveWidgetInColumn,
    resizeColumn,
    hideWidget,
    showWidget,
    resetLayout,
  }

  if (selector) {
    return selector(state)
  }

  return state
}

export function resetLayoutStore() {
  // Backward-compat helper for tests that previously reset local state.
  wrap(resetEditMode)()
}
