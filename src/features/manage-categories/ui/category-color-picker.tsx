'use client'

import { Check } from 'lucide-react'
import { useRef, type KeyboardEvent } from 'react'

import { CATEGORY_COLORS, cn, getFallbackCategoryColor } from '@/shared/lib'

interface CategoryColorPickerProps {
  /** The category name, for the automatic color preview. */
  name: string
  value: string | null
  onChange: (color: string | null) => void
}

export function CategoryColorPicker({
  name,
  value,
  onChange,
}: CategoryColorPickerProps) {
  const options = [
    {
      value: null,
      label: 'Автоматически',
      swatch: getFallbackCategoryColor(name),
    },
    ...CATEGORY_COLORS.map((color) => ({
      value: color.value as string | null,
      label: color.label,
      swatch: color.value as string,
    })),
  ]
  const radioRefs = useRef<(HTMLButtonElement | null)[]>([])
  const selectedIndex = options.findIndex((option) => option.value === value)
  // Roving tabindex: one Tab stop for the group, the selected color or the
  // first option when the value is not in the palette.
  const tabStopIndex = selectedIndex === -1 ? 0 : selectedIndex

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = options.length - 1
    let next: number
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = tabStopIndex === last ? 0 : tabStopIndex + 1
        break
      case 'ArrowLeft':
      case 'ArrowUp':
        next = tabStopIndex === 0 ? last : tabStopIndex - 1
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = last
        break
      default:
        return
    }
    event.preventDefault()
    onChange(options[next].value)
    radioRefs.current[next]?.focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label="Цвет категории"
      className="flex flex-col gap-2"
      onKeyDown={handleKeyDown}
    >
      <span className="text-sm text-zinc-400">Цвет</span>
      <div className="flex flex-wrap gap-2">
        {options.map((option, index) => {
          const isSelected = option.value === value
          return (
            <button
              key={option.label}
              ref={(element) => {
                radioRefs.current[index] = element
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              tabIndex={index === tabStopIndex ? 0 : -1}
              aria-label={option.label}
              title={option.label}
              onClick={() => onChange(option.value)}
              className={cn(
                'flex h-11 w-11 items-center justify-center rounded-full border-2 text-white wide:h-9 wide:w-9 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500',
                isSelected ? 'border-zinc-100' : 'border-transparent',
                option.value === null && 'text-[10px] font-semibold'
              )}
              style={{ backgroundColor: option.swatch }}
            >
              {isSelected ? (
                <Check className="h-4 w-4" />
              ) : option.value === null ? (
                'A'
              ) : null}
            </button>
          )
        })}
      </div>
    </div>
  )
}
