import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, X } from 'lucide-react'
import { cn, colorTheme, currencySymbol, initials } from '../lib/utils'
import { useTheme } from '../state/ThemeContext'
import type { Contributor, ListColor } from '../lib/types'

/* ------------------------------------------------------------------ Modal */

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
}) {
  const panel = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const focusTimer = window.setTimeout(() => {
      const target = panel.current?.querySelector<HTMLElement>('input, textarea, select, [data-autofocus]')
      target?.focus()
    }, 60)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
      window.clearTimeout(focusTimer)
    }
  }, [open, onClose])

  /**
   * Keep the sheet inside the *visual* viewport. On phones the on-screen
   * keyboard (and Safari's focus zoom) shrinks it without resizing the layout
   * viewport, which otherwise leaves the dialog too tall and too far to the
   * right. `--sheet-max-h` lets the panel size itself to what is really visible.
   */
  useEffect(() => {
    if (!open) return
    const node = overlay.current
    const viewport = window.visualViewport
    if (!node || !viewport) return
    const sync = () => {
      node.style.height = `${viewport.height}px`
      node.style.transform = `translateY(${viewport.offsetTop}px)`
      const visible = Math.max(240, Math.round(viewport.height * 0.92))
      node.style.setProperty('--sheet-max-h', `${visible}px`)
    }
    sync()
    viewport.addEventListener('resize', sync)
    viewport.addEventListener('scroll', sync)
    return () => {
      viewport.removeEventListener('resize', sync)
      viewport.removeEventListener('scroll', sync)
      node.style.height = ''
      node.style.transform = ''
      node.style.removeProperty('--sheet-max-h')
    }
  }, [open])

  if (!open) return null

  return createPortal(
    <div
      ref={overlay}
      className="fixed inset-0 z-50 flex items-end justify-center overflow-hidden sm:items-center sm:p-6"
    >
      <div className="animate-fade absolute inset-0 bg-black/45 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'animate-sheet relative flex max-h-[var(--sheet-max-h,92dvh)] w-full max-w-full flex-col overflow-hidden rounded-t-3xl border border-line bg-card shadow-pop sm:rounded-3xl',
          size === 'sm' && 'sm:max-w-sm',
          size === 'md' && 'sm:max-w-lg',
          size === 'lg' && 'sm:max-w-2xl',
        )}
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-3 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-[22px] leading-tight">{title}</h2>
            {subtitle ? <p className="mt-1 text-[13px] text-muted">{subtitle}</p> : null}
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-icon -mt-1 -mr-1.5" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft bg-paper/60 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  )
}

/* -------------------------------------------------------------- Confirm */

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  description: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            {cancelLabel}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onConfirm} data-autofocus>
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="space-y-2 pb-2 text-[14px] leading-relaxed text-ink-2">{description}</div>
    </Modal>
  )
}

/* ---------------------------------------------------------------- Menu */

export interface MenuAction {
  label: string
  icon?: ReactNode
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
  selected?: boolean
}

export function Menu({
  actions,
  trigger,
  align = 'right',
}: {
  actions: MenuAction[]
  trigger: ReactNode
  align?: 'left' | 'right'
}) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="relative" ref={wrap}>
      <div onClick={() => setOpen((v) => !v)}>{trigger}</div>
      {open ? (
        <div
          className={cn(
            'animate-rise absolute top-full z-30 mt-1.5 w-56 rounded-2xl border border-line bg-card p-1.5 shadow-lift',
            align === 'right' ? 'right-0' : 'left-0',
          )}
          role="menu"
        >
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              disabled={action.disabled}
              className={cn('menu-item disabled:opacity-40', action.danger && 'text-clay-deep hover:bg-clay-soft')}
              onClick={() => {
                setOpen(false)
                action.onSelect()
              }}
            >
              {action.icon}
              <span className="flex-1 truncate">{action.label}</span>
              {action.selected ? <Check size={13} className="shrink-0 text-clay" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/* --------------------------------------------------------------- Avatar */

export function Avatar({
  email,
  name,
  size = 32,
  className,
}: {
  email?: string | null
  name?: string | null
  size?: number
  className?: string
}) {
  const label = name?.trim() || email?.trim() || '?'
  const palette = ['#c4553a', '#557a5c', '#c9902f', '#37667f', '#7a4b6b']
  const hash = [...label].reduce((acc, char) => acc + char.charCodeAt(0), 0)
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white',
        className,
      )}
      style={{
        width: size,
        height: size,
        background: palette[hash % palette.length],
        fontSize: size * 0.42,
        letterSpacing: '0.01em',
      }}
      title={name ? `${name}${email ? ` · ${email}` : ''}` : (email ?? undefined)}
      role="img"
      aria-label={name ?? email ?? 'Contributor'}
    >
      {initials(label)}
    </span>
  )
}

export function AvatarStack({
  people,
  size = 22,
  max = 3,
}: {
  people: Contributor[]
  size?: number
  max?: number
}) {
  const shown = people.slice(0, max)
  const extra = people.length - shown.length
  return (
    <span className="flex items-center gap-1">
      {shown.map((person) => (
        <Avatar
          key={person.id}
          name={person.name}
          size={size}
          className="ring-2 ring-card"
        />
      ))}
      {extra > 0 ? (
        <span
          className="flex items-center justify-center rounded-full bg-paper-2 font-semibold text-ink-2 ring-2 ring-card"
          style={{ height: size, minWidth: size, fontSize: size * 0.42 }}
          title={people
            .slice(max)
            .map((person) => person.name)
            .join(', ')}
        >
          +{extra}
        </span>
      ) : null}
    </span>
  )
}

/* ---------------------------------------------------------------- bits */

export function Switch({
  checked,
  onChange,
  label,
  tone = 'sage',
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  tone?: 'sage' | 'clay'
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200',
        checked ? (tone === 'sage' ? 'bg-sage' : 'bg-clay') : 'bg-line',
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 left-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-200',
          checked && 'translate-x-5',
        )}
      >
        {checked ? <Check size={11} className={tone === 'sage' ? 'text-sage' : 'text-clay'} /> : null}
      </span>
    </button>
  )
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: T; label: string; icon?: ReactNode }>
  value: T
  onChange: (next: T) => void
  label: string
}) {
  return (
    <div className="inline-flex rounded-full bg-paper-2 p-1" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium transition',
            value === option.value ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink',
          )}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function CurrencyPicker({
  value,
  onChange,
  currencies,
  disabled,
}: {
  value: string
  onChange: (code: string) => void
  currencies: string[]
  disabled?: boolean
}) {
  return (
    <div
      className="flex items-center gap-0.5 rounded-md border border-line bg-paper-2/70 p-0.5"
      role="group"
      aria-label="Price currency"
    >
      {currencies.map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => onChange(code)}
          aria-pressed={value === code}
          aria-label={code === 'ILS' ? 'Shekels' : code === 'USD' ? 'US dollars' : code}
          title={code}
          disabled={disabled}
          className={cn(
            'rounded px-1.5 py-0.5 text-[11px] leading-none font-semibold transition',
            value === code ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink',
          )}
        >
          {currencySymbol(code)}
        </button>
      ))}
    </div>
  )
}

export function EmojiTile({
  emoji,
  color,
  size = 48,
  rounded = 'rounded-2xl',
}: {
  emoji: string
  color: ListColor | string
  size?: number
  rounded?: string
}) {
  const { resolved } = useTheme()
  const theme = colorTheme(color, resolved === 'dark')
  return (
    <span
      className={cn('emoji-tile inline-flex shrink-0 items-center justify-center', rounded)}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(140deg, ${theme.from}, ${theme.to})`,
        fontSize: size * 0.48,
        lineHeight: 1,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.5)',
      }}
      aria-hidden
    >
      {emoji}
    </span>
  )
}

export function ProgressBar({
  checked,
  total,
  color,
  className,
}: {
  checked: number
  total: number
  color: ListColor | string
  className?: string
}) {
  const theme = colorTheme(color)
  const pct = total === 0 ? 0 : Math.round((checked / total) * 100)
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-track', className)}>
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${pct}%`, background: theme.solid }}
      />
    </div>
  )
}

export function CheckBadge({ checked, color, onClick, disabled }: {
  checked: boolean
  color: ListColor | string
  onClick: () => void
  disabled?: boolean
}) {
  const theme = colorTheme(color)
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      role="checkbox"
      aria-checked={checked}
      aria-label={checked ? 'Mark as not bought' : 'Mark as bought'}
      className={cn(
        'group/check flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px] border transition-all duration-150',
        checked ? 'border-transparent' : 'border-line-strong/80 bg-card hover:border-ink/40',
        disabled && !checked && 'cursor-default opacity-60',
        !disabled && 'active:scale-90',
      )}
      style={checked ? { background: theme.solid } : undefined}
    >
      <Check
        size={14}
        strokeWidth={3}
        className={cn('transition-all', checked ? 'animate-pop scale-100 text-white' : 'scale-50 text-transparent')}
      />
    </button>
  )
}

/** The "Bought" section that closes a list — a clear, quiet-but-solid divider. */
export function BoughtHeading({ count }: { count: number }) {
  return (
    <div className="mt-7 mb-2.5 flex items-center gap-2.5 px-1">
      <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-sage-soft text-sage ring-1 ring-sage/15">
        <Check size={14} strokeWidth={3} />
      </span>
      <span className="text-[13.5px] font-semibold tracking-[0.01em] text-ink">Bought</span>
      <span className="rounded-full bg-paper-2 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-ink-2 ring-1 ring-line-soft">
        {count}
      </span>
      <span className="h-px flex-1 bg-line" />
    </div>
  )
}

