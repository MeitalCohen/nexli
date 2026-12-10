import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, Check, Loader2 } from 'lucide-react'
import { usePageTitle } from '../lib/title'
import { useApp } from '../state/AppContext'
import { initials } from '../lib/utils'
import type { OAuthProvider } from '../lib/types'
import { navigate } from '../lib/router'
import { EmojiTile, ProgressBar } from '../components/ui'
import { Logo } from '../components/TopBar'
import { ThemeToggle } from '../components/ThemeToggle'
import { getProviderAvailability, type ProviderAvailability } from '../lib/supabase'

function GoogleIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.57 5.57 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.69 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </svg>
  )
}

function FacebookIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#1877F2"
        d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.09 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.95.93-1.95 1.89v2.25h3.32l-.53 3.49h-2.79V24C19.61 23.09 24 18.1 24 12.07z"
      />
    </svg>
  )
}

function friendlyAuthError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes('invalid login credentials')) return 'That email and password do not match.'
  if (lower.includes('email not confirmed')) return 'Confirm your email address first — check your inbox.'
  if (lower.includes('already registered')) return 'That email already has an account. Try signing in.'
  if (lower.includes('password should be at least')) return 'Use at least 6 characters for your password.'
  if (lower.includes('rate limit')) return 'Too many attempts — give it a minute and try again.'
  if (lower.includes('invalid email')) return 'That email address does not look right.'
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'That sign-in method is not enabled yet — use your email below.'
  }
  return message
}

export function AuthPage() {
  const { signIn, signUp, signInWithProvider, user } = useApp()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [providerBusy, setProviderBusy] = useState<OAuthProvider | null>(null)
  const [providers, setProviders] = useState<ProviderAvailability | null>(null)
  usePageTitle(mode === 'signin' ? 'Sign in' : 'Create an account')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (user) navigate('#/')
  }, [user])

  useEffect(() => {
    let alive = true
    void getProviderAvailability().then((next) => {
      if (alive) setProviders(next)
    })
    return () => {
      alive = false
    }
  }, [])

  async function oauth(provider: OAuthProvider) {
    setError(null)
    setNotice(null)
    setProviderBusy(provider)
    try {
      await signInWithProvider(provider)
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : 'Could not start that sign-in.'))
      setProviderBusy(null)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setNotice(null)
    if (!email.includes('@')) {
      setError('Enter the email address you want to use.')
      return
    }
    if (mode === 'signup' && !name.trim()) {
      setError('Add your name so people know who you are.')
      return
    }
    if (password.length < 6) {
      setError('Use at least 6 characters for your password.')
      return
    }
    setBusy(true)
    try {
      if (mode === 'signin') {
        await signIn(email, password)
      } else {
        const result = await signUp(email, password, name.trim())
        if (result.needsConfirmation) {
          setNotice('Almost there — open the confirmation email, then sign in.')
          setMode('signin')
          setPassword('')
        }
      }
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : 'Something went wrong.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative flex min-h-dvh">
      <ThemeToggle floating className="fixed top-5 right-5 z-10" />
      <aside className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-paper-2 p-10 lg:flex xl:p-12">
        <div className="absolute -right-20 -bottom-24 h-96 w-96 rounded-full bg-clay/10 blur-3xl" />
        <div className="absolute -top-16 -left-10 h-64 w-64 rounded-full bg-sage/10 blur-2xl" />

        <a href="#/" className="relative flex w-fit items-center gap-2.5">
          <Logo />
          <span className="font-display text-[22px] font-semibold tracking-tight">tally</span>
        </a>

        <div className="relative max-w-sm">
          <h1 className="text-[40px] leading-[1.05] xl:text-[46px]">
            Every list,
            <br />
            one calm place.
          </h1>
          <p className="mt-3 text-[14px] leading-relaxed text-ink-2">
            Photos, notes, prices and who bought what. Share with a link — view only or full edit — and tick things off
            together.
          </p>

          <div className="mt-8 w-full max-w-[19rem] -rotate-2 rounded-3xl border border-line bg-card p-4 shadow-lift">
            <div className="flex items-center gap-3">
              <EmojiTile emoji="🎲" color="clay" size={40} />
              <div>
                <p className="text-[9.5px] font-semibold tracking-[0.15em] text-muted uppercase">Games night</p>
                <p className="font-display text-[18px] leading-tight">Board games</p>
              </div>
            </div>
            <div className="mt-3 space-y-1.5">
              {[
                { name: 'Catan', done: false },
                { name: 'Ticket to Ride', done: true },
                { name: 'Wingspan', done: false },
              ].map((row) => (
                <div key={row.name} className="flex items-center gap-2 text-[12px]">
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-[5px] border ${
                      row.done ? 'border-transparent bg-sage text-white' : 'border-line-strong bg-card'
                    }`}
                  >
                    {row.done ? <Check size={10} strokeWidth={3} /> : null}
                  </span>
                  <span className={row.done ? 'text-muted line-through' : 'text-ink'}>{row.name}</span>
                </div>
              ))}
            </div>
            <ProgressBar checked={1} total={3} color="clay" className="mt-3" />
          </div>
        </div>

        <p className="relative text-[11px] text-muted">Made for the things you collect.</p>
      </aside>

      <main className="flex flex-1 flex-col items-center justify-center px-5 py-12 sm:px-8">
        <div className="w-full max-w-[22rem]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <Logo />
            <span className="font-display text-[22px] font-semibold tracking-tight">tally</span>
          </div>

          <h2 className="text-[30px] leading-tight">{mode === 'signin' ? 'Welcome back' : 'Create an account'}</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
            {mode === 'signin'
              ? 'Sign in to pick up your lists where you left them.'
              : 'One account, all your lists, on every device.'}
          </p>

          {(providers?.google ?? true) || (providers?.facebook ?? true) ? (
            <>
              <div className="mt-6 space-y-2">
                {providers?.google ?? true ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-lg w-full justify-center gap-2.5"
                    onClick={() => void oauth('google')}
                    disabled={Boolean(providerBusy)}
                  >
                    {providerBusy === 'google' ? <Loader2 size={16} className="animate-spin" /> : <GoogleIcon />}
                    Continue with Google
                  </button>
                ) : null}
                {providers?.facebook ?? true ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-lg w-full justify-center gap-2.5"
                    onClick={() => void oauth('facebook')}
                    disabled={Boolean(providerBusy)}
                  >
                    {providerBusy === 'facebook' ? <Loader2 size={16} className="animate-spin" /> : <FacebookIcon />}
                    Continue with Facebook
                  </button>
                ) : null}
              </div>

              <div className="my-5 flex items-center gap-3">
                <span className="h-px flex-1 bg-line" />
                <span className="text-[10.5px] font-semibold tracking-[0.14em] text-muted uppercase">or use email</span>
                <span className="h-px flex-1 bg-line" />
              </div>
            </>
          ) : (
            <div className="mt-6" />
          )}

          <form className="space-y-3.5" onSubmit={submit}>
            {mode === 'signup' ? (
              <div>
                <label className="label" htmlFor="auth-name">
                  Your name
                </label>
                <input
                  id="auth-name"
                  className="field"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Meital Cohen"
                  autoComplete="name"
                  maxLength={80}
                />
                <p className="mt-1 text-[11px] text-muted">
                  Your initials ({name.trim() ? initials(name) : '—'}) show on lists and items.
                </p>
              </div>
            ) : null}
            <div>
              <label className="label" htmlFor="auth-email">
                Email
              </label>
              <input
                id="auth-email"
                className="field"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="auth-password">
                Password
              </label>
              <input
                id="auth-password"
                className="field"
                type="password"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={mode === 'signin' ? 'Your password' : 'At least 6 characters'}
                required
                minLength={6}
              />
            </div>

            {error ? (
              <p className="rounded-xl bg-clay-soft/70 px-3 py-2 text-[12.5px] font-medium text-clay-deep">{error}</p>
            ) : null}
            {notice ? (
              <p className="rounded-xl bg-sage-soft px-3 py-2 text-[12.5px] font-medium text-sage">{notice}</p>
            ) : null}

            <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : null}
              {mode === 'signin' ? 'Sign in' : 'Create account'}
              {!busy ? <ArrowRight size={15} /> : null}
            </button>
          </form>

          <p className="mt-5 text-center text-[13px] text-muted">
            {mode === 'signin' ? 'New here?' : 'Already have an account?'}{' '}
            <button
              type="button"
              className="font-medium text-clay underline-offset-2 hover:underline"
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin')
                setError(null)
                setNotice(null)
              }}
            >
              {mode === 'signin' ? 'Create an account' : 'Sign in'}
            </button>
          </p>

          <p className="mt-10 text-center text-[11px] leading-relaxed text-muted">
            Your lists stay yours — share links can be switched off at any time.
          </p>
        </div>
      </main>
    </div>
  )
}
