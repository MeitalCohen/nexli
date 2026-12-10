import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { ShoppingList } from '../lib/types'
import { CURRENCIES, LIST_COLORS, LIST_EMOJIS, cn } from '../lib/utils'
import { useApp } from '../state/AppContext'
import { EmojiTile, Modal } from './ui'

export function ListFormDialog({
  open,
  list,
  onClose,
  onSaved,
}: {
  open: boolean
  list?: ShoppingList | null
  onClose: () => void
  onSaved: (list: ShoppingList) => void
}) {
  const { backend, notify } = useApp()
  const editing = Boolean(list)
  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState('')
  const [emoji, setEmoji] = useState('🛒')
  const [color, setColor] = useState<ShoppingList['color']>('clay')
  const [currency, setCurrency] = useState('USD')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setTitle(list?.title ?? '')
    setSubject(list?.subject ?? '')
    setEmoji(list?.emoji ?? '🛒')
    setColor(list?.color ?? 'clay')
    setCurrency(list?.currency ?? 'USD')
    setError(null)
    setBusy(false)
  }, [open, list])

  async function submit() {
    if (!title.trim()) {
      setError('Give your list a name.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (list) {
        const patch = { title: title.trim(), subject: subject.trim(), emoji, color, currency }
        await backend.updateList({ kind: 'own', listId: list.id }, patch)
        onSaved({ ...list, ...patch })
        notify('List updated.')
      } else {
        const created = await backend.createList({
          title: title.trim(),
          subject: subject.trim(),
          emoji,
          color,
          currency,
        })
        onSaved(created)
      }
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that list.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'List settings' : 'A new list'}
      subtitle={editing ? 'Name, colour and the little things.' : 'What are you collecting this time?'}
      footer={
        <>
          <span className="text-[11.5px] text-muted">You can change all of this later.</span>
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary btn-sm px-4" onClick={() => void submit()} disabled={busy}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : null}
              {editing ? 'Save' : 'Create list'}
            </button>
          </div>
        </>
      }
    >
      <div
        className="space-y-4 pb-1"
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            void submit()
          }
        }}
      >
        <div className="flex items-end gap-3">
          <EmojiTile emoji={emoji} color={color} size={56} rounded="rounded-[18px]" />
          <div className="min-w-0 flex-1">
            <label className="label" htmlFor="list-name">
              Name
            </label>
            <input
              id="list-name"
              className="field"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Board games"
              maxLength={120}
            />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="list-subject">
            Subject <span className="normal-case tracking-normal text-muted/70">optional</span>
          </label>
          <input
            id="list-subject"
            className="field"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            placeholder="Games night, kitchen restock, Noa's birthday…"
            maxLength={80}
          />
        </div>

        <div>
          <p className="label">Icon</p>
          <div className="grid grid-cols-10 gap-1">
            {LIST_EMOJIS.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setEmoji(option)}
                aria-label={`Use ${option}`}
                aria-pressed={emoji === option}
                className={cn(
                  'flex aspect-square items-center justify-center rounded-lg text-[17px] transition',
                  emoji === option ? 'bg-paper-2 ring-2 ring-clay/40' : 'hover:bg-paper-2',
                )}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
          <div>
            <p className="label">Colour</p>
            <div className="flex items-center gap-2">
              {LIST_COLORS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setColor(option.key)}
                  aria-label={option.label}
                  aria-pressed={color === option.key}
                  className={cn(
                    'h-8 w-8 rounded-full transition',
                    color === option.key ? 'ring-2 ring-ink/25 ring-offset-2' : 'hover:scale-105',
                  )}
                  style={{ background: option.solid }}
                />
              ))}
            </div>
          </div>
          <div>
            <label className="label" htmlFor="list-currency">
              Default currency
            </label>
            <select
              id="list-currency"
              className="field w-auto min-w-[9.5rem]"
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
            >
              {CURRENCIES.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.code} · {option.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10.5px] text-muted">New items start in this currency.</p>
          </div>
        </div>

        {error ? (
          <p className="rounded-xl bg-clay-soft/70 px-3 py-2 text-[12.5px] font-medium text-clay-deep">{error}</p>
        ) : null}
      </div>
    </Modal>
  )
}
