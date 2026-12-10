import { useEffect, useState } from 'react'
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react'
import type { Item, Member, ShareLink, ShoppingList } from '../lib/types'
import { buildSnapshot, encodeSnapshot, snapshotUrl } from '../lib/snapshot'
import { formatDate, isEmail } from '../lib/utils'
import { useApp } from '../state/AppContext'
import { Avatar, Modal, Segmented, Switch } from './ui'

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  }
}

export function ShareDialog({
  open,
  onClose,
  list,
  items,
}: {
  open: boolean
  onClose: () => void
  list: ShoppingList
  items: Item[]
}) {
  const { backend, user, mode, notify } = useApp()
  const [link, setLink] = useState<ShareLink | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(false)
  const [working, setWorking] = useState(false)
  const [copied, setCopied] = useState<'link' | 'snapshot' | null>(null)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<Member['role']>('viewer')
  const [inviteError, setInviteError] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<string | null>(null)

  const url = link ? `${window.location.origin}${window.location.pathname}#/s/${link.token}` : ''
  const shareUrl = mode === 'cloud' ? url : (snapshot ?? '')
  const shareText = `${list.emoji} ${list.title}${list.subject ? ` · ${list.subject}` : ''}\n${shareUrl}`

  useEffect(() => {
    if (!open) return
    let alive = true
    setCopied(null)
    setInviteError(null)
    setInviteEmail('')

    if (mode === 'local') {
      void encodeSnapshot(buildSnapshot(list, items)).then((payload) => {
        if (alive) setSnapshot(snapshotUrl(payload))
      })
      return () => {
        alive = false
      }
    }

    setLoading(true)
    void (async () => {
      try {
        const [existing, people] = await Promise.all([
          backend.getShareLink(list.id),
          backend.listMembers(list.id),
        ])
        if (!alive) return
        setMembers(people)
        if (existing) {
          setLink(existing)
        } else {
          const created = await backend.setShareLink(list.id, 'viewer', true)
          if (alive) setLink(created)
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Could not set up sharing.', 'error')
      } finally {
        if (alive) setLoading(false)
      }
    })()

    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, list.id, mode])

  async function handleCopy(kind: 'link' | 'snapshot') {
    const value = kind === 'link' ? url : shareUrl
    if (!value) return
    if (await copyText(value)) {
      setCopied(kind)
      window.setTimeout(() => setCopied(null), 2000)
    } else {
      notify('Copying was blocked — select the link and copy it manually.', 'error')
    }
  }

  async function changeRole(role: ShareLink['role']) {
    if (!link || working) return
    setWorking(true)
    try {
      const next = await backend.setShareLink(list.id, role, true)
      setLink(next)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not change the link.', 'error')
    } finally {
      setWorking(false)
    }
  }

  async function rotateLink() {
    if (!link || working) return
    setWorking(true)
    try {
      const next = await backend.rotateShareLink(list.id, link.role)
      setLink(next)
      setCopied(null)
      notify('A fresh one-time link is ready.')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create a new link.', 'error')
    } finally {
      setWorking(false)
    }
  }

  async function toggleLink(enabled: boolean) {
    if (working) return
    setWorking(true)
    try {
      if (!enabled) {
        await backend.setShareLink(list.id, link?.role ?? 'viewer', false)
        setLink(null)
      } else {
        const next = await backend.setShareLink(list.id, 'viewer', true)
        setLink(next)
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update the link.', 'error')
    } finally {
      setWorking(false)
    }
  }

  async function invite() {
    const email = inviteEmail.trim().toLowerCase()
    if (!isEmail(email)) {
      setInviteError('That does not look like an email address.')
      return
    }
    if (user && email === user.email.toLowerCase()) {
      setInviteError('That is you — you already own this list.')
      return
    }
    setInviteError(null)
    setWorking(true)
    try {
      await backend.addMember(list.id, email, inviteRole)
      setMembers(await backend.listMembers(list.id))
      setInviteEmail('')
      notify(`Invited ${email}.`)
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Could not send that invite.')
    } finally {
      setWorking(false)
    }
  }

  async function changeMemberRole(email: string, role: Member['role']) {
    setWorking(true)
    try {
      await backend.updateMemberRole(list.id, email, role)
      setMembers((current) => current.map((m) => (m.email === email ? { ...m, role } : m)))
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not change their access.', 'error')
    } finally {
      setWorking(false)
    }
  }

  async function remove(email: string) {
    setWorking(true)
    try {
      await backend.removeMember(list.id, email)
      setMembers((current) => current.filter((m) => m.email !== email))
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not remove them.', 'error')
    } finally {
      setWorking(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Share “${list.title}”`}
      subtitle={
        mode === 'cloud'
          ? 'Send a one-time link, or bring someone in to help.'
          : 'Send a read-only copy, or bring someone in to help.'
      }
      size="md"
      footer={
        <>
          <p className="hidden text-[11.5px] text-muted sm:block">
            {mode === 'cloud' ? 'One-time links work without an account.' : 'Demo mode: the link carries a copy of the list.'}
          </p>
          <button type="button" className="btn btn-secondary btn-sm px-4" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="space-y-5 pb-1">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-muted">
            <Loader2 size={15} className="animate-spin" />
            Preparing your link…
          </div>
        ) : null}

        {!loading && mode === 'cloud' ? (
          <section>
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-full bg-paper-2 text-ink-2">
                  <Link2 size={15} />
                </span>
                <div>
                  <p className="text-[13.5px] font-medium text-ink">One-time link</p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
                    {link
                      ? link.usedAt
                        ? 'This link has been opened, so it can no longer be used.'
                        : link.role === 'editor'
                          ? 'Can add, tick off and edit everything — for one open.'
                          : 'Can read the list and see what is bought — for one open.'
                      : 'Turn on to create a link that works once, without an account.'}
                  </p>
                </div>
              </div>
              <Switch checked={Boolean(link)} onChange={(next) => void toggleLink(next)} label="One-time link" />
            </div>

            {link ? (
              <div className="animate-rise mt-3 space-y-2.5">
                <Segmented
                  label="Link permission"
                  value={link.role}
                  onChange={(role) => void changeRole(role)}
                  options={[
                    { value: 'viewer', label: 'Can view' },
                    { value: 'editor', label: 'Can edit' },
                  ]}
                />

                {link.usedAt ? (
                  <div className="rounded-xl border border-amber/30 bg-amber-soft/50 p-3">
                    <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-amber-ink">
                      <Clock size={13} />
                      Opened and expired
                    </p>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-amber-ink/85">
                      Opened {formatDate(link.usedAt)}. The person who opened it keeps access in their browser —
                      create a new link if someone else needs the list.
                    </p>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm mt-2.5"
                      onClick={() => void rotateLink()}
                      disabled={working}
                    >
                      <RefreshCw size={13} />
                      Create a new link
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2 rounded-xl border border-line bg-paper/60 p-1 pl-3">
                      <Link2 size={14} className="shrink-0 text-muted" />
                      <input
                        readOnly
                        value={url}
                        onFocus={(event) => event.currentTarget.select()}
                        className="min-w-0 flex-1 bg-transparent py-1.5 text-[12.5px] text-ink-2 outline-none"
                        aria-label="Share link"
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm shrink-0"
                        onClick={() => void handleCopy('link')}
                      >
                        {copied === 'link' ? <Check size={13} className="text-sage" /> : <Copy size={13} />}
                        {copied === 'link' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="text-[11px] leading-relaxed text-muted">
                      This link can be opened once. As soon as someone opens it, it expires — only they keep access.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-secondary btn-sm flex-1"
                      >
                        <MessageCircle size={13} className="text-[#25D366]" />
                        WhatsApp
                      </a>
                      <a
                        href={`mailto:?subject=${encodeURIComponent(`Nexli list: ${list.title}`)}&body=${encodeURIComponent(shareText)}`}
                        className="btn btn-secondary btn-sm flex-1"
                      >
                        <Mail size={13} />
                        Email
                      </a>
                    </div>
                  </>
                )}
              </div>
            ) : null}
          </section>
        ) : null}

        {!loading && mode === 'local' ? (
          <section>
            <div className="rounded-2xl border border-amber/30 bg-amber-soft/50 p-3.5">
              <p className="flex items-center gap-1.5 text-[13px] font-medium text-amber-ink">
                <Link2 size={14} />
                A read-only copy, in the link itself
              </p>
              <p className="mt-1 text-[12px] leading-relaxed text-amber-ink/85">
                This demo keeps lists in your browser. The link below carries a snapshot, so anyone can open it and
                import it as their own — as many times as they like. One-time links and live editing need the cloud
                version.
              </p>
            </div>

            <div
              className="mt-3 flex items-center gap-3 rounded-xl border border-line bg-paper/50 p-2.5"
              data-share-url={shareUrl}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-card text-ink-2">
                <Link2 size={15} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-medium text-ink">A copy of “{list.title}”</p>
                <p className="text-[11px] text-muted">
                  {items.length} items · {snapshot ? `${Math.max(1, Math.round(shareUrl.length / 1024))} KB link` : 'packing…'} · no
                  account needed
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm shrink-0"
                onClick={() => void handleCopy('snapshot')}
                disabled={!snapshot}
              >
                {copied === 'snapshot' ? <Check size={13} className="text-sage" /> : <Copy size={13} />}
                {copied === 'snapshot' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary btn-sm flex-1"
              >
                <MessageCircle size={13} className="text-[#25D366]" />
                WhatsApp
              </a>
              <a
                href={`mailto:?subject=${encodeURIComponent(`Nexli list: ${list.title}`)}&body=${encodeURIComponent(shareText)}`}
                className="btn btn-secondary btn-sm flex-1"
              >
                <Mail size={13} />
                Email
              </a>
              <a
                href={snapshot ?? '#'}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost btn-sm px-2.5"
                aria-label="Preview the snapshot"
              >
                <ExternalLink size={13} />
              </a>
            </div>
          </section>
        ) : null}

        {!loading && mode === 'cloud' ? (
          <section className="border-t border-line-soft pt-4">
            <p className="flex items-center gap-1.5 text-[13.5px] font-medium text-ink">
              <ShieldCheck size={15} className="text-sage" />
              People with access
            </p>

            <div className="mt-2.5 space-y-1.5">
              <div className="flex items-center gap-2.5 rounded-xl border border-line-soft bg-paper/40 px-2.5 py-2">
                <Avatar email={user?.email ?? 'you@local'} size={28} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-medium text-ink">{user?.email}</p>
                  <p className="text-[11px] text-muted">You</p>
                </div>
                <span className="chip bg-paper-2 text-ink-2">Owner</span>
              </div>

              {members.map((member) => (
                <div
                  key={member.email}
                  className="flex items-center gap-2.5 rounded-xl border border-line-soft px-2.5 py-2"
                >
                  <Avatar email={member.email} size={28} />
                  <p className="min-w-0 flex-1 truncate text-[12.5px] text-ink">{member.email}</p>
                  <select
                    value={member.role}
                    onChange={(event) => void changeMemberRole(member.email, event.target.value as Member['role'])}
                    className="rounded-lg border border-line bg-card px-1.5 py-1 text-[11.5px] text-ink-2 outline-none hover:border-line-strong"
                    aria-label={`Access for ${member.email}`}
                  >
                    <option value="viewer">Can view</option>
                    <option value="editor">Can edit</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void remove(member.email)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition hover:bg-clay-soft hover:text-clay-deep"
                    aria-label={`Remove ${member.email}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                className="field flex-1"
                type="email"
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                placeholder="friend@email.com"
                autoComplete="off"
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void invite()
                }}
              />
              <select
                value={inviteRole}
                onChange={(event) => setInviteRole(event.target.value as Member['role'])}
                className="field w-full sm:w-auto"
                aria-label="Invite permission"
              >
                <option value="viewer">Can view</option>
                <option value="editor">Can edit</option>
              </select>
              <button
                type="button"
                className="btn btn-primary btn-md shrink-0"
                onClick={() => void invite()}
                disabled={working}
              >
                <UserPlus size={14} />
                Invite
              </button>
            </div>
            {inviteError ? <p className="mt-1.5 text-[12px] text-clay-deep">{inviteError}</p> : null}
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              They get access the moment they sign in with this email address. We do not send emails for you — paste the
              link into WhatsApp or your mail app.
            </p>
          </section>
        ) : null}
      </div>
    </Modal>
  )
}
