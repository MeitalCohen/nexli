import type { ReactNode } from 'react'
import type { ShoppingList } from '../lib/types'
import { EmojiTile, ProgressBar } from './ui'

export function ListHeader({
  list,
  total,
  checked,
  canEdit,
  onSettings,
  actions,
  badge,
}: {
  list: ShoppingList
  total: number
  checked: number
  canEdit: boolean
  onSettings?: () => void
  actions?: ReactNode
  badge?: ReactNode
}) {
  const heading = (
    <>
      <span className="block text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">
        {list.subject || 'List'}
      </span>
      <span className="mt-1 flex items-baseline gap-2">
        <h1 className="text-[24px] leading-[1.12] sm:text-[38px]">{list.title}</h1>
      </span>
    </>
  )

  return (
    <section className="relative overflow-hidden rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <EmojiTile emoji={list.emoji} color={list.color} size={52} rounded="rounded-[17px]" />
          <div className="min-w-0 pt-0.5">
            {canEdit && onSettings ? (
              <button
                type="button"
                onClick={onSettings}
                className="group/title -mx-1 rounded-lg px-1 text-left transition hover:bg-paper-2/70"
                title="Edit list details"
              >
                {heading}
              </button>
            ) : (
              heading
            )}
            {badge ? <div className="mt-2">{badge}</div> : null}
          </div>
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>

      <div className="mt-5">
        <ProgressBar checked={checked} total={total} color={list.color} />
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
          <span className="font-medium text-ink-2">
            {checked} of {total} bought
          </span>
          <span className="text-line-strong">·</span>
          <span>{total - checked === 0 && total > 0 ? 'All done 🎉' : `${total - checked} left to find`}</span>
        </div>
      </div>
    </section>
  )
}
