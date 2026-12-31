import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AccountSubpage } from '../components/profile/AccountSubpage'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { StarLoader } from '../components/ui/StarLoader'
import { EGYPT_GOVERNORATES, getCitiesForGovernorate, locationOptions } from '../data/egyptLocations'
import { useI18n } from '../i18n/I18nContext'
import type { Locale } from '../i18n/types'
import { getStoredAuthToken, setStoredAuthToken } from '../lib/authStorage'
import { changePassword, fetchProfile, resendVerificationEmail, updateProfile, type AuthUser } from '../services/authApi'

const fieldClass =
  'w-full rounded-xl border border-scnt-border/70 bg-scnt-bg px-4 py-3 text-sm text-scnt-text outline-none transition-colors focus:border-scnt-text/60 disabled:cursor-not-allowed disabled:opacity-50'
const labelClass = 'mb-2 block text-sm font-medium text-scnt-text'

function formatJoinedDate(createdAt: string | undefined, locale: Locale): string | null {
  if (!createdAt) return null
  const d = new Date(createdAt)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-EG', { year: 'numeric', month: 'long', day: 'numeric' })
}

function inferGovernorate(profile: AuthUser): string {
  const g = profile.address?.addressLine2?.trim()
  return g && (EGYPT_GOVERNORATES as readonly string[]).includes(g) ? g : ''
}

function VerifyEmail({ emailChanged, onVerified }: { emailChanged: boolean; onVerified: () => void }) {
  const { t } = useI18n()
  // The server sends a new link itself when the email changes.
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>(emailChanged ? 'sent' : 'idle')

  const send = async () => {
    setStatus('sending')
    try {
      const { alreadyVerified } = await resendVerificationEmail()
      setStatus('sent')
      if (alreadyVerified) onVerified()
    } catch {
      setStatus('error')
    }
  }

  return (
    <div className="mt-2 rounded-xl bg-scnt-bg-muted/60 px-4 py-3 text-sm text-scnt-text-muted">
      <p role="status">
        {t(status === 'sent' ? 'profile.verify.sent' : status === 'error' ? 'profile.verify.fail' : 'profile.verify.needed')}
      </p>
      {status === 'sent' ? null : (
        <button
          type="button"
          onClick={() => void send()}
          disabled={status === 'sending'}
          className="mt-1 py-1 font-medium text-scnt-text underline underline-offset-4 disabled:opacity-50"
        >
          {t(status === 'sending' ? 'profile.verify.sending' : 'profile.verify.send')}
        </button>
      )}
    </div>
  )
}

function DetailsForm({ initial }: { initial: AuthUser }) {
  const { t, locale } = useI18n()
  const [profile, setProfile] = useState(initial)
  const [name, setName] = useState(initial.full_name)
  const [email, setEmail] = useState(initial.email)
  const [phone, setPhone] = useState(initial.address?.phone?.trim() ?? '')
  const [line1, setLine1] = useState(initial.address?.addressLine1?.trim() ?? '')
  const [governorate, setGovernorate] = useState(() => inferGovernorate(initial))
  const [city, setCity] = useState(initial.address?.city?.trim() ?? '')
  const [postal, setPostal] = useState(initial.address?.postalCode?.trim() ?? '')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const cityOptions = useMemo(() => getCitiesForGovernorate(governorate), [governorate])
  const joined = formatJoinedDate(profile.createdAt, locale)

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setSaved(false)
    setError(null)
    try {
      const updated = await updateProfile({
        full_name: name.trim(),
        email: email.trim(),
        address: {
          fullName: name.trim(),
          phone: phone.trim(),
          addressLine1: line1.trim(),
          city: city.trim(),
          addressLine2: governorate.trim(),
          postalCode: postal.trim(),
        },
      })
      setProfile(updated)
      setEmail(updated.email)
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('profile.saveFail'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card asMotion={false} className="sm:p-8">
      <form className="grid gap-5 sm:grid-cols-2" onSubmit={handleSave} onChange={() => setSaved(false)}>
        <div className="sm:col-span-2">
          <label htmlFor="profile-name" className={labelClass}>
            {t('reg.fullName')}
          </label>
          <input
            id="profile-name"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor="profile-email" className={labelClass}>
            {t('profile.email')}
          </label>
          <input
            id="profile-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className={fieldClass}
          />
          {profile.isEmailVerified === false ? (
            <VerifyEmail
              key={profile.email}
              emailChanged={profile.email !== initial.email}
              onVerified={() => setProfile((p) => ({ ...p, isEmailVerified: true }))}
            />
          ) : null}
        </div>
        <div>
          <label htmlFor="profile-phone" className={labelClass}>
            {t('profile.phone')}
          </label>
          <input
            id="profile-phone"
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={fieldClass}
            placeholder={t('reg.phPhone')}
          />
        </div>
        <h2 className="mt-3 font-serif text-2xl text-scnt-text sm:col-span-2">{t('profile.address')}</h2>
        <div className="sm:col-span-2">
          <label htmlFor="profile-line1" className={labelClass}>
            {t('reg.addrLine')}
          </label>
          <input
            id="profile-line1"
            type="text"
            autoComplete="street-address"
            value={line1}
            onChange={(e) => setLine1(e.target.value)}
            className={fieldClass}
            placeholder={t('profile.phAddr')}
          />
        </div>
        <div>
          <label htmlFor="profile-governorate" className={labelClass}>
            {t('profile.gov')}
          </label>
          <select
            id="profile-governorate"
            value={governorate}
            onChange={(e) => {
              setGovernorate(e.target.value)
              setCity('')
            }}
            className={fieldClass}
          >
            <option value="">{t('reg.selGov')}</option>
            {locationOptions(EGYPT_GOVERNORATES, locale).map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="profile-city" className={labelClass}>
            {t('profile.city')}
          </label>
          <select
            id="profile-city"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            disabled={!governorate}
            className={fieldClass}
          >
            <option value="">{governorate ? t('reg.selCity') : t('reg.selGovFirst')}</option>
            {locationOptions(cityOptions, locale).map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="profile-postal" className={labelClass}>
            {t('profile.postal')}
          </label>
          <input
            id="profile-postal"
            type="text"
            autoComplete="postal-code"
            value={postal}
            onChange={(e) => setPostal(e.target.value)}
            className={fieldClass}
          />
        </div>

        {error ? (
          <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-scnt-text sm:col-span-2" role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-2 sm:col-span-2">
          <Button type="submit" className="max-sm:w-full" disabled={saving}>
            {saving ? t('profile.saving') : t('profile.save')}
          </Button>
          <p role="status" className="text-sm text-scnt-text">
            {saved ? t('profile.saved') : ''}
          </p>
        </div>
      </form>
      {joined ? (
        <p className="mt-6 border-t border-scnt-border pt-5 text-sm text-scnt-text-muted">
          {t('profile.member')} {joined}
        </p>
      ) : null}
    </Card>
  )
}

function PasswordForm() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [status, setStatus] = useState<'idle' | 'saving' | 'done' | 'error'>('idle')
  const saving = status === 'saving'

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setStatus('saving')
    try {
      const { token } = await changePassword(current, next)
      setStoredAuthToken(token)
      setCurrent('')
      setNext('')
      setStatus('done')
    } catch {
      setStatus('error')
      if (!getStoredAuthToken()) navigate('/login', { replace: true, state: { from: '/profile/details' } })
    }
  }

  return (
    <Card asMotion={false} className="mt-6 sm:p-8">
      <h2 className="font-serif text-2xl text-scnt-text">{t('login.password')}</h2>
      <p className="mt-1 text-sm text-scnt-text-muted">{t('reset.sub')}</p>
      <form className="mt-5 grid gap-5 sm:grid-cols-2" onSubmit={handleSubmit} onChange={() => setStatus('idle')}>
        <div>
          <label htmlFor="current-password" className={labelClass}>
            {t('profile.currentPassword')}
          </label>
          <input
            id="current-password"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
            disabled={saving}
            className={fieldClass}
          />
          <Link to="/forgot-password" className="mt-2 inline-block py-1 text-sm text-scnt-text underline underline-offset-4">
            {t('login.forgot')}
          </Link>
        </div>
        <div>
          <label htmlFor="new-password" className={labelClass}>
            {t('reset.password')}
          </label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            required
            minLength={8}
            disabled={saving}
            className={fieldClass}
            placeholder={t('reg.phPass')}
          />
        </div>
        {status === 'error' ? (
          <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-scnt-text sm:col-span-2" role="alert">
            {t('profile.passwordFail')}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 sm:col-span-2">
          <Button type="submit" className="max-sm:w-full" disabled={saving}>
            {saving ? t('reset.saving') : t('reset.save')}
          </Button>
          <p role="status" className="text-sm text-scnt-text">
            {status === 'done' ? t('profile.passwordDone') : ''}
          </p>
        </div>
      </form>
    </Card>
  )
}

export function ProfileDetailsPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [profile, setProfile] = useState<AuthUser | null>(null)
  const [failed, setFailed] = useState(false)

  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!getStoredAuthToken()) return
    let cancelled = false
    fetchProfile()
      .then((user) => {
        if (!cancelled) setProfile(user)
      })
      .catch(() => {
        if (cancelled) return
        setFailed(true)
        if (!getStoredAuthToken()) navigate('/login', { replace: true, state: { from: '/profile/details' } })
      })
    return () => {
      cancelled = true
    }
  }, [navigate, attempt])

  const retry = () => {
    setFailed(false)
    setAttempt((a) => a + 1)
  }

  return (
    <AccountSubpage title={t('profile.info')} className="max-w-3xl">
      {profile ? (
        <>
          <DetailsForm initial={profile} />
          <PasswordForm />
        </>
      ) : failed ? (
        <Card asMotion={false}>
          <p className="text-sm text-scnt-text-muted">{t('profile.loadErr')}</p>
          <button type="button" onClick={retry} className="mt-2 py-1 text-sm font-medium text-scnt-text underline underline-offset-4">
            {t('profile.retry')}
          </button>
        </Card>
      ) : (
        <StarLoader className="py-10" label={t('profile.loading')} />
      )}
    </AccountSubpage>
  )
}
