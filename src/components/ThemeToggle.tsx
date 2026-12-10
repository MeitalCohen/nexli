import { Moon, Sun } from 'lucide-react'
import { cn } from '../lib/utils'
import { useTheme } from '../state/ThemeContext'

export function ThemeToggle({ className, floating = false }: { className?: string; floating?: boolean }) {
  const { resolved, toggle } = useTheme()
  const next = resolved === 'dark' ? 'light' : 'dark'

  return (
    <button
      type="button"
      onClick={toggle}
      className={cn(
        'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-card text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink',
        floating && 'shadow-card',
        className,
      )}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
    >
      {resolved === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  )
}
