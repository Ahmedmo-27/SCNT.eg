import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { useCatalog } from '../../context/CatalogContext'
import { BEST_SELLERS } from '../../data/bestSellers'
import { useI18n } from '../../i18n/I18nContext'

/** The best sellers next to the perfumes that inspired them. */
export function BrandHeritage() {
  const { t, locale } = useI18n()
  const { products } = useCatalog()
  const matches = BEST_SELLERS.flatMap((id) => products.find((p) => p.id === id) ?? [])

  return (
    <section className="relative bg-scnt-bg px-5 py-14 sm:px-8 sm:py-20 lg:px-24">
      <div className="mx-auto flex max-w-6xl flex-col-reverse gap-8 md:flex-row md:gap-10 lg:gap-20">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
          className="min-w-0 flex-1"
        >
          <h2 className="text-balance font-serif text-3xl font-medium leading-tight text-scnt-text sm:text-4xl lg:text-5xl">
            {t('home.heritage.title')}
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-scnt-text-muted sm:text-base">
            {t('home.heritage.body')}
          </p>

          {matches.length > 0 ? (
            <>
              <ul className="mt-6 divide-y divide-scnt-border border-y border-scnt-border sm:mt-8">
                {matches.map((p) => (
                  <li key={p.id}>
                    <Link
                      to={`/product/${p.id}`}
                      className="group flex flex-col gap-x-6 gap-y-0.5 py-3 sm:py-4 lg:flex-row lg:items-baseline lg:justify-between rtl:flex-row rtl:flex-wrap rtl:items-baseline rtl:justify-between"
                    >
                      <span className="font-serif text-xl text-scnt-text underline-offset-4 group-hover:underline sm:text-2xl">
                        {p.name}
                      </span>
                      <span className="text-sm text-scnt-text-muted">
                        {t('pc.inspiredBy')} <span className="text-scnt-text">{p.inspiredBy}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Link
                to="/shop"
                className="mt-5 inline-block py-1 text-sm font-medium text-scnt-text underline underline-offset-4"
              >
                {t('home.heritage.all', { n: products.length.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-EG') })}
              </Link>
            </>
          ) : null}
          <p className="mt-3 text-xs text-scnt-text-muted">{t('home.heritage.note')}</p>
        </motion.div>

        <div className="relative aspect-video shrink-0 overflow-hidden rounded-2xl bg-scnt-bg-muted md:aspect-auto md:w-2/5">
          <img
            src="/brand-heritage.webp"
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-[50%_58%] md:object-center"
            loading="lazy"
            decoding="async"
          />
        </div>
      </div>
    </section>
  )
}
