import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { initials } from '../lib/utils'
import { fullBuildLabel } from '../lib/version'
import { useApp } from '../state/AppContext'
import { Avatar, Modal } from './ui'

/** Lets people put a real name on their contributions ("Meital Cohen" → MC). */
export function ProfileDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, updateProfileName } = useApp()
  const [name, setName] = useState(user?.name ?? '')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) setName(user?.name ?? '')
  }, [open, user?.name])

  const preview = initials(name.trim() || user?.email || '')

  async function save() {
    if (!name.trim()) return
    setBusy(true)
    try {
      await updateProfileName(name.trim())
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Your name"
      subtitle="Only the initials show on lists — the name appears on hover."
      size="sm"
      footer={
        <>
          <span className="flex flex-col gap-0.5 text-[11.5px] text-muted">
            <span>
              Initials: <span className="font-semibold text-ink-2">{preview}</span>
            </span>
            <span title="Version and build">Nexli {fullBuildLabel()}</span>
          </span>
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm px-4"
              onClick={() => void save()}
              disabled={busy || !name.trim()}
            >
              {busy ? <Loader2 size={13} className="animate-spin" /> : null}
              Save
            </button>
          </div>
        </>
      }
    >
      <div className="pb-1">
        <label className="label" htmlFor="profile-name">
          Full name
        </label>
        <div className="flex items-center gap-3">
          <Avatar name={name.trim() || user?.email} size={40} />
          <input
            id="profile-name"
            className="field"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Meital Cohen"
            maxLength={80}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void save()
            }}
          />
        </div>
        <p className="mt-2.5 text-[11.5px] leading-relaxed text-muted">
          For example, “Nimrod Vein” shows as <span className="font-semibold text-ink-2">NV</span> on the lists you
          create and the items you add.
        </p>
      </div>
    </Modal>
  )
}
