import { Check, LogOut, UserRound } from 'lucide-react'
import { useApp } from '../state/AppContext'
import { Avatar, Menu } from './ui'
import { ThemeToggle } from './ThemeToggle'
import { navigate } from '../lib/router'
import { useState } from 'react'
import { ProfileDialog } from './ProfileDialog'

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-[11px] bg-clay text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_6px_14px_-8px_rgba(164,67,43,0.9)]"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <Check size={size * 0.55} strokeWidth={3.2} />
    </span>
  )
}

export function TopBar({ minimal = false }: { minimal?: boolean }) {
  const { mode, user, signOut } = useApp()
  const [profileOpen, setProfileOpen] = useState(false)

  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex h-[62px] w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <a href="#/" className="flex items-center gap-2.5" aria-label="Gather home">
          <Logo />
          <span className="font-display text-[21px] font-semibold tracking-tight text-ink">gather</span>
        </a>

        {!minimal ? (
          <div className="flex items-center gap-2">
            <ThemeToggle />
            {mode === 'local' ? (
              <span
                className="hidden items-center gap-2 rounded-full border border-line bg-card px-3 py-1.5 text-[12px] font-medium text-ink-2 sm:inline-flex"
                title="This demo saves everything in this browser. Connect Supabase for accounts and sharing."
              >
                <span className="h-1.5 w-1.5 rounded-full bg-sage" />
                Saved in this browser
              </span>
            ) : null}

            {user ? (
              <Menu
                trigger={
                  <button
                    type="button"
                    className="flex items-center gap-2 rounded-full border border-line bg-card py-1 pr-2.5 pl-1 transition hover:bg-paper-2"
                    aria-label="Account menu"
                  >
                    <Avatar email={user.email} name={user.name} size={28} />
                    <span className="hidden max-w-[13rem] truncate text-[12.5px] font-medium text-ink-2 sm:block">
                      {user.name || user.email}
                    </span>
                  </button>
                }
                actions={[
                  {
                    label: 'Your name',
                    icon: <UserRound size={15} />,
                    onSelect: () => setProfileOpen(true),
                  },
                  ...(mode === 'cloud'
                    ? [
                        {
                          label: 'Sign out',
                          icon: <LogOut size={15} />,
                          onSelect: () => {
                            void signOut().then(() => navigate('#/auth'))
                          },
                        },
                      ]
                    : []),
                ]}
              />
            ) : null}
          </div>
        ) : null}
      </div>
      <ProfileDialog open={profileOpen} onClose={() => setProfileOpen(false)} />
    </header>
  )
}
