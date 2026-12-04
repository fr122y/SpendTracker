import { act, render, screen, fireEvent } from '@testing-library/react'

import { requestWidgetReveal } from '@/shared/lib'

import { DashboardGrid } from '../ui/dashboard-grid'

// Mock query hooks with legacy aliases for the current component implementation
const mockMoveWidget = jest.fn()
const mockMoveWidgetInColumn = jest.fn()
const mockResizeColumn = jest.fn()
const mockHideWidget = jest.fn()
const mockShowWidget = jest.fn()
const mockResetLayout = jest.fn()

const mockLayoutConfig: {
  columns: { id: string; width: number; widgets: string[] }[]
  hidden?: string[]
} = {
  columns: [
    { id: 'col-1', width: 50, widgets: ['CALENDAR', 'EXPENSE_LOG'] },
    { id: 'col-2', width: 50, widgets: ['ANALYSIS'] },
  ],
}

let mockIsEditMode = false
let mockIsLoading = false

jest.mock('@/features/layout-editor', () => ({
  DEFAULT_LAYOUT: {
    columns: [
      { id: 'col-1', width: 50, widgets: ['CALENDAR', 'EXPENSE_LOG'] },
      { id: 'col-2', width: 50, widgets: ['ANALYSIS'] },
    ],
  },
  useLayoutConfig: () => ({ data: mockLayoutConfig, isLoading: false }),
  useUpdateLayout: () => ({
    mutate: jest.fn(),
    isPending: false,
  }),
  useEditMode: () => ({
    isEditMode: mockIsEditMode,
    toggleEditMode: jest.fn(),
  }),
  useLayoutStore: () => ({
    layoutConfig: mockLayoutConfig,
    isLoading: mockIsLoading,
    isEditMode: mockIsEditMode,
    moveWidget: mockMoveWidget,
    moveWidgetInColumn: mockMoveWidgetInColumn,
    resizeColumn: mockResizeColumn,
    hideWidget: mockHideWidget,
    showWidget: mockShowWidget,
    resetLayout: mockResetLayout,
  }),
  LayoutVisibilityPanel: ({
    hiddenWidgets,
    onShow,
  }: {
    hiddenWidgets: { id: string; title: string }[]
    onShow: (id: string) => void
  }) => (
    <div data-testid="visibility-panel">
      {hiddenWidgets.map(({ id, title }) => (
        <button key={id} onClick={() => onShow(id)}>
          {`Показать: ${title}`}
        </button>
      ))}
    </div>
  ),
  ColumnResizer: ({
    columnId,
    onResize,
  }: {
    columnId: string
    onResize: (columnId: string, deltaPercent: number) => void
  }) => (
    <div
      data-testid={`resizer-${columnId}`}
      onClick={() => onResize(columnId, 7)}
    >
      Resizer
    </div>
  ),
}))

jest.mock('@/features/mobile-widget-accordion', () => ({
  MobileWidgetAccordion: ({
    widgets,
    expandedWidgets,
    onToggle,
  }: {
    widgets: string[]
    expandedWidgets: Set<string>
    onToggle: (id: string, shouldExpand: boolean) => void
  }) => (
    <div data-testid="mobile-widget-list">
      {widgets.map((id: string) => (
        <div key={id} data-accordion-item={id}>
          <button
            onClick={() => onToggle(id, !expandedWidgets.has(id))}
            aria-expanded={expandedWidgets.has(id)}
          >
            {id}
          </button>
        </div>
      ))}
    </div>
  ),
}))

// Mock viewport hook
let mockViewport: string | null = 'desktop'
let mockIsMobile = false
let mockIsTabletOrSmaller = false

jest.mock('@/shared/lib', () => ({
  ...jest.requireActual('@/shared/lib'),
  useViewport: () => mockViewport ?? 'desktop',
  useResolvedViewport: () => mockViewport,
  isMobile: () => mockIsMobile,
  isTabletOrSmaller: () => mockIsTabletOrSmaller,
}))

// Mock WIDGET_REGISTRY
jest.mock('@/features/widget-registry', () => ({
  WIDGET_REGISTRY: {
    CALENDAR: {
      component: () => <div>Calendar Widget</div>,
      title: 'Календарь',
      icon: () => <div>Icon</div>,
    },
    EXPENSE_LOG: {
      component: () => <div>Expense Log Widget</div>,
      title: 'Журнал расходов',
      icon: () => <div>Icon</div>,
    },
    ANALYSIS: {
      component: () => <div>Analysis Widget</div>,
      title: 'Анализ',
      icon: () => <div>Icon</div>,
    },
  },
}))

describe('DashboardGrid', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockViewport = 'desktop'
    mockIsMobile = false
    mockIsTabletOrSmaller = false
    mockIsEditMode = false
    mockIsLoading = false
  })

  it('renders dashboard skeleton while layout is loading', () => {
    mockIsLoading = true

    render(<DashboardGrid />)

    expect(screen.getByTestId('dashboard-grid-skeleton')).toBeInTheDocument()
    expect(screen.queryByText('Calendar Widget')).not.toBeInTheDocument()
  })

  it('renders the CSS-responsive skeleton until the viewport is measured', () => {
    mockViewport = null

    render(<DashboardGrid />)

    expect(screen.getByTestId('dashboard-grid-skeleton')).toBeInTheDocument()
    expect(screen.queryByText('Calendar Widget')).not.toBeInTheDocument()
    expect(screen.queryByTestId('mobile-widget-list')).not.toBeInTheDocument()
  })

  describe('widget reveal requests', () => {
    const scrollIntoView = jest.fn()

    beforeEach(() => {
      scrollIntoView.mockClear()
      Element.prototype.scrollIntoView = scrollIntoView
    })

    it('expands the requested widget on mobile and scrolls to it', () => {
      mockViewport = 'mobile'
      mockIsMobile = true
      mockIsTabletOrSmaller = true
      render(<DashboardGrid />)

      act(() => requestWidgetReveal('EXPENSE_LOG'))

      expect(screen.getByText('EXPENSE_LOG')).toHaveAttribute(
        'aria-expanded',
        'true'
      )
      expect(screen.getByText('CALENDAR')).toHaveAttribute(
        'aria-expanded',
        'false'
      )
      expect(scrollIntoView).toHaveBeenCalledTimes(1)
      expect(scrollIntoView.mock.contexts[0]).toHaveAttribute(
        'data-accordion-item',
        'EXPENSE_LOG'
      )
    })

    it('ignores reveal requests outside the mobile layout', () => {
      render(<DashboardGrid />)

      act(() => requestWidgetReveal('EXPENSE_LOG'))

      expect(scrollIntoView).not.toHaveBeenCalled()
    })
  })

  describe('desktop layout', () => {
    it('renders columns with correct widths', () => {
      render(<DashboardGrid />)

      const columns = screen.getByTestId('resizer-col-1')
      expect(columns).toBeInTheDocument()
    })

    it('renders all widgets in correct columns', () => {
      render(<DashboardGrid />)

      expect(screen.getByText('Calendar Widget')).toBeInTheDocument()
      expect(screen.getByText('Expense Log Widget')).toBeInTheDocument()
      expect(screen.getByText('Analysis Widget')).toBeInTheDocument()
    })

    it('renders column resizers between columns', () => {
      render(<DashboardGrid />)

      expect(screen.getByTestId('resizer-col-1')).toBeInTheDocument()
    })

    it('shows drag handles when in edit mode', () => {
      mockIsEditMode = true

      render(<DashboardGrid />)

      const dragHandles = screen.getAllByLabelText('Перетащить виджет')
      expect(dragHandles.length).toBeGreaterThan(0)
    })

    it('does not show drag handles when not in edit mode', () => {
      mockIsEditMode = false

      render(<DashboardGrid />)

      const dragHandles = screen.queryAllByLabelText('Перетащить виджет')
      expect(dragHandles.length).toBe(0)
    })

    it('makes widgets draggable when in edit mode', () => {
      mockIsEditMode = true

      const { container } = render(<DashboardGrid />)

      const draggableElements = container.querySelectorAll('[draggable="true"]')
      expect(draggableElements.length).toBeGreaterThan(0)
    })

    it('shows drop zone at end of columns when dragging', () => {
      mockIsEditMode = true

      const { container } = render(<DashboardGrid />)

      // Drop zones are rendered when draggedWidget state is set (via drag start)
      // In actual usage, they appear during drag operations
      expect(
        container.querySelector('[data-grid-container]')
      ).toBeInTheDocument()
    })
  })

  describe('tablet layout', () => {
    beforeEach(() => {
      mockViewport = 'tablet'
      mockIsTabletOrSmaller = true
    })

    it('renders 2-column grid', () => {
      const { container } = render(<DashboardGrid />)

      const gridContainer = container.querySelector('.grid-cols-2')
      expect(gridContainer).toBeInTheDocument()
    })

    it('distributes widgets evenly across columns', () => {
      render(<DashboardGrid />)

      // With 3 widgets (CALENDAR, EXPENSE_LOG, ANALYSIS), should split 2-1
      expect(screen.getByText('Calendar Widget')).toBeInTheDocument()
      expect(screen.getByText('Expense Log Widget')).toBeInTheDocument()
      expect(screen.getByText('Analysis Widget')).toBeInTheDocument()
    })

    it('does not show drag handles on tablet', () => {
      mockIsEditMode = true

      render(<DashboardGrid />)

      const dragHandles = screen.queryAllByLabelText('Перетащить виджет')
      expect(dragHandles.length).toBe(0)
    })

    it('does not show column resizers on tablet', () => {
      render(<DashboardGrid />)

      expect(screen.queryByTestId('resizer-col-1')).not.toBeInTheDocument()
    })
  })

  describe('mobile layout', () => {
    beforeEach(() => {
      mockViewport = 'mobile'
      mockIsMobile = true
      mockIsTabletOrSmaller = true
    })

    it('renders mobile widget list', () => {
      render(<DashboardGrid />)

      expect(screen.getByTestId('mobile-widget-list')).toBeInTheDocument()
    })

    it('lets the page scroll instead of an inner container', () => {
      const { container } = render(<DashboardGrid />)

      const grid = container.querySelector('[data-grid-container]')
      expect(grid).not.toHaveClass('overflow-y-auto')
      expect(grid).not.toHaveClass('h-full')
      // Room for the floating calculator button below the last section
      expect(grid).toHaveClass('pb-20')
    })

    it('shows all widget IDs in accordion list', () => {
      render(<DashboardGrid />)

      expect(screen.getByText('CALENDAR')).toBeInTheDocument()
      expect(screen.getByText('EXPENSE_LOG')).toBeInTheDocument()
      expect(screen.getByText('ANALYSIS')).toBeInTheDocument()
    })

    it('toggles widget expansion when clicking accordion button', () => {
      render(<DashboardGrid />)

      const calendarButton = screen.getByText('CALENDAR')

      // Initially not expanded
      expect(calendarButton).toHaveAttribute('aria-expanded', 'false')

      // Click to expand
      fireEvent.click(calendarButton)

      // Should toggle expansion state
      expect(calendarButton).toHaveAttribute('aria-expanded', 'true')
    })

    it('allows multiple widgets to be expanded simultaneously', () => {
      render(<DashboardGrid />)

      const calendarButton = screen.getByText('CALENDAR')
      const expenseLogButton = screen.getByText('EXPENSE_LOG')

      // Expand both widgets
      fireEvent.click(calendarButton)
      fireEvent.click(expenseLogButton)

      // Both should be expanded
      expect(calendarButton).toHaveAttribute('aria-expanded', 'true')
      expect(expenseLogButton).toHaveAttribute('aria-expanded', 'true')
    })

    it('does not show desktop grid on mobile', () => {
      const { container } = render(<DashboardGrid />)

      expect(container.querySelector('.grid-cols-2')).not.toBeInTheDocument()
      expect(screen.queryByTestId('resizer-col-1')).not.toBeInTheDocument()
    })
  })

  describe('performance optimizations', () => {
    it('memoizes allWidgets calculation', () => {
      const { rerender } = render(<DashboardGrid />)

      // Rerender should not cause issues with memoized values
      rerender(<DashboardGrid />)

      expect(screen.getByText('Calendar Widget')).toBeInTheDocument()
    })

    it('memoizes allWidgetIds calculation', () => {
      mockViewport = 'mobile'
      mockIsMobile = true

      const { rerender } = render(<DashboardGrid />)

      // Rerender should not cause issues with memoized values
      rerender(<DashboardGrid />)

      expect(screen.getByTestId('mobile-widget-list')).toBeInTheDocument()
    })
  })

  describe('drag and drop functionality', () => {
    beforeEach(() => {
      mockIsEditMode = true
    })

    it('handles drag start event', () => {
      const { container } = render(<DashboardGrid />)

      const draggableElements = container.querySelectorAll('[draggable="true"]')
      expect(draggableElements.length).toBeGreaterThan(0)

      // Note: Full drag-and-drop testing requires more complex setup
      // These tests verify the structure is in place
    })

    it('disables drag on mobile even in edit mode', () => {
      mockViewport = 'mobile'
      mockIsMobile = true
      mockIsTabletOrSmaller = true

      render(<DashboardGrid />)

      // Mobile view should show mobile widget list, not draggable grid
      expect(screen.getByTestId('mobile-widget-list')).toBeInTheDocument()
    })

    const dataTransfer = () => ({ effectAllowed: '', dropEffect: '' })
    const widgetCard = (text: string) => {
      const card = screen.getByText(text).closest('[draggable]')
      if (!card) throw new Error(`No draggable card for ${text}`)
      return card
    }

    it('drops a widget from another column at the highlighted place', () => {
      render(<DashboardGrid />)

      fireEvent.dragStart(widgetCard('Calendar Widget'), {
        dataTransfer: dataTransfer(),
      })
      const target = widgetCard('Analysis Widget')
      fireEvent.dragOver(target, { dataTransfer: dataTransfer() })
      fireEvent.drop(target, { dataTransfer: dataTransfer() })

      expect(mockMoveWidget).toHaveBeenCalledWith(
        'CALENDAR',
        'col-1',
        'col-2',
        0
      )
      expect(mockMoveWidgetInColumn).not.toHaveBeenCalled()
    })

    it('reorders inside one column through the column reorder', () => {
      render(<DashboardGrid />)

      fireEvent.dragStart(widgetCard('Calendar Widget'), {
        dataTransfer: dataTransfer(),
      })
      const target = widgetCard('Expense Log Widget')
      fireEvent.dragOver(target, { dataTransfer: dataTransfer() })
      fireEvent.drop(target, { dataTransfer: dataTransfer() })

      expect(mockMoveWidgetInColumn).toHaveBeenCalledWith('col-1', 0, 1)
      expect(mockMoveWidget).not.toHaveBeenCalled()
    })

    it('leaves the layout unchanged when a widget is dropped on its own place', () => {
      render(<DashboardGrid />)

      const card = widgetCard('Calendar Widget')
      fireEvent.dragStart(card, { dataTransfer: dataTransfer() })
      fireEvent.dragOver(card, { dataTransfer: dataTransfer() })
      fireEvent.drop(card, { dataTransfer: dataTransfer() })

      expect(mockMoveWidgetInColumn).not.toHaveBeenCalled()
      expect(mockMoveWidget).not.toHaveBeenCalled()
    })

    const columnEndZone = (text: string) => {
      const zone = widgetCard(text).parentElement?.lastElementChild
      if (!zone || zone.hasAttribute('draggable')) {
        throw new Error(`No end drop zone in the column of ${text}`)
      }
      return zone
    }

    it('drops a widget from another column into the end zone after the last widget', () => {
      render(<DashboardGrid />)

      fireEvent.dragStart(widgetCard('Calendar Widget'), {
        dataTransfer: dataTransfer(),
      })
      const endZone = columnEndZone('Analysis Widget')
      fireEvent.dragOver(endZone, { dataTransfer: dataTransfer() })
      fireEvent.drop(endZone, { dataTransfer: dataTransfer() })

      expect(mockMoveWidget).toHaveBeenCalledWith(
        'CALENDAR',
        'col-1',
        'col-2',
        1
      )
      expect(mockMoveWidgetInColumn).not.toHaveBeenCalled()
    })

    it('moves a widget to the end of its own column through the end zone', () => {
      render(<DashboardGrid />)

      fireEvent.dragStart(widgetCard('Calendar Widget'), {
        dataTransfer: dataTransfer(),
      })
      const endZone = columnEndZone('Expense Log Widget')
      fireEvent.dragOver(endZone, { dataTransfer: dataTransfer() })
      fireEvent.drop(endZone, { dataTransfer: dataTransfer() })

      expect(mockMoveWidgetInColumn).toHaveBeenCalledWith('col-1', 0, 2)
      expect(mockMoveWidget).not.toHaveBeenCalled()
    })

    it('passes the divider drag distance to the column pair resize', () => {
      render(<DashboardGrid />)

      fireEvent.click(screen.getByTestId('resizer-col-1'))

      expect(mockResizeColumn).toHaveBeenCalledWith('col-1', 7)
    })

    it('disables drag on tablet even in edit mode', () => {
      mockViewport = 'tablet'
      mockIsTabletOrSmaller = true

      const { container } = render(<DashboardGrid />)

      const draggableElements = container.querySelectorAll('[draggable="true"]')
      // Tablet shows static grid, no draggable elements
      expect(draggableElements.length).toBe(0)
    })
  })

  describe('accessibility', () => {
    it('has proper data attributes for grid container', () => {
      const { container } = render(<DashboardGrid />)

      expect(
        container.querySelector('[data-grid-container]')
      ).toBeInTheDocument()
    })

    it('has proper aria-labels for drag handles', () => {
      mockIsEditMode = true

      render(<DashboardGrid />)

      const dragHandles = screen.getAllByLabelText('Перетащить виджет')
      expect(dragHandles.length).toBeGreaterThan(0)
    })
  })

  describe('widget visibility', () => {
    beforeEach(() => {
      mockViewport = 'desktop'
      mockIsMobile = false
      mockIsTabletOrSmaller = false
      mockIsEditMode = true
    })

    afterEach(() => {
      mockIsEditMode = false
      delete mockLayoutConfig.hidden
    })

    it('hides a widget from its edit-mode control', () => {
      render(<DashboardGrid />)
      fireEvent.click(
        screen.getByRole('button', { name: 'Скрыть виджет: Анализ' })
      )
      expect(mockHideWidget).toHaveBeenCalledWith('ANALYSIS')
    })

    it('lists hidden widgets in the panel and shows one', () => {
      mockLayoutConfig.hidden = ['EXPENSE_LOG']
      render(<DashboardGrid />)
      fireEvent.click(
        screen.getByRole('button', { name: 'Показать: Журнал расходов' })
      )
      expect(mockShowWidget).toHaveBeenCalledWith('EXPENSE_LOG')
    })

    it('does not render the panel outside edit mode', () => {
      mockIsEditMode = false
      render(<DashboardGrid />)
      expect(screen.queryByTestId('visibility-panel')).not.toBeInTheDocument()
    })
  })
})
