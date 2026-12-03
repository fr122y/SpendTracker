'use client'

import { useEffect, useRef } from 'react'

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), summary, [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Open traps, oldest first. Only the last one handles Tab, so a dialog opened
// on top of another dialog owns the keyboard until it closes.
const openTraps: symbol[] = []

interface FocusTrapOptions {
  /** The trap is active and remembers its opener while this is true. */
  open?: boolean
  /** Tab is left alone while this is true; focus return still happens. */
  paused?: boolean
  /** Receives focus on close instead of the element focused on open; read when the trap opens. */
  returnFocusRef?: { current: HTMLElement | null }
}

/**
 * Keeps Tab and Shift+Tab inside a modal container and returns focus to the
 * opener when the trap closes or unmounts. The container should have
 * `tabIndex={-1}` so it can hold focus when nothing inside is focusable.
 * Call it before effects that move focus into the dialog, so the opener is
 * remembered first.
 */
export function useFocusTrap(
  containerRef: { current: HTMLElement | null },
  { open = true, paused = false, returnFocusRef }: FocusTrapOptions = {}
): void {
  const pausedRef = useRef(paused)
  pausedRef.current = paused

  useEffect(() => {
    if (!open) return

    const id = Symbol('focus-trap')
    openTraps.push(id)
    const opener =
      returnFocusRef?.current ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null)

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      if (pausedRef.current || openTraps[openTraps.length - 1] !== id) return
      const container = containerRef.current
      if (!container) return

      const focusable =
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      const first = focusable[0]
      const last = focusable[focusable.length - 1]

      if (!first || !last) {
        event.preventDefault()
        container.focus()
        return
      }

      if (!container.contains(document.activeElement)) {
        event.preventDefault()
        first.focus()
        return
      }

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      const index = openTraps.indexOf(id)
      if (index !== -1) openTraps.splice(index, 1)
      if (opener?.isConnected) opener.focus()
    }
  }, [open, containerRef, returnFocusRef])
}
