'use client'

import { useEffect, useRef } from 'react'

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), summary, [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

interface OpenTrap {
  id: symbol
  containerRef: { current: HTMLElement | null }
}

// Open traps, oldest first. Only the last one handles Tab, so a dialog opened
// on top of another dialog owns the keyboard until it closes.
const openTraps: OpenTrap[] = []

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
 * opener when the trap closes or unmounts. If the opener is gone by then,
 * focus goes to the container of the trap still open below, if any. The
 * container should have `tabIndex={-1}` so it can hold focus when nothing inside is focusable.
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
    openTraps.push({ id, containerRef })
    const opener =
      returnFocusRef?.current ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null)

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      if (pausedRef.current || openTraps[openTraps.length - 1]?.id !== id)
        return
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
      const index = openTraps.findIndex((trap) => trap.id === id)
      if (index !== -1) openTraps.splice(index, 1)
      if (opener?.isConnected) {
        opener.focus()
        return
      }
      // The opener left the page (e.g. an edited row moved out of a filter):
      // keep focus in the dialog still open below instead of on body.
      openTraps[openTraps.length - 1]?.containerRef.current?.focus()
    }
  }, [open, containerRef, returnFocusRef])
}
