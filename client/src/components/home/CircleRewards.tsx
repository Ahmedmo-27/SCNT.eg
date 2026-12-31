import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { motion, useInView } from 'framer-motion'
import { useCatalog } from '../../context/CatalogContext'
import { perfumeTint } from '../../data/collectionThemes'
import { useI18n } from '../../i18n/I18nContext'
import { getStoredAuthToken } from '../../lib/authStorage'
import { DISCOVERY_SET, FREE_BOTTLE, FREE_SHIPPING, REFERRAL_POINTS } from '../../lib/circle'
import { formatEgp } from '../../lib/formatEgp'
import { webpSrc } from '../../lib/webpSrc'
import { DiscoveryCard } from '../loyalty/DiscoveryCard'
import { Button } from '../ui/Button'
import { EightPointStar } from '../ui/EightPointStar'

/** Shows what SCNT Circle gives, to shoppers who have never opened a profile. */
export function CircleRewards() {
  const { t, locale } = useI18n()
  const { products } = useCatalog()
  const rewardsRef = useRef<HTMLUListElement>(null)
  // The vials fill when they mount, so wait until the shopper can see them.
  const seen = useInView(rewardsRef, { once: true, amount: 0.4 })
  const points = (value: number) => t('circle.points', { n: value.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-EG') })

  // One scent per collection, so the three vials differ in colour.
  const scents = products
    .filter((p, i) => products.findIndex((x) => x.collection === p.collection) === i)
    .slice(0, DISCOVERY_SET.picks)
  const bottle = products.find((p) => p.clearBackground_Image)
  const bottlePrice = bottle?.sizes?.find((s) => s.size === FREE_BOTTLE.size)?.price

  return (
    <section className="relative bg-scnt-bg-muted/80 px-5 py-16 sm:px-8 sm:py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1fr_1.3fr] lg:gap-16">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        >
          <p className="mb-3 inline-flex items-center gap-2 text-sm font-medium text-scnt-text-muted">
            <EightPointStar size={11} className="opacity-60" />
            {t('circle.title')}
          </p>
          <h2 className="text-balance font-serif text-4xl font-medium leading-tight text-scnt-text sm:text-5xl">
            {t('home.circle.title')}
          </h2>
          <p className="mt-5 max-w-md text-base leading-relaxed text-scnt-text-muted">{t('home.circle.body')}</p>
          {getStoredAuthToken() ? (
            <Button to="/profile/rewards" className="mt-8">
              {t('home.circle.see')}
            </Button>
          ) : (
            <Button to="/register" className="mt-8">
              {t('home.circle.join')}
            </Button>
          )}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        >
          <ul ref={rewardsRef} className="grid gap-6 sm:grid-cols-[1.35fr_1fr] sm:gap-8">
            <li>
              <DiscoveryCard
                slots={Array.from({ length: DISCOVERY_SET.picks }, (_, i) => {
                  const p = scents[i]
                  return p
                    ? { level: seen ? 1 : undefined, color: perfumeTint[p.collection], name: p.name }
                    : { name: '' }
                })}
              />
              <h3 className="mt-5 font-serif text-2xl text-scnt-text">{t('circle.setName')}</h3>
              <p className="text-sm text-scnt-text-muted">{t('home.circle.setDesc')}</p>
              <p className="mt-1 text-sm font-medium text-scnt-text">{points(DISCOVERY_SET.points)}</p>
            </li>
            <li className="flex flex-col">
              <div className="flex min-h-52 flex-1 items-end justify-center">
                {bottle?.clearBackground_Image ? (
                  <img
                    src={webpSrc(bottle.clearBackground_Image) ?? bottle.clearBackground_Image}
                    alt=""
                    loading="lazy"
                    className="h-52 w-auto object-contain"
                  />
                ) : null}
              </div>
              <h3 className="mt-5 font-serif text-2xl text-scnt-text">{t('circle.bottleName')}</h3>
              <p className="text-sm text-scnt-text-muted">
                {bottlePrice
                  ? t('home.circle.bottleDesc', { price: formatEgp(bottlePrice, locale) })
                  : t('circle.bottleDesc')}
              </p>
              <p className="mt-1 text-sm font-medium text-scnt-text">{points(FREE_BOTTLE.points)}</p>
            </li>
            <li className="flex flex-wrap items-baseline justify-between gap-x-6 border-t border-scnt-border pt-5 sm:col-span-2">
              <div>
                <h3 className="font-serif text-2xl text-scnt-text">{t('circle.shipName')}</h3>
                <p className="text-sm text-scnt-text-muted">{t('circle.shipDesc')}</p>
              </div>
              <p className="text-sm font-medium text-scnt-text">{points(FREE_SHIPPING.points)}</p>
            </li>
            <li className="flex flex-wrap items-baseline justify-between gap-x-6 border-t border-scnt-border pt-5 sm:col-span-2">
              <div>
                <h3 className="font-serif text-2xl text-scnt-text">{t('home.referral.title')}</h3>
                <p className="text-sm text-scnt-text-muted">{t('home.referral.body')}</p>
              </div>
              <p className="text-sm font-medium text-scnt-text">+{points(REFERRAL_POINTS)}</p>
            </li>
          </ul>
          <p className="mt-8 text-sm leading-relaxed text-scnt-text-muted">
            {t('home.circle.terms')}{' '}
            <Link to="/faqs" className="text-scnt-text underline underline-offset-4">
              {t('home.circle.faq')}
            </Link>
          </p>
        </motion.div>
      </div>
    </section>
  )
}
