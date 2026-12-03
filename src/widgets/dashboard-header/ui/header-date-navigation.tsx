import { ChevronLeft, ChevronRight } from 'lucide-react'

import { cn } from '@/shared/lib'
import { Button } from '@/shared/ui'

export interface HeaderDateNavigationProps {
  className?: string
  formattedDate: string
  onNextDay: () => void
  onOpenMonthPicker: () => void
  onPreviousDay: () => void
}

export function HeaderDateNavigation({
  className,
  formattedDate,
  onNextDay,
  onOpenMonthPicker,
  onPreviousDay,
}: HeaderDateNavigationProps) {
  return (
    <div className={cn('flex items-center justify-center gap-2', className)}>
      <Button
        variant="ghost"
        onClick={onPreviousDay}
        aria-label="Предыдущий день"
        className="min-h-[44px] min-w-[44px] shrink-0"
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>

      <button
        type="button"
        onClick={onOpenMonthPicker}
        className="min-h-11 min-w-[180px] shrink-0 whitespace-nowrap rounded px-2 py-1 wide:min-h-0 text-center font-mono text-sm capitalize transition-colors hover:text-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:min-w-[220px]"
        aria-label={`Выбрать месяц, ${formattedDate}`}
      >
        {formattedDate}
      </button>

      <Button
        variant="ghost"
        onClick={onNextDay}
        aria-label="Следующий день"
        className="min-h-[44px] min-w-[44px] shrink-0"
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  )
}
