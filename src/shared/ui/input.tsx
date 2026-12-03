import { forwardRef, useId, type InputHTMLAttributes } from 'react'

import { cn } from '@/shared/lib'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      label,
      error,
      id,
      'aria-describedby': ariaDescribedBy,
      'aria-invalid': ariaInvalid,
      ...props
    },
    ref
  ) => {
    const inputId = id || label?.toLowerCase().replace(/\s+/g, '-')
    const errorId = useId()
    const describedBy =
      [ariaDescribedBy, error ? errorId : undefined]
        .filter(Boolean)
        .join(' ') || undefined

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="text-sm font-medium text-zinc-400"
          >
            {label}
          </label>
        )}
        {/* ⚡ Auto-fix: Removed text-ellipsis overflow-hidden - inputs should allow horizontal text scroll while typing (Principle: Engineering UX) */}
        {/* Input fields need to show full content as user types - truncation prevents visibility of long bucket names */}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : ariaInvalid}
          aria-describedby={describedBy}
          className={cn(
            'w-full min-h-11 px-3 py-2 text-sm rounded-md transition-colors wide:min-h-0',
            'bg-zinc-900 border border-zinc-700 text-zinc-100 placeholder-zinc-600',
            'hover:border-zinc-600',
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:border-blue-500',
            'disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-zinc-700',
            error &&
              'border-red-500 focus-visible:ring-red-500 hover:border-red-400',
            className
          )}
          {...props}
        />
        {error && (
          <span id={errorId} role="alert" className="text-xs text-red-500">
            {error}
          </span>
        )}
      </div>
    )
  }
)

Input.displayName = 'Input'
