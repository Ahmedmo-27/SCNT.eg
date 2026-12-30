import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n/I18nContext'
import { DISCOVERY_SET } from '../../lib/circle'
import { clearStoredReferral, getStoredReferral } from '../../lib/referral'
import { checkReferralCode } from '../../services/loyaltyApi'
import { ScentPicker } from './ScentPicker'

type ReferralFieldProps = {
  /** The applied code, or '' */
  code: string
  onCode: (code: string) => void
  /** A promo code or points reward is in use, and only one offer applies per order. */
  blocked: boolean
  disabled: boolean
  picks: string[]
  onPick: (picks: string[]) => void
}

/** A friend's code, and the scents of the discovery set it brings. */
export function ReferralField({ code, onCode, blocked, disabled, picks, onPick }: ReferralFieldProps) {
  const { t } = useI18n()
  const [input, setInput] = useState(getStoredReferral)
  const [checking, setChecking] = useState(false)
  const [failed, setFailed] = useState(false)

  // A code that came from a friend's link applies itself. If it no longer works, it just stays in the box.
  useEffect(() => {
    const stored = getStoredReferral()
    if (!stored) return
    let cancelled = false
    checkReferralCode(stored)
      .then(() => {
        if (!cancelled) onCode(stored)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [onCode])

  const apply = async () => {
    const value = input.trim().toUpperCase()
    if (!value || checking) return
    setChecking(true)
    setFailed(false)
    try {
      await checkReferralCode(value)
      onCode(value)
    } catch {
      setFailed(true)
    } finally {
      setChecking(false)
    }
  }

  const remove = () => {
    clearStoredReferral()
    setInput('')
    onCode('')
  }

  const buttonClass =
    'shrink-0 cursor-pointer rounded-xl border border-scnt-border px-5 py-3 text-sm text-scnt-text transition-colors hover:border-scnt-text/35 disabled:cursor-not-allowed disabled:opacity-50'

  return (
    <fieldset className="mt-8 min-w-0" disabled={disabled || blocked}>
      <legend className="font-serif text-2xl text-scnt-text">{t('referral.title')}</legend>
      <p className="mt-2 text-sm text-scnt-text-muted">{blocked ? t('referral.noStack') : t('referral.hint')}</p>
      {blocked ? null : code ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-scnt-border bg-scnt-bg px-4 py-3 text-sm text-scnt-text">
          <span>{t('referral.applied', { code })}</span>
          <button type="button" className="cursor-pointer underline underline-offset-4" onClick={remove}>
            {t('cart.remove')}
          </button>
        </div>
      ) : (
        <div className="mt-4 flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              setFailed(false)
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              // Enter would place the order.
              e.preventDefault()
              void apply()
            }}
            aria-label={t('referral.title')}
            aria-invalid={failed}
            autoComplete="off"
            maxLength={12}
            placeholder={t('referral.placeholder')}
            className="w-full min-w-0 rounded-xl border border-scnt-border bg-scnt-bg px-4 py-3 text-sm uppercase text-scnt-text outline-none transition-colors placeholder:normal-case placeholder:text-scnt-text-muted/65 focus:border-scnt-text/30 disabled:opacity-50"
          />
          <button type="button" className={buttonClass} disabled={checking || !input.trim()} onClick={() => void apply()}>
            {t('cart.apply')}
          </button>
        </div>
      )}
      {failed ? (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {t('referral.invalid')}
        </p>
      ) : null}
      {code && !blocked ? <ScentPicker needed={DISCOVERY_SET.picks} picks={picks} onPick={onPick} /> : null}
    </fieldset>
  )
}
