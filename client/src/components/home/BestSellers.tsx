import { motion } from 'framer-motion'
import { useCatalog } from '../../context/CatalogContext'
import { useI18n } from '../../i18n/I18nContext'
import { ProductCard } from '../product/ProductCard'
import { EightPointStar } from '../ui/EightPointStar'
import { StarDivider } from '../ui/StarDivider'
import { StarLoader } from '../ui/StarLoader'

const grid = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.1, delayChildren: 0.06 },
  },
}

const cell = {
  hidden: { opacity: 0, y: 30, filter: 'blur(8px)' },
  show: {
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: { duration: 1.2, ease: [0.22, 1, 0.36, 1] as const },
  },
}

/** Chosen by hand, best seller first. */
const BEST_SELLERS = ['amber-rush', 'azure-code', 'deep-horizon', 'golden-bloom']

export function BestSellers() {
  const { t } = useI18n()
  const { products, loading } = useCatalog()
  const list = BEST_SELLERS.flatMap((id) => products.find((p) => p.id === id) ?? [])

  if (loading) {
    return (
      <section className="relative px-5 pb-24 pt-14 sm:px-8 sm:pb-32 sm:pt-20 lg:px-24">
        <StarLoader className="py-16" label={t('home.bs.loading')} />
      </section>
    )
  }

  return (
    <section className="relative px-5 pb-24 pt-14 sm:px-8 sm:pb-32 sm:pt-20 lg:px-24">
      <div className="pointer-events-none absolute inset-x-8 top-0 hidden h-px bg-gradient-to-r from-transparent via-scnt-border/70 to-transparent sm:block" />

      <div className="mx-auto max-w-6xl">
        <motion.header
          initial={{ opacity: 0, y: 20, filter: 'blur(8px)' }}
          whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
          className="mb-6 flex flex-col gap-3 sm:mb-8 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <p className="mb-2 inline-flex items-center gap-2 text-xs uppercase tracking-[0.3em] text-scnt-text-muted">
              <EightPointStar size={9} className="opacity-45" />
              {t('home.bs.kicker')}
            </p>
            <h2 className="font-serif text-3xl font-medium text-scnt-text sm:text-4xl">{t('home.bs.title')}</h2>
            <p className="mt-3 max-w-lg text-sm text-scnt-text-muted sm:text-base">{t('home.bs.sub')}</p>
          </div>
        </motion.header>

        <StarDivider className="py-2 sm:py-4" />

        <motion.div
          variants={grid}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, margin: '-60px' }}
          className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4 lg:gap-10"
        >
          {list.map((p) => (
            <motion.div key={p.id} variants={cell}>
              <ProductCard product={p} entrance={false} compact />
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  )
}
