'use client'

import { useLayoutEffect } from 'react'

const ROW_SELECTOR = '[data-focus-row]'
const LIST_SELECTOR = '[data-focus-row-list]'

/**
 * Keeps focus in a list when a row leaves the page while focus is inside it,
 * for example after its delete is confirmed: focus moves to the next row,
 * otherwise to the previous one, otherwise to the nearest list still on the
 * page. Mark the row with `data-focus-row` and each list around it with
 * `data-focus-row-list`; give both `tabIndex={-1}` so they can hold focus.
 * An outer list catches focus when the last row takes the inner one with it.
 */
export function useRowRemovalFocus(rowRef: {
  current: HTMLElement | null
}): void {
  useLayoutEffect(() => {
    const row = rowRef.current
    if (!row) return

    // React runs this cleanup before it takes the row out of the document, so
    // the row still knows where focus is and who its neighbours are.
    return () => {
      if (!row.contains(document.activeElement)) return

      const lists: HTMLElement[] = []
      let list = row.parentElement?.closest<HTMLElement>(LIST_SELECTOR)
      while (list) {
        lists.push(list)
        list = list.parentElement?.closest<HTMLElement>(LIST_SELECTOR)
      }
      const rows = lists[0]
        ? Array.from(lists[0].querySelectorAll<HTMLElement>(ROW_SELECTOR))
        : []
      const index = rows.indexOf(row)
      const candidates = [
        ...rows.slice(index + 1),
        ...rows.slice(0, Math.max(index, 0)).reverse(),
        ...lists,
      ]

      // After the commit: pick the first candidate still on the page, unless
      // something else has taken focus by then.
      queueMicrotask(() => {
        const active = document.activeElement
        if (active && active !== document.body && active.isConnected) return
        candidates.find((candidate) => candidate.isConnected)?.focus()
      })
    }
  }, [rowRef])
}
