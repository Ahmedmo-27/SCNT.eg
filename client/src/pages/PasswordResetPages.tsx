import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Layout } from '../components/layout/Layout'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EightPointStar } from '../components/ui/EightPointStar'
import { useI18n } from '../i18n/I18nContext'
import { requestPasswordReset, resetPassword } from '../services/authApi'

const labelClass = 'mb-2 block text-xs font-medium uppercase tracking-[0.2em] text-scnt-text-muted'
const inputClass =
  'w-full rounded-xl border border-scnt-border/70 bg-scnt-bg px-4 py-3 text-scnt-text outline-none transition-colors focus:border-scnt-text/60 disabled:opacity-60'

function Shell({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  const { t } = useI18n()
  return (
    <Layout>
      <div className="mx-auto flex w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto w-full max-w-xl">
          <header className="text-center">
            <p className="mb-3 inline-flex items-center gap-2 text-xs uppercase tracking-[0.3em] text-scnt-text-muted">
              <EightPointStar size={9} className="opacity-45" />
              {t('verify.kicker')}
            </p>
            <h1 className="font-serif text-4xl text-scnt-text sm:text-5xl">{title}</h1>
            <p className="mt-4 text-scnt-text-muted">{sub}</p>
          </header>
          <Card asMotion={false} className="mt-8 p-6 sm:p-8">
            {children}
          </Card>
        </div>
      </div>
    </Layout>
  )
}

function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-scnt-text" role="alert">
      {children}
    </p>
  )
}

export function ForgotPasswordPage() {
  const { t } = useI18n()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [phase, setPhase] = useState<'idle' | 'loading' | 'sent' | 'error'>('idle')
  const loading = phase === 'loading'

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPhase('loading')
    try {
      await requestPasswordReset(email.trim())
      setPhase('sent')
    } catch {
      setPhase('error')
    }
  }

  return (
    <Shell title={t('forgot.title')} sub={t('forgot.sub')}>
      {phase === 'sent' ? (
        <p className="text-center text-scnt-text" role="status">
          {t('forgot.sent', { email: email.trim() })}
        </p>
      ) : (
        <form className="space-y-5" onSubmit={onSubmit}>
          <div>
            <label htmlFor="email" className={labelClass}>
              {t('login.email')}
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              disabled={loading}
              className={inputClass}
              placeholder={t('login.phEmail')}
            />
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? t('forgot.sending') : t('forgot.send')}
          </Button>
        </form>
      )}
      {phase === 'error' ? <ErrorNote>{t('forgot.fail')}</ErrorNote> : null}
      <p className="mt-6 text-center text-sm">
        <Link to="/login" state={location.state} className="text-scnt-text underline-offset-4 hover:underline">
          {t('verify.toLogin')}
        </Link>
      </p>
    </Shell>
  )
}

export function ResetPasswordPage() {
  const { t } = useI18n()
  const token = new URLSearchParams(useLocation().hash.slice(1)).get('token') ?? ''
  const [password, setPassword] = useState('')
  const [phase, setPhase] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const loading = phase === 'loading'

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPhase('loading')
    try {
      await resetPassword(token, password)
      setPhase('done')
    } catch {
      setPhase('error')
    }
  }

  return (
    <Shell title={t('reset.title')} sub={t('reset.sub')}>
      {phase === 'done' ? (
        <div className="space-y-4 text-center">
          <p className="text-scnt-text" role="status">
            {t('reset.done')}
          </p>
          <Button to="/login" className="w-full sm:w-auto">
            {t('verify.toLogin')}
          </Button>
        </div>
      ) : token ? (
        <form className="space-y-5" onSubmit={onSubmit}>
          <div>
            <label htmlFor="password" className={labelClass}>
              {t('reset.password')}
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              disabled={loading}
              className={inputClass}
              placeholder={t('reg.phPass')}
            />
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? t('reset.saving') : t('reset.save')}
          </Button>
        </form>
      ) : null}
      {phase === 'error' || !token ? (
        <>
          <ErrorNote>{t('reset.fail')}</ErrorNote>
          <p className="mt-6 text-center text-sm">
            <Link to="/forgot-password" className="text-scnt-text underline-offset-4 hover:underline">
              {t('reset.newLink')}
            </Link>
          </p>
        </>
      ) : null}
    </Shell>
  )
}
