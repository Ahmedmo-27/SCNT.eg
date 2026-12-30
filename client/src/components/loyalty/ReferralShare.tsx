import { useState } from 'react'
import { useI18n } from '../../i18n/I18nContext'
import { Button } from '../ui/Button'

/** The member's code and link on the profile, or how to unlock them. */
export function ReferralShare({ code, points }: { code: string | null; points: number }) {
  const { t, locale } = useI18n()
  const [copied, setCopied] = useState<'code' | 'link' | 'error' | null>(null)
  const n = points.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-EG')

  const copy = async (what: 'code' | 'link', text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
    } catch {
      setCopied('error')
    }
  }

  return (
    <div className="mt-8 border-t border-scnt-border pt-6">
      <h3 className="font-serif text-2xl text-scnt-text">{t('referral.shareTitle')}</h3>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-scnt-text-muted">
        {t(code ? 'referral.shareBody' : 'referral.locked', { n })}
      </p>
      {code ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="select-all rounded-xl border border-scnt-border bg-scnt-bg px-5 py-3 font-mono text-lg tracking-widest text-scnt-text" dir="ltr">
            {code}
          </span>
          <Button onClick={() => void copy('link', `${window.location.origin}/shop?ref=${code}`)}>
            {t(copied === 'link' ? 'referral.copied' : 'referral.copyLink')}
          </Button>
          <Button variant="outline" onClick={() => void copy('code', code)}>
            {t(copied === 'code' ? 'referral.copied' : 'referral.copyCode')}
          </Button>
          <span className="sr-only" aria-live="polite">
            {copied && copied !== 'error' ? t('referral.copied') : ''}
          </span>
        </div>
      ) : null}
      {copied === 'error' ? (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {t('referral.copyFail')}
        </p>
      ) : null}
    </div>
  )
}
