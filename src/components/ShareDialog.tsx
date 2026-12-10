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
  Users,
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
  const canManage = list.role === 'owner'
  const [link, setLink] = useState<ShareLink | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(false)
  const [working, setWorking] = useState(false)
  const [memberBusy, setMemberBusy] = useState<string | null>(null)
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
    setMembers([])
    setLink(null)
    setSnapshot(null)

    if (mode === 'local') {
      if (canManage) {
        void encodeSnapshot(buildSnapshot(list, items)).then((payload) => {
          if (alive) setSnapshot(snapshotUrl(payload))
        })
      }
      void backend
        .listMembers(list.id)
        .then((people) => {
          if (alive) setMembers(people)
        })
        .catch(() => {
          /* the demo has nobody else yet */
        })
      return () => {
        alive = false
      }
    }

    setLoading(true)
    void (async () => {
      try {
        const [people, existing] = await Promise.all([
          backend.listMembers(list.id),
          canManage ? backend.getShareLink(list.id) : Promise.resolve(null),
        ])
        if (!alive) return
        setMembers(people)
        if (!canManage) return
        if (existing) {
          setLink(existing)
        } else {
          const created = await backend.setShareLink(list.id, 'viewer', true)
          if (alive) setLink(created)
        }
      } catch (err) {
        if (alive) notify(err instanceof Error ? err.message : 'Could not load who has access.', 'error')
      } finally {
        if (alive) setLoading(false)
      }
    })()

    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, list.id, mode, canManage])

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
    if (members.some((member) => member.email.toLowerCase() === email)) {
      setInviteError('They already have access — change their permission below instead.')
      return
    }
    setInviteError(null)
    setMemberBusy('invite')
    try {
      await backend.addMember(list.id, email, inviteRole)
      setMembers(await backend.listMembers(list.id))
      setInviteEmail('')
      notify(
        mode === 'cloud'
          ? `${email} can ${inviteRole === 'editor' ? 'edit' : 'view'} this list once they sign in.`
          : `${email} was added — demo permission, saved in this browser.`,
      )
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Could not add that person.')
    } finally {
      setMemberBusy(null)
    }
  }

  async function changeMemberRole(email: string, role: Member['role']) {
    if (memberBusy) return
    const previous = members
    setMemberBusy(email)
    setMembers((current) => current.map((member) => (member.email === email ? { ...member, role } : member)))
    try {
      await backend.updateMemberRole(list.id, email, role)
      notify(role === 'editor' ? `${email} can now edit this list.` : `${email} now has view-only access.`)
    } catch (err) {
      setMembers(previous)
      notify(err instanceof Error ? err.message : 'Could not change their access.', 'error')
    } finally {
      setMemberBusy(null)
    }
  }

  async function remove(email: string) {
    if (memberBusy) return
    const previous = members
    setMemberBusy(email)
    setMembers((current) => current.filter((member) => member.email !== email))
    try {
      await backend.removeMember(list.id, email)
      notify(`${email} no longer has access.`)
    } catch (err) {
      setMembers(previous)
      notify(err instanceof Error ? err.message : 'Could not remove them.', 'error')
    } finally {
      setMemberBusy(null)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={canManage ? `Share “${list.title}”` : 'Who has access'}
      subtitle={
        canManage
          ? 'Invite people, and choose what each of them can do.'
          : `“${list.title}” was shared with you.`
      }
      size="md"
      footer={
        <>
          <p className="hidden text-[11.5px] text-muted sm:block">
            {canManage
              ? mode === 'cloud'
                ? 'Only people you invite can open this list.'
                : 'Demo mode saves these permissions in this browser.'
              : 'Only the owner can change who has access.'}
          </p>
          <button type="button" className="btn btn-secondary btn-sm ml-auto px-4" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="space-y-5 pb-1">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-muted">
            <Loader2 size={15} className="animate-spin" />
            Loading who has access…
          </div>
        ) : null}

        {!loading && canManage ? (
          <section>
            <p className="flex items-center gap-1.5 text-[13.5px] font-medium text-ink">
              <UserPlus size={15} className="text-clay" />
              Invite people
            </p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                className="field flex-1"
                type="email"
                value={inviteEmail}
                onChange={(event) => {
                  setInviteEmail(event.target.value)
                  if (inviteError) setInviteError(null)
                }}
                placeholder="friend@email.com"
                aria-label="Invite email address"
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
                disabled={memberBusy === 'invite'}
              >
                {memberBusy === 'invite' ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
                Invite
              </button>
            </div>
            {inviteError ? <p className="mt-1.5 text-[12px] text-clay-deep">{inviteError}</p> : null}
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              {mode === 'cloud'
                ? 'They get access the moment they sign in with this address. We do not send the email for you — paste the share link into WhatsApp or your mail app.'
                : 'Saved in this browser only. Connect Supabase to give real people access with their own accounts.'}
            </p>
          </section>
        ) : null}

        {!loading ? (
          <section className={canManage ? 'border-t border-line-soft pt-4' : ''}>
            {canManage ? (
              <p className="flex items-center gap-1.5 text-[13.5px] font-medium text-ink">
                <ShieldCheck size={15} className="text-sage" />
                People with access
              </p>
            ) : null}

            <div className={canManage ? 'mt-2.5 space-y-1.5' : 'space-y-1.5'}>
              <div className="flex items-center gap-2.5 rounded-xl border border-line-soft bg-paper/40 px-2.5 py-2">
                <Avatar
                  name={canManage ? user?.name : list.ownerName}
                  email={canManage ? user?.email : null}
                  size={28}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-medium text-ink">
                    {canManage ? user?.email : (list.ownerName || 'The owner')}
                  </p>
                  <p className="text-[11px] text-muted">{canManage ? 'You · owner' : 'Owner'}</p>
                </div>
                <span className="chip bg-paper-2 text-ink-2">Owner</span>
              </div>

              {members.map((member) => (
                <div
                  key={member.email}
                  className="flex items-center gap-2.5 rounded-xl border border-line-soft px-2.5 py-2"
                >
                  <Avatar name={member.name} email={member.email} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] text-ink">{member.name || member.email}</p>
                    {member.name ? <p className="truncate text-[11px] text-muted">{member.email}</p> : null}
                  </div>
                  {canManage ? (
                    <>
                      <select
                        value={member.role}
                        onChange={(event) =>
                          void changeMemberRole(member.email, event.target.value as Member['role'])
                        }
                        disabled={Boolean(memberBusy)}
                        className="rounded-lg border border-line bg-card px-1.5 py-1 text-[11.5px] text-ink-2 outline-none hover:border-line-strong disabled:opacity-60"
                        aria-label={`Access for ${member.email}`}
                      >
                        <option value="viewer">Can view</option>
                        <option value="editor">Can edit</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => void remove(member.email)}
                        disabled={Boolean(memberBusy)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition hover:bg-clay-soft hover:text-clay-deep disabled:opacity-50"
                        aria-label={`Remove ${member.email}`}
                        title="Remove access"
                      >
                        <Trash2 size={13} />
                      </button>
                    </>
                  ) : (
                    <span className="chip bg-paper-2 text-ink-2">
                      {member.role === 'editor' ? 'Can edit' : 'Can view'}
                    </span>
                  )}
                </div>
              ))}

              {members.length === 0 ? (
                <p className="flex items-center gap-2 rounded-xl border border-dashed border-line px-2.5 py-2.5 text-[12px] text-muted">
                  <Users size={14} className="shrink-0" />
                  {canManage
                    ? 'Only you have access so far — invite someone above.'
                    : 'Only the owner has access so far.'}
                </p>
              ) : null}
            </div>
          </section>
        ) : null}

        {!loading && canManage && mode === 'cloud' ? (
          <section className="border-t border-line-soft pt-4">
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

        {!loading && canManage && mode === 'local' ? (
          <section className="border-t border-line-soft pt-4">
            <div className="rounded-2xl border border-amber/30 bg-amber-soft/50 p-3.5">
              <p className="flex items-center gap-1.5 text-[13px] font-medium text-amber-ink">
                <Link2 size={14} />
                A read-only copy, in the link itself
              </p>
              <p className="mt-1 text-[12px] leading-relaxed text-amber-ink/85">
                This demo keeps lists in your browser. The link below carries a snapshot, so anyone can open it and
                import it as their own — as many times as they like. Live permissions need the cloud version.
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
      </div>
    </Modal>
  )
}
