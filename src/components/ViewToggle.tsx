import { LayoutGrid, List } from 'lucide-react'
import type { ItemView } from '../hooks/useItemView'
import { cn } from '../lib/utils'

const OPTIONS = [
  { view: 'list' as const, label: 'List view', icon: List },
  { view: 'grid' as const, label: 'Picture view', icon: LayoutGrid },
]

/** Two taps wide: rows, or pictures with the name underneath. */
export function ViewToggle({
  value,
  onChange,
}: {
  value: ItemView
  onChange: (view: ItemView) => void
}) {
  return (
    <div
      className="inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full bg-paper-2 p-1"
      role="radiogroup"
      aria-label="How to show this list"
    >
      {OPTIONS.map(({ view, label, icon: Icon }) => {
        const active = value === view
        return (
          <button
            key={view}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            title={label}
            onClick={() => onChange(view)}
            className={cn(
              'flex h-7 w-7 items-center justify-center rounded-full transition',
              active ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink',
            )}
          >
            <Icon size={15} />
          </button>
        )
      })}
    </div>
  )
}
