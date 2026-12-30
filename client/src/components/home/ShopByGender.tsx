import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { useI18n } from '../../i18n/I18nContext'
import { EightPointStar } from '../ui/EightPointStar'

const container = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.12, delayChildren: 0.06 },
  },
}

const item = {
  hidden: { opacity: 0, y: 20 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.75, ease: [0.22, 1, 0.36, 1] as const },
  },
}

function GenderCard({
  browseLabel,
  title,
  subtitle,
  to,
  image,
}: {
  browseLabel: string
  title: string
  subtitle: string
  to: string
  image: string
}) {
  return (
    <motion.div variants={item}>
      <Link
        to={to}
        className="group relative flex aspect-[2/3] flex-col justify-between overflow-hidden rounded-2xl p-4 text-white shadow-[0_30px_90px_-50px_var(--color-scnt-shadow)] transition-[transform,box-shadow] duration-[var(--duration-scnt)] ease-[var(--ease-scnt)] hover:-translate-y-1 hover:shadow-[0_46px_110px_-62px_var(--color-scnt-shadow)] sm:aspect-[4/5] sm:p-7 lg:aspect-square lg:p-9"
      >
        <img
          src={image}
          alt=""
          width={1120}
          height={1493}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover object-bottom transition-transform duration-[var(--duration-scnt)] ease-[var(--ease-scnt)] group-hover:scale-[1.03]"
        />
        <div
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(28,22,16,0.62)_0%,rgba(28,22,16,0.42)_28%,transparent_50%,transparent_66%,rgba(28,22,16,0.62)_88%,rgba(28,22,16,0.72)_100%)]"
          aria-hidden
        />

        <div className="relative">
          <h3 className="font-serif text-xl leading-tight sm:text-3xl lg:text-4xl">{title}</h3>
          <p className="mt-2 hidden text-base leading-relaxed text-white/90 md:block lg:text-sm xl:text-base">{subtitle}</p>
        </div>
        <span className="relative inline-flex items-center gap-2 text-sm sm:text-base">
          {browseLabel}
          <span className="inline-block text-white/70 transition-transform duration-[var(--duration-scnt)] ease-[var(--ease-scnt)] group-hover:translate-x-1 group-hover:rotate-12">
            <EightPointStar size={11} />
          </span>
        </span>
      </Link>
    </motion.div>
  )
}

export function ShopByGender() {
  const { t } = useI18n()
  return (
    <section className="relative px-5 py-14 sm:px-8 sm:py-14">
      <div className="pointer-events-none absolute inset-x-8 top-0 hidden h-px bg-gradient-to-r from-transparent via-scnt-border/70 to-transparent sm:block" />

      <div className="mx-auto max-w-6xl">
        <motion.header
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
          className="mb-6"
        >
          <div>
            <h2 className="font-serif text-3xl font-medium text-scnt-text sm:text-4xl">{t('home.gender.title')}</h2>
            <p className="mt-3 max-w-lg sm:mt-2 text-sm text-scnt-text-muted sm:text-base">{t('home.gender.sub')}</p>
          </div>
        </motion.header>

        <motion.div
          variants={container}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, margin: '-60px' }}
          className="grid grid-cols-2 gap-3 sm:gap-8"
        >
          <GenderCard
            browseLabel={t('home.gender.browse')}
            title={t('home.gender.femaleTitle')}
            subtitle={t('home.gender.femaleSub')}
            to="/shop/women"
            image="/gender/women.webp"
          />
          <GenderCard
            browseLabel={t('home.gender.browse')}
            title={t('home.gender.maleTitle')}
            subtitle={t('home.gender.maleSub')}
            to="/shop/men"
            image="/gender/men.webp"
          />
        </motion.div>
      </div>
    </section>
  )
}

