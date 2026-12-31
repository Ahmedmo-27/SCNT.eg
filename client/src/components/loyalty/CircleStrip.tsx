import { Link } from 'react-router-dom'
import { useCatalog } from '../../context/CatalogContext'
import type { useCircle } from '../../hooks/useCircle'
import { useI18n } from '../../i18n/I18nContext'
import { webpSrc } from '../../lib/webpSrc'
import { Card } from '../ui/Card'
import { DiscoveryCard } from './DiscoveryCard'

/** Points at a glance on the account home. `wide` gives the picture more room in a full-width row. */
export function CircleStrip({
  wide,
  circle,
  className = '',
}: {
  wide: boolean
  circle: ReturnType<typeof useCircle>
  className?: string
}) {
  const { t } = useI18n()
  const { products } = useCatalog()
  const { data, failed, retry, n, bottle, has, headline, slots } = circle

  if (!data) {
    return (
      <Card asMotion={false} className={className}>
        <p className="text-sm text-scnt-text-muted">{failed ? t('circle.loadErr') : t('circle.loading')}</p>
        {failed ? (
          <button type="button" onClick={retry} className="mt-2 py-1 text-sm font-medium text-scnt-text underline underline-offset-4">
            {t('profile.retry')}
          </button>
        ) : null}
      </Card>
    )
  }

  const bottlePng = has(bottle) ? products.find((p) => p.clearBackground_Image)?.clearBackground_Image : undefined

  return (
    <Card asMotion={false} className={`relative transition-colors hover:bg-scnt-bg-elevated ${className}`}>
      <div className={`flex items-center gap-5 ${wide ? 'sm:gap-8' : ''}`}>
        {bottlePng ? (
          <div
            className={`flex w-28 shrink-0 justify-center rounded-[1.25rem] bg-[#ecd5bf] py-3 shadow-[0_18px_40px_-24px_rgba(94,58,28,0.55)] ${wide ? 'sm:w-64' : ''}`}
          >
            <img src={webpSrc(bottlePng) ?? bottlePng} alt="" className={`h-24 w-auto object-contain ${wide ? 'sm:h-36' : ''}`} />
          </div>
        ) : (
          <DiscoveryCard
            slots={slots}
            className={`w-28 shrink-0 [&_svg]:h-16 ${wide ? 'sm:w-64 sm:[&_svg]:h-28' : ''}`}
          />
        )}
        <div className="min-w-0">
          <h2 className="text-balance font-serif text-2xl leading-tight text-scnt-text">{headline}</h2>
          <p className="mt-2 text-sm text-scnt-text-muted">{t('circle.points', { n: n(data.balance) })}</p>
          {data.pending > 0 ? <p className="text-sm text-scnt-text-muted">{t('circle.pending', { n: n(data.pending) })}</p> : null}
          <Link
            to="/profile/rewards"
            className="mt-2 inline-block py-1 text-sm font-medium text-scnt-text underline underline-offset-4 after:absolute after:inset-0 after:rounded-2xl"
          >
            {t('profile.seeRewards')}
          </Link>
        </div>
      </div>
    </Card>
  )
}
