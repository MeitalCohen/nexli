import { ArrowUpRight, LogOut, MoreHorizontal, PencilLine, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ListSummary } from '../lib/types'
import { colorTheme } from '../lib/utils'
import { useTheme } from '../state/ThemeContext'
import { EmojiTile, Menu, ProgressBar } from './ui'

export function ListCard({
  list,
  onDelete,
  onRemove,
  dragHandle,
}: {
  list: ListSummary
  onDelete?: (list: ListSummary) => void
  onRemove?: (list: ListSummary) => void
  dragHandle?: ReactNode
}) {
  const { resolved } = useTheme()
  const theme = colorTheme(list.color, resolved === 'dark')
  const shared = list.role !== 'owner'
  const actions = onDelete || onRemove

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-3xl border border-line bg-card p-5 shadow-card transition-all duration-300 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift">
      <a href={`#/list/${list.id}`} className="absolute inset-0 z-0" aria-label={`Open ${list.title}`} />

      <div className="pointer-events-none relative z-10 flex h-full flex-col">
        <div className="flex items-start justify-between">
          <EmojiTile emoji={list.emoji} color={list.color} size={48} />
          {actions || dragHandle ? (
            <div className="pointer-events-auto -mt-1 -mr-1.5 flex items-center gap-0.5">
              {dragHandle}
              {actions ? (
              <Menu
                trigger={
                  <button type="button" className="btn btn-ghost btn-icon" aria-label={`Actions for ${list.title}`}>
                    <MoreHorizontal size={17} />
                  </button>
                }
                actions={[
                  {
                    label: 'Open list',
                    icon: <ArrowUpRight size={15} />,
                    onSelect: () => {
                      window.location.hash = `#/list/${list.id}`
                    },
                  },
                  onDelete
                    ? {
                        label: 'Delete list',
                        icon: <Trash2 size={15} />,
                        danger: true,
                        onSelect: () => onDelete(list),
                      }
                    : {
                        label: 'Remove from my lists',
                        icon: <LogOut size={15} />,
                        danger: true,
                        onSelect: () => onRemove?.(list),
                      },
                ]}
              />
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="mt-4">
          {list.subject ? (
            <p className="text-[10.5px] font-semibold tracking-[0.16em] text-muted uppercase">{list.subject}</p>
          ) : null}
          <h3 className="mt-1 line-clamp-1 text-[21px] leading-snug text-ink">{list.title}</h3>
        </div>

        <div className="mt-auto pt-5">
          <ProgressBar checked={list.checkedCount} total={list.itemCount} color={list.color} />
          <div className="mt-2.5 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              {list.coverImages.length ? (
                <div className="flex shrink-0 -space-x-2">
                  {list.coverImages.slice(0, 3).map((src, index) => (
                    <img
                      key={`${src}-${index}`}
                      src={src}
                      alt=""
                      loading="lazy"
                      className="h-6 w-6 rounded-full border-2 border-card object-cover"
                    />
                  ))}
                </div>
              ) : null}
              <p className="truncate text-[12px] text-muted">
                {list.itemCount === 0 ? 'Empty list' : `${list.checkedCount} bought · ${list.itemCount} total`}
              </p>
            </div>
            {shared ? (
              <span className="chip shrink-0" style={{ background: theme.soft, color: theme.ink }}>
                <PencilLine size={11} />
                {list.role === 'editor' ? 'Can edit' : 'View only'}
              </span>
            ) : (
              <ArrowUpRight
                size={16}
                className="shrink-0 text-line-strong transition-all duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink-2"
              />
            )}
          </div>
        </div>
      </div>
    </article>
  )
}
