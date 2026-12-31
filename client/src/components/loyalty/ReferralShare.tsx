import { useState } from 'react'
import { useI18n } from '../../i18n/I18nContext'
import { Card } from '../ui/Card'

type ReferralShareProps = {
  code: string | null
  points: number
  /** Text and buttons side by side, for a full-width row */
  wide?: boolean
  className?: string
}

/** What a referral gives each person, and the ways to share it. The member earns points, never a set directly. */
export function ReferralShare({ code, points, wide = false, className = '' }: ReferralShareProps) {
  const { t, locale } = useI18n()
  const [copied, setCopied] = useState<'link' | 'error' | null>(null)
  const n = points.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-EG')
  const link = `${window.location.origin}/shop?ref=${code}`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied('link')
    } catch {
      setCopied('error')
    }
  }

  return (
    <Card asMotion={false} className={`bg-[#f3e3d2]! ${wide ? 'sm:p-8 lg:grid lg:grid-cols-[1fr_20rem] lg:items-center lg:gap-16' : ''} ${className}`}>
      <div>
        <h2 className="text-balance font-serif text-2xl leading-tight text-scnt-text">{t('referral.shareTitle', { n })}</h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-scnt-text">{t('referral.how')}</p>
      </div>
      {code ? (
        <div className={`mt-5 ${wide ? 'lg:mt-0' : ''}`}>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(t('referral.message', { link }))}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center rounded-full bg-scnt-text px-6 py-3 text-sm font-medium text-scnt-bg transition-colors hover:bg-scnt-text/90"
          >
            {t('referral.whatsapp')}
          </a>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 text-sm">
            <button
              type="button"
              onClick={() => void copy()}
              className="cursor-pointer py-1 font-medium text-scnt-text underline underline-offset-4"
            >
              {t(copied === 'link' ? 'referral.copied' : 'referral.copyLink')}
            </button>
            <p className="text-scnt-text-muted">
              {t('referral.yourCode')} <bdi className="select-all font-medium tracking-wider text-scnt-text">{code}</bdi>
            </p>
          </div>
          <span className="sr-only" aria-live="polite">
            {copied === 'link' ? t('referral.copied') : ''}
          </span>
          {copied === 'error' ? (
            <p className="mt-2 text-sm text-red-700" role="alert">
              {t('referral.copyFail')}
            </p>
          ) : null}
        </div>
      ) : (
        <p className={`mt-4 text-sm font-medium text-scnt-text ${wide ? 'lg:mt-0' : ''}`}>{t('referral.locked')}</p>
      )}
    </Card>
  )
}
