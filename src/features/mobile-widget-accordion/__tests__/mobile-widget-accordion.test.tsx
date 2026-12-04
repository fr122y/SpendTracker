import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { MobileWidgetAccordion } from '../ui/mobile-widget-accordion'

import type { WidgetId } from '@/shared/types'

// Mock widget registry
jest.mock('@/features/widget-registry', () => ({
  WIDGET_REGISTRY: {
    CALENDAR: {
      title: 'Календарь',
      icon: () => <div data-testid="icon-calendar">CalendarIcon</div>,
      component: () => <div data-testid="widget-calendar">Calendar Widget</div>,
    },
    EXPENSE_LOG: {
      title: 'Журнал расходов',
      icon: () => <div data-testid="icon-expense-log">ExpenseLogIcon</div>,
      component: () => (
        <div data-testid="widget-expense-log">ExpenseLog Widget</div>
      ),
    },
    ANALYSIS: {
      title: 'Анализ',
      icon: () => <div data-testid="icon-analysis">AnalysisIcon</div>,
      component: () => <div data-testid="widget-analysis">Analysis Widget</div>,
    },
  },
}))

// Mock lucide-react icons
jest.mock('lucide-react', () => ({
  ChevronDown: () => <div data-testid="chevron-down">ChevronDown</div>,
  ChevronUp: () => <div data-testid="chevron-up">ChevronUp</div>,
}))

describe('MobileWidgetAccordion', () => {
  const mockWidgets: WidgetId[] = ['CALENDAR', 'EXPENSE_LOG', 'ANALYSIS']
  const mockOnToggle = jest.fn()

  beforeEach(() => {
    mockOnToggle.mockClear()
  })

  describe('Rendering', () => {
    test('should render all widgets in collapsed state by default', () => {
      render(
        <MobileWidgetAccordion
          widgets={mockWidgets}
          expandedWidgets={new Set()}
          onToggle={mockOnToggle}
        />
      )

      // Check that all widget titles are rendered
      expect(screen.getByText('Календарь')).toBeInTheDocument()
      expect(screen.getByText('Журнал расходов')).toBeInTheDocument()
      expect(screen.getByText('Анализ')).toBeInTheDocument()

      // Check that all buttons have aria-expanded=false
      const buttons = screen.getAllByRole('button')
      expect(buttons).toHaveLength(3)
      buttons.forEach((button) => {
        expect(button).toHaveAttribute('aria-expanded', 'false')
      })
    })

    test('should render widget icons from registry', () => {
      render(
        <MobileWidgetAccordion
          widgets={['CALENDAR']}
          expandedWidgets={new Set()}
          onToggle={mockOnToggle}
        />
      )

      // Icons should be rendered from the widget registry
      expect(screen.getByTestId('icon-calendar')).toBeInTheDocument()
      expect(screen.getByTestId('chevron-down')).toBeInTheDocument() // Collapsed state
    })

    test('should render with navigation landmark', () => {
      render(
        <MobileWidgetAccordion
          widgets={mockWidgets}
          expandedWidgets={new Set()}
          onToggle={mockOnToggle}
        />
      )

      const nav = screen.getByRole('navigation', { name: 'Виджеты' })
      expect(nav).toBeInTheDocument()
    })

    test('should handle empty widgets array', () => {
      render(
        <MobileWidgetAccordion
          widgets={[]}
          expandedWidgets={new Set()}
          onToggle={mockOnToggle}
        />
      )

      const nav = screen.getByRole('navigation')
      expect(nav).toBeInTheDocument()
      expect(within(nav).queryAllByRole('button')).toHaveLength(0)
    })

    test('should skip invalid widget IDs from registry', () => {
      // Force an invalid ID (TypeScript won't allow in real usage, but testing runtime safety)
      const invalidWidgets: WidgetId[] = ['CALENDAR', 'INVALID_ID' as WidgetId]

      render(
        <MobileWidgetAccordion
          widgets={invalidWidgets}
          expandedWidgets={new Set()}
          onToggle={mockOnToggle}
        />
      )

      // Only valid widget should render
      expect(screen.getByText('Календарь')).toBeInTheDocument()
      expect(screen.queryByText('INVALID_ID')).not.toBeInTheDocument()
    })
  })

  describe('Toggle Behavior', () => {
    test('should call onToggle with true when expanding collapsed widget', async () => {
      const user = userEvent.setup()

      render(
        <MobileWidgetAccordion
          widgets={mockWidgets}
          expandedWidgets={new Set()}
          onToggle={mockOnToggle}
        />
      )

      const calendarButton = screen.getByRole('button', { name: /Календарь/i })
      await user.click(calendarButton)

      expect(mockOnToggle).toHaveBeenCalledTimes(1)
      expect(mockOnToggle).toHaveBeenCalledWith('CALENDAR', true)
    })

    test('should call onToggle with false when collapsing expanded widget', async () => {
      const user = userEvent.setup()

      render(
        <MobileWidgetAccordion
          widgets={mockWidgets}
          expandedWidgets={new Set(['CALENDAR'])}
          onToggle={mockOnToggle}
        />
      )

      const calendarButton = screen.getByRole('button', { name: /Календарь/i })
      await user.click(calendarButton)

      expect(mockOnToggle).toHaveBeenCalledTimes(1)
      expect(mockOnToggle).toHaveBeenCalledWith('CALENDAR', false)
    })

    test('should support multiple expanded widgets simultaneously', () => {
      const expandedSet = new Set<WidgetId>(['CALENDAR', 'ANALYSIS'])

      render(
        <MobileWidgetAccordion
          widgets={mockWidgets}
          expandedWidgets={expandedSet}
          onToggle={mockOnToggle}
        />
      )

      const calendarButton = screen.getByRole('button', { name: /Календарь/i })
      const analysisButton = screen.getByRole('button', { name: /Анализ/i })
      const expenseButton = screen.getByRole('button', {
        name: /Журнал расходов/i,
      })

      expect(calendarButton).toHaveAttribute('aria-expanded', 'true')
      expect(analysisButton).toHaveAttribute('aria-expanded', 'true')
      expect(expenseButton).toHaveAttribute('aria-expanded', 'false')
    })
  })

  describe('Content Rendering', () => {
    test('should render widget component when expanded', () => {
      render(
        <MobileWidgetAccordion
          widgets={['CALENDAR']}
          expandedWidgets={new Set(['CALENDAR'])}
          onToggle={mockOnToggle}
        />
      )

      // Calendar component should be rendered
      const button = screen.getByRole('button', { name: /Календарь/i })
      expect(button).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByTestId('widget-calendar')).toBeInTheDocument()
    })

    test('should not render widget component when collapsed', () => {
      const { container } = render(
        <MobileWidgetAccordion
          widgets={['CALENDAR']}
          expandedWidgets={new Set()}
          onToggle={mockOnToggle}
        />
      )

      const button = screen.getByRole('button', { name: /Календарь/i })
      expect(button).toHaveAttribute('aria-expanded', 'false')

      // The content wrapper should have grid-rows-[0fr] for collapsed state
      const contentGrid = container.querySelector(
        '[data-accordion-content="CALENDAR"]'
      )
      expect(contentGrid).toHaveClass('grid-rows-[0fr]')
      // Not mounted, so a collapsed widget fetches nothing
      expect(screen.queryByTestId('widget-calendar')).not.toBeInTheDocument()
    })

    test('should make collapsed content inert and expanded content interactive', () => {
      const { container } = render(
        <MobileWidgetAccordion
          widgets={['CALENDAR', 'EXPENSE_LOG']}
          expandedWidgets={new Set(['EXPENSE_LOG'])}
          onToggle={mockOnToggle}
        />
      )

      expect(
        container.querySelector('[data-accordion-content="CALENDAR"]')
      ).toHaveAttribute('inert')
      expect(
        container.querySelector('[data-accordion-content="EXPENSE_LOG"]')
      ).not.toHaveAttribute('inert')
    })

    test('should mount a widget on first expansion and keep it after collapsing', () => {
      const { container, rerender } = render(
        <MobileWidgetAccordion
          widgets={['CALENDAR']}
          expandedWidgets={new Set()}
          onToggle={mockOnToggle}
        />
      )
      expect(screen.queryByTestId('widget-calendar')).not.toBeInTheDocument()

      rerender(
        <MobileWidgetAccordion
          widgets={['CALENDAR']}
          expandedWidgets={new Set(['CALENDAR'])}
          onToggle={mockOnToggle}
        />
      )
      expect(screen.getByTestId('widget-calendar')).toBeInTheDocument()

      rerender(
        <MobileWidgetAccordion
          widgets={['CALENDAR']}
          expandedWidgets={new Set()}
          onToggle={mockOnToggle}
        />
      )
      // Kept mounted (state preserved) but inert while collapsed
      expect(screen.getByTestId('widget-calendar')).toBeInTheDocument()
      expect(
        container.querySelector('[data-accordion-content="CALENDAR"]')
      ).toHaveAttribute('inert')
    })

    test('should show multiple widget components when multiple are expanded', () => {
      render(
        <MobileWidgetAccordion
          widgets={['CALENDAR', 'EXPENSE_LOG']}
          expandedWidgets={new Set(['CALENDAR', 'EXPENSE_LOG'])}
          onToggle={mockOnToggle}
        />
      )

      const calendarButton = screen.getByRole('button', { name: /Календарь/i })
      const expenseButton = screen.getByRole('button', {
        name: /Журнал расходов/i,
      })

      expect(calendarButton).toHaveAttribute('aria-expanded', 'true')
      expect(expenseButton).toHaveAttribute('aria-expanded', 'true')

      // Both widget components should be rendered
      expect(screen.getByTestId('widget-calendar')).toBeInTheDocument()
      expect(screen.getByTestId('widget-expense-log')).toBeInTheDocument()
    })
  })

  describe('Animation Classes', () => {
    test('should toggle animation classes when widget state changes', () => {
      const { container, rerender } = render(
        <MobileWidgetAccordion
          widgets={['CALENDAR']}
          expandedWidgets={new Set()}
          onToggle={mockOnToggle}
        />
      )

      let contentGrid = container.querySelector(
        '[data-accordion-content="CALENDAR"]'
      )
      expect(contentGrid).toHaveClass('grid-rows-[0fr]')

      // Re-render with expanded state
      rerender(
        <MobileWidgetAccordion
          widgets={['CALENDAR']}
          expandedWidgets={new Set(['CALENDAR'])}
          onToggle={mockOnToggle}
        />
      )

      contentGrid = container.querySelector(
        '[data-accordion-content="CALENDAR"]'
      )
      expect(contentGrid).toHaveClass('grid-rows-[1fr]')
    })
  })

  describe('Accessibility', () => {
    test('should have proper ARIA attributes for collapsed state', () => {
      render(
        <MobileWidgetAccordion
          widgets={['CALENDAR']}
          expandedWidgets={new Set()}
          onToggle={mockOnToggle}
        />
      )

      const button = screen.getByRole('button', { name: /Календарь/i })
      expect(button).toHaveAttribute('aria-expanded', 'false')
      expect(button).toHaveAttribute('type', 'button')
    })

    test('should show chevron down icon when collapsed', () => {
      render(
        <MobileWidgetAccordion
          widgets={['CALENDAR']}
          expandedWidgets={new Set()}
          onToggle={mockOnToggle}
        />
      )

      // ChevronDown should be present when collapsed
      expect(screen.getByTestId('chevron-down')).toBeInTheDocument()
      expect(screen.queryByTestId('chevron-up')).not.toBeInTheDocument()
    })

    test('should show chevron up icon when expanded', () => {
      render(
        <MobileWidgetAccordion
          widgets={['CALENDAR']}
          expandedWidgets={new Set(['CALENDAR'])}
          onToggle={mockOnToggle}
        />
      )

      // ChevronUp should be present when expanded
      expect(screen.getByTestId('chevron-up')).toBeInTheDocument()
      expect(screen.queryByTestId('chevron-down')).not.toBeInTheDocument()
    })
  })

  describe('Styling and Layout', () => {
    test('should apply overflow-hidden to content wrapper', () => {
      const { container } = render(
        <MobileWidgetAccordion
          widgets={['CALENDAR']}
          expandedWidgets={new Set()}
          onToggle={mockOnToggle}
        />
      )

      const contentGrid = container.querySelector(
        '[data-accordion-content="CALENDAR"]'
      )
      const innerWrapper = contentGrid?.firstChild as HTMLElement
      expect(innerWrapper).toHaveClass('overflow-hidden')
    })
  })
})
