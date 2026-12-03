import { fireEvent, render, screen } from '@testing-library/react'
import { useRef, type ReactNode } from 'react'

import { useFocusTrap } from '../use-focus-trap'

interface TrapProps {
  open?: boolean
  paused?: boolean
  returnFocusRef?: { current: HTMLElement | null }
  label?: string
  children?: ReactNode
}

function Trap({
  open = true,
  paused = false,
  returnFocusRef,
  label = 'Окно',
  children,
}: TrapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  useFocusTrap(containerRef, { open, paused, returnFocusRef })
  if (!open) return null
  return (
    <div ref={containerRef} role="dialog" aria-label={label} tabIndex={-1}>
      {children}
    </div>
  )
}

function TwoButtons() {
  return (
    <>
      <button type="button">Первая</button>
      <button type="button" disabled>
        Выключенная
      </button>
      <button type="button">Последняя</button>
    </>
  )
}

describe('useFocusTrap', () => {
  it('wraps Tab from the last element to the first and Shift+Tab back', () => {
    render(
      <Trap>
        <TwoButtons />
      </Trap>
    )
    const first = screen.getByRole('button', { name: 'Первая' })
    const last = screen.getByRole('button', { name: 'Последняя' })

    last.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(first).toHaveFocus()

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(last).toHaveFocus()
  })

  it('brings focus from outside the container back to its first element', () => {
    render(
      <>
        <button type="button">Снаружи</button>
        <Trap>
          <TwoButtons />
        </Trap>
      </>
    )

    screen.getByRole('button', { name: 'Снаружи' }).focus()
    fireEvent.keyDown(document, { key: 'Tab' })

    expect(screen.getByRole('button', { name: 'Первая' })).toHaveFocus()
  })

  it('keeps focus on the container when nothing inside can take it', () => {
    render(
      <Trap>
        <button type="button" disabled>
          Ждём
        </button>
      </Trap>
    )

    fireEvent.keyDown(document, { key: 'Tab' })

    expect(screen.getByRole('dialog')).toHaveFocus()
  })

  it('returns focus to the element that opened it when it closes', () => {
    function Harness({ open }: { open: boolean }) {
      return (
        <>
          <button type="button">Открыть</button>
          <Trap open={open}>
            <TwoButtons />
          </Trap>
        </>
      )
    }
    const { rerender } = render(<Harness open={false} />)
    const opener = screen.getByRole('button', { name: 'Открыть' })
    opener.focus()

    rerender(<Harness open />)
    screen.getByRole('button', { name: 'Первая' }).focus()
    rerender(<Harness open={false} />)

    expect(opener).toHaveFocus()
  })

  it('returns focus to the given element instead of the opener', () => {
    function Harness({ open }: { open: boolean }) {
      const targetRef = useRef<HTMLButtonElement>(null)
      return (
        <>
          <button type="button" ref={targetRef}>
            Цель
          </button>
          <Trap open={open} returnFocusRef={targetRef}>
            <TwoButtons />
          </Trap>
        </>
      )
    }
    const { rerender } = render(<Harness open />)
    screen.getByRole('button', { name: 'Первая' }).focus()

    rerender(<Harness open={false} />)

    expect(screen.getByRole('button', { name: 'Цель' })).toHaveFocus()
  })

  it('does not fail when the opener is gone by the time it closes', () => {
    function Harness({
      open,
      withOpener,
    }: {
      open: boolean
      withOpener: boolean
    }) {
      return (
        <>
          {withOpener && <button type="button">Открыть</button>}
          <Trap open={open}>
            <TwoButtons />
          </Trap>
        </>
      )
    }
    const { rerender } = render(<Harness open={false} withOpener />)
    screen.getByRole('button', { name: 'Открыть' }).focus()
    rerender(<Harness open withOpener />)
    rerender(<Harness open withOpener={false} />)

    expect(() =>
      rerender(<Harness open={false} withOpener={false} />)
    ).not.toThrow()
  })

  it('moves focus into the dialog below when its opener is gone', () => {
    function Harness({ inner, withRow }: { inner: boolean; withRow: boolean }) {
      return (
        <Trap label="Внешнее">
          {withRow && <button type="button">Строка</button>}
          {inner && (
            <Trap label="Внутреннее">
              <TwoButtons />
            </Trap>
          )}
        </Trap>
      )
    }
    const { rerender } = render(<Harness inner={false} withRow />)
    screen.getByRole('button', { name: 'Строка' }).focus()
    rerender(<Harness inner withRow />)
    screen.getByRole('button', { name: 'Первая' }).focus()
    rerender(<Harness inner withRow={false} />)

    rerender(<Harness inner={false} withRow={false} />)

    expect(screen.getByRole('dialog', { name: 'Внешнее' })).toHaveFocus()
  })

  it('leaves Tab alone while paused', () => {
    render(
      <Trap paused>
        <TwoButtons />
      </Trap>
    )
    const last = screen.getByRole('button', { name: 'Последняя' })
    last.focus()

    const event = fireEvent.keyDown(document, { key: 'Tab' })

    expect(event).toBe(true)
    expect(last).toHaveFocus()
  })

  it('lets only the most recently opened trap handle Tab', () => {
    function Harness({ inner }: { inner: boolean }) {
      return (
        <Trap label="Внешнее">
          <button type="button">Внешняя</button>
          {inner && (
            <Trap label="Внутреннее">
              <button type="button">Внутренняя 1</button>
              <button type="button">Внутренняя 2</button>
            </Trap>
          )}
        </Trap>
      )
    }
    const { rerender } = render(<Harness inner={false} />)
    rerender(<Harness inner />)
    // Focus left behind in the outer dialog: the outer trap alone would wrap
    // Shift+Tab to its last element; the inner trap pulls focus into itself.
    screen.getByRole('button', { name: 'Внешняя' }).focus()
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })

    expect(screen.getByRole('button', { name: 'Внутренняя 1' })).toHaveFocus()
  })
})
