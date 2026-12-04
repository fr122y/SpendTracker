import { createEvent, fireEvent, render, screen } from '@testing-library/react'

import { ColumnResizer } from '../ui/column-resizer'

describe('ColumnResizer', () => {
  it('renders resizer handle', () => {
    render(
      <ColumnResizer columnId="col-1" onResize={jest.fn()} isEditMode={true} />
    )

    expect(screen.getByRole('separator')).toBeInTheDocument()
  })

  it('does not render when not in edit mode', () => {
    render(
      <ColumnResizer columnId="col-1" onResize={jest.fn()} isEditMode={false} />
    )

    expect(screen.queryByRole('separator')).not.toBeInTheDocument()
  })

  it('has draggable attribute when in edit mode', () => {
    render(
      <ColumnResizer columnId="col-1" onResize={jest.fn()} isEditMode={true} />
    )

    const separator = screen.getByRole('separator')
    expect(separator).toHaveAttribute('draggable', 'true')
  })

  it('calls onResize when dragged', () => {
    const onResize = jest.fn()
    render(
      <div data-testid="grid" data-grid-container>
        <ColumnResizer columnId="col-1" onResize={onResize} isEditMode={true} />
      </div>
    )
    // The delta is a share of the grid container, not of the window.
    Object.defineProperty(screen.getByTestId('grid'), 'clientWidth', {
      configurable: true,
      value: 1000,
    })

    const separator = screen.getByRole('separator')

    const mockDataTransfer = {
      setData: jest.fn(),
      effectAllowed: '',
    }

    // jsdom has no DragEvent, so clientX from the init object is dropped;
    // set it on the created event instead.
    const dragStart = createEvent.dragStart(separator, {
      dataTransfer: mockDataTransfer,
    })
    Object.defineProperty(dragStart, 'clientX', { value: 100 })
    fireEvent(separator, dragStart)

    const dragEnd = createEvent.dragEnd(separator)
    Object.defineProperty(dragEnd, 'clientX', { value: 150 })
    fireEvent(separator, dragEnd)

    // 50px of a 1000px container is 5 percent.
    expect(onResize).toHaveBeenCalledTimes(1)
    expect(onResize).toHaveBeenCalledWith('col-1', 5)
  })

  it('has proper aria label', () => {
    render(
      <ColumnResizer columnId="col-1" onResize={jest.fn()} isEditMode={true} />
    )

    expect(
      screen.getByLabelText(/изменить размер колонки/i)
    ).toBeInTheDocument()
  })
})
