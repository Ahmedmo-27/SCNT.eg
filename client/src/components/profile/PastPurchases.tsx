import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { EGYPT_GOVERNORATES, locationOptions } from '../../data/egyptLocations'
import { useI18n } from '../../i18n/I18nContext'
import type { AuthUser } from '../../services/authApi'
import {
  claimPastSales,
  confirmPastPurchases,
  fetchPastPurchases,
  sendPastPurchaseCode,
  type PastPurchases as Past,
} from '../../services/ordersApi'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'

const DISMISSED_KEY = 'scnt-past-dismissed'
const fieldClass =
  'mt-1 w-full rounded-xl border border-scnt-border bg-scnt-bg px-4 py-3 text-scnt-text outline-none transition-colors focus:border-scnt-text/60'

// Changes when new purchases turn up, so "Not now" only hides the ones already seen.
const dismissId = (profile: AuthUser, past: Past) => [profile.id, past.step, past.orders, past.sales].join(':')

function isDismissed(id: string): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === id
  } catch {
    return false
  }
}

/** Offers the points of purchases made with this phone number before the customer had an account. */
export function PastPurchases({ profile, onLinked }: { profile: AuthUser; onLinked: () => void }) {
  const { t, locale } = useI18n()
  const [past, setPast] = useState<Past | null>(null)
  const [name, setName] = useState(profile.full_name)
  const [governorate, setGovernorate] = useState(profile.address?.addressLine2 ?? '')
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchPastPurchases()
      .then((found) => {
        if (cancelled || !found || isDismissed(dismissId(profile, found))) return
        setPast(found)
        setCodeSent(found.codeSent)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [profile])

  if (!past) return null

  const run = async (action: () => Promise<unknown>, done: () => void, failure: string) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await action()
      done()
    } catch {
      setError(t(failure))
    } finally {
      setBusy(false)
    }
  }

  const sendCode = () =>
    run(
      () => sendPastPurchaseCode(past.step === 'DETAILS' ? { name, governorate } : {}),
      () => {
        setCode('')
        setCodeSent(true)
      },
      past.step === 'DETAILS' ? 'past.detailsErr' : 'past.sendErr',
    )

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (past.step === 'TAP') void run(claimPastSales, onLinked, 'past.addErr')
    else if (codeSent) void run(() => confirmPastPurchases(code), onLinked, 'past.codeErr')
    else void sendCode()
  }

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, dismissId(profile, past))
    } catch {
      // Storage is blocked, so the card returns on the next visit.
    }
    setPast(null)
  }

  const points = past.points?.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-EG')
  const email = `\u2068${past.email}\u2069`

  return (
    <Card asMotion={false} className="mt-8 sm:p-8">
      <form onSubmit={submit} className="max-w-2xl">
        <h2 className="text-balance font-serif text-3xl leading-tight text-scnt-text">
          {points ? t('past.titlePoints', { n: points }) : t('past.title')}
        </h2>
        <p className="mt-3 text-sm text-scnt-text-muted">{t(past.orders > 0 ? 'past.orders' : 'past.sales')}</p>

        {codeSent ? (
          <label className="mt-5 block text-sm text-scnt-text">
            {t('past.codeLabel', { email })}
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              autoFocus
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className={`${fieldClass} block max-w-48 tracking-[0.3em]`}
            />
          </label>
        ) : past.step === 'DETAILS' ? (
          <div className="mt-5 grid gap-4 text-sm text-scnt-text sm:grid-cols-2">
            <label>
              {t('past.name')}
              <input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" className={fieldClass} />
            </label>
            {past.orders > 0 ? (
              <label>
                {t('past.governorate')}
                <select value={governorate} onChange={(e) => setGovernorate(e.target.value)} required className={fieldClass}>
                  <option value="">{t('reg.selGov')}</option>
                  {locationOptions(EGYPT_GOVERNORATES, locale).map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
        ) : null}

        {past.step !== 'TAP' && !codeSent ? (
          <p className="mt-4 text-sm text-scnt-text-muted">{t('past.willSend', { email })}</p>
        ) : null}

        {error ? (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}{' '}
            <Link to="/contact" className="underline underline-offset-4">
              {t('past.help')}
            </Link>
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Button type="submit" disabled={busy} className="max-sm:w-full">
            {t(past.step === 'TAP' || codeSent ? 'past.get' : 'past.send')}
          </Button>
          {codeSent ? (
            <button type="button" onClick={() => void sendCode()} disabled={busy} className="py-1 text-sm text-scnt-text underline underline-offset-4">
              {t('past.resend')}
            </button>
          ) : null}
          <button type="button" onClick={dismiss} disabled={busy} className="py-1 text-sm text-scnt-text-muted underline underline-offset-4">
            {t('past.notNow')}
          </button>
        </div>
      </form>
    </Card>
  )
}
