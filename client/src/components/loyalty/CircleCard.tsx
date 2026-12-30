import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { EightPointStar } from '../ui/EightPointStar'
import { useCatalog } from '../../context/CatalogContext'
import { useI18n } from '../../i18n/I18nContext'
import { fetchLoyalty, type LoyaltyReward, type LoyaltySummary } from '../../services/loyaltyApi'
import { DiscoveryCard } from './DiscoveryCard'
import { ReferralShare } from './ReferralShare'
import { webpSrc } from '../../lib/webpSrc'

/** A bottle that fills up as the points grow. */
function FillingBottle({ src, level }: { src: string; level: number }) {
  // Keep a visible trace of perfume once there are any points at all.
  const hidden = level > 0 ? Math.min(94, (1 - level) * 100) : 100
  return (
    <div className="relative h-44 w-28">
      <img src={src} alt="" className="h-full w-full object-contain opacity-20 grayscale" />
      <motion.img
        src={src}
        alt=""
        className="absolute inset-0 h-full w-full object-contain"
        initial={{ clipPath: 'inset(100% 0 0 0)' }}
        animate={{ clipPath: `inset(${hidden}% 0 0 0)` }}
        transition={{ duration: 1.3, ease: [0.22, 1, 0.36, 1], delay: 0.5 }}
      />
    </div>
  )
}

/** Points balance and rewards on the profile. Change refreshKey to reload. */
export function CircleCard({ refreshKey }: { refreshKey?: unknown }) {
  const { t, locale } = useI18n()
  const { products } = useCatalog()
  const [data, setData] = useState<LoyaltySummary | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchLoyalty()
      .then((d) => {
        if (cancelled) return
        setData(d)
        setFailed(false)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [refreshKey])

  const n = (value: number) => value.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-EG')
  const bottlePng = products.find((p) => p.clearBackground_Image)?.clearBackground_Image
  const bottleSrc = webpSrc(bottlePng) ?? bottlePng

  const title = (
    <p className="inline-flex items-center gap-2 text-sm font-medium text-scnt-text-muted">
      <EightPointStar size={11} className="opacity-60" />
      {t('circle.title')}
    </p>
  )
  if (!data) {
    return (
      <Card asMotion={false} className="mt-8 p-6">
        {title}
        <p className="mt-4 text-sm text-scnt-text-muted">{failed ? t('circle.loadErr') : t('circle.loading')}</p>
      </Card>
    )
  }

  const { balance, pending, rewards } = data
  const set = rewards.find((r) => r.picks)
  const bottle = rewards.find((r) => r.size)
  const ship = rewards.find((r) => r.freeShipping)
  const has = (r?: LoyaltyReward) => Boolean(r && balance >= r.points)
  const ready = has(bottle) || has(set)

  const headline = has(bottle)
    ? t('circle.bottleReady')
    : has(set)
      ? t('circle.setReady')
      : balance + pending === 0 || !set
        ? t('circle.start')
        : t('circle.toSet', { n: n(set.points - balance) })

  const status = (r: LoyaltyReward) =>
    has(r) ? t('circle.ready') : t('circle.left', { n: n(r.points - balance) })

  return (
    <Card asMotion={false} className="mt-8 p-6 sm:p-8">
      <div className="animate-scnt-enter grid items-center gap-8 lg:grid-cols-[1.1fr_1.6fr]">
        <div>
          {title}
          <h2 className="mt-3 text-balance font-serif text-3xl leading-tight text-scnt-text sm:text-4xl">{headline}</h2>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-scnt-text-muted">
            {has(bottle) ? t('circle.bottleHow') : has(set) ? t('circle.setHow') : t('circle.how')}
          </p>
          <p className="mt-4 text-sm text-scnt-text">
            <span className="font-medium">{t('circle.points', { n: n(balance) })}</span>
            {pending > 0 ? (
              <span className="block text-scnt-text-muted">{t('circle.pending', { n: n(pending) })}</span>
            ) : null}
          </p>
          <Button to="/shop" className="mt-6" variant={ready ? 'primary' : 'outline'}>
            {t('circle.shop')}
          </Button>
        </div>

        <ul className="grid gap-8 sm:grid-cols-[1.5fr_1fr]">
          {set?.picks ? (
            <li>
              <DiscoveryCard
                slots={Array.from({ length: set.picks }, (_, i) => ({
                  // The vials fill one after another.
                  level: Math.min(1, Math.max(0, (balance / set.points) * set.picks! - i)),
                }))}
              />
              <p className="mt-4 font-serif text-xl text-scnt-text">{t('circle.setName')}</p>
              <p className="text-sm text-scnt-text-muted">{t('circle.setDesc')}</p>
              <p className="mt-1 text-sm font-medium text-scnt-text">{status(set)}</p>
            </li>
          ) : null}
          {bottle ? (
            <li className="flex flex-col">
              <div className="flex flex-1 items-end justify-center">
                {bottleSrc ? <FillingBottle src={bottleSrc} level={Math.min(1, balance / bottle.points)} /> : null}
              </div>
              <p className="mt-4 font-serif text-xl text-scnt-text">{t('circle.bottleName')}</p>
              <p className="text-sm text-scnt-text-muted">{t('circle.bottleDesc')}</p>
              <p className="mt-1 text-sm font-medium text-scnt-text">{status(bottle)}</p>
            </li>
          ) : null}
          {ship ? (
            <li className="flex flex-wrap items-baseline justify-between gap-x-6 border-t border-scnt-border pt-5 sm:col-span-2">
              <div>
                <p className="font-serif text-xl text-scnt-text">{t('circle.shipName')}</p>
                <p className="text-sm text-scnt-text-muted">{t('circle.shipDesc')}</p>
              </div>
              <p className="text-sm font-medium text-scnt-text">{status(ship)}</p>
            </li>
          ) : null}
        </ul>
      </div>
      <ReferralShare code={data.referralCode} points={data.referralPoints} />
    </Card>
  )
}
