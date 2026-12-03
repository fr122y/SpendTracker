import { type ReactNode } from 'react'

import { Button } from './button'

export interface LoadErrorProps {
  /**
   * The message, written as «Не удалось загрузить …».
   */
  children: ReactNode
  /**
   * Optional handler of the «Повторить» button, usually the query refetch.
   */
  onRetry?: () => void
}

/**
 * Third state of a widget next to the skeleton and the content: the first
 * load failed and there is no data to show. Shows a message instead of empty
 * data or default values.
 */
export function LoadError({ children, onRetry }: LoadErrorProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-lg border border-red-900/60 p-4 text-sm text-red-300"
    >
      <p>{children}</p>
      {onRetry && (
        <Button type="button" variant="ghost" onClick={onRetry}>
          Повторить
        </Button>
      )}
    </div>
  )
}
