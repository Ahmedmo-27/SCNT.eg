import { motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { useI18n } from '../../i18n/I18nContext'
import { Button } from '../ui/Button'
import { EightPointStar } from '../ui/EightPointStar'

const ease = [0.22, 1, 0.36, 1] as const

// Continues the photo's wall and stone (sampled from its edges) across the full width.
const SCENE =
  'lg:bg-[linear-gradient(180deg,#cbbca6_0%,#d0c1ab_30%,#d6c7b1_52%,#cbbaa3_66%,#dccdb8_68%,#e4d7c5_82%,#dccbb7_100%)]'

// Link areas over each bottle, in percent of the photo.
const BOTTLES = [
  { name: 'Amber Rush', to: '/product/amber-rush', area: 'left-[13%] top-[7%] h-[81%] w-[39%]' },
  { name: 'Deep Horizon', to: '/product/deep-horizon', area: 'left-[53%] top-[9%] h-[73%] w-[36%]' },
]

const LEAF_ANGLES = [4, 14, 23, 33, 42, 52, 62, 73, 85]

function PalmShadow({ still }: { still: boolean }) {
  return (
    <div
      className="pointer-events-none absolute -top-24 -start-20 hidden w-[50%] max-w-[660px] opacity-[0.12] lg:block rtl:-scale-x-100"
      aria-hidden
    >
      {/* The blur sits inside the moving layer, so the browser only paints it once. */}
      <motion.div
        className="will-change-transform"
        style={{ originX: 0, originY: 0 }}
        animate={still ? undefined : { rotate: [-2, 2.5] }}
        transition={{ duration: 7, repeat: Infinity, repeatType: 'mirror', ease: 'easeInOut' }}
      >
        <svg viewBox="0 0 600 600" className="w-full text-scnt-text blur-[8px]">
          {LEAF_ANGLES.map((angle, i) => (
            <path
              key={angle}
              d="M0 0 C 170 -26, 380 -20, 560 0 C 380 16, 170 18, 0 0 Z"
              transform={`rotate(${angle}) scale(${1 - (i % 3) * 0.12})`}
              fill="currentColor"
            />
          ))}
        </svg>
      </motion.div>
    </div>
  )
}

export function Hero() {
  const { t } = useI18n()
  const reduceMotion = useReducedMotion()

  const rise = (delay: number) => ({
    initial: reduceMotion ? false : { opacity: 0, y: 18 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.85, delay, ease },
  })

  return (
    <section
      className={`relative overflow-hidden px-5 pb-12 sm:px-8 lg:h-[min(calc(100svh-var(--scnt-header-h,5.5rem)),680px)] lg:min-h-[540px] lg:pb-0 ${SCENE}`}
    >
      <PalmShadow still={!!reduceMotion} />

      <div className="relative mx-auto flex h-full w-full max-w-6xl flex-col lg:flex-row lg:items-center">
        <div className="relative z-20 text-center lg:max-w-[23rem] lg:text-start xl:max-w-[30rem]">
          <h1 className="font-serif text-[2.75rem] font-medium leading-[1.05] tracking-[-0.02em] text-scnt-text text-balance sm:text-6xl lg:text-5xl xl:text-7xl">
            <motion.span {...rise(0.05)} className="block">
              {t('hero.title1')}
            </motion.span>
            <motion.span {...rise(0.2)} className="block font-normal italic rtl:not-italic">
              {t('hero.title2')}
            </motion.span>
          </h1>

          <motion.p
            {...rise(0.32)}
            className="mx-auto mt-4 max-w-md text-base leading-relaxed text-scnt-text/85 sm:text-lg lg:mx-0 lg:mt-5"
          >
            {t('hero.body')}
          </motion.p>

          <motion.div
            {...rise(0.42)}
            className="mt-6 flex flex-wrap items-center justify-center gap-3 lg:justify-start"
          >
            <Button to="/collections">{t('hero.explore')}</Button>
            <Button to="/find-your-scnt" variant="outline">
              {t('hero.findLink')}
            </Button>
          </motion.div>

          <motion.p
            {...rise(0.5)}
            className="mt-5 flex items-center justify-center gap-2.5 text-sm font-medium text-scnt-text text-balance lg:justify-start"
          >
            <EightPointStar size={12} className="hidden shrink-0 sm:block" />
            {t('hero.offer')}
          </motion.p>
        </div>

        <div className="relative order-first -mx-5 aspect-[1500/1370] sm:mx-auto sm:w-full sm:max-w-[560px] lg:absolute lg:inset-y-0 lg:-end-8 lg:order-none lg:mx-0 lg:w-auto lg:max-w-none xl:-end-16">
          <img
            src="/hero-artwork.webp"
            alt={t('hero.imageAlt')}
            width={1400}
            height={1279}
            fetchPriority="high"
            className="h-full w-full mask-b-from-80% sm:mask-x-from-88% lg:mask-b-from-100%"
          />
          {BOTTLES.map((b, i) => (
            <Link key={b.to} to={b.to} className={`group absolute z-20 flex justify-center rounded-2xl ${b.area}`}>
              <motion.span {...rise(0.7 + i * 0.15)} className="h-fit">
                <span className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-scnt-bg-elevated/90 px-3 py-1.5 text-xs font-medium text-scnt-text shadow-[0_6px_20px_-8px_rgba(42,38,34,0.5)] transition-colors duration-300 group-hover:bg-scnt-text group-hover:text-scnt-bg">
                  {b.name}
                  <span className="rtl:-scale-x-100" aria-hidden>
                    →
                  </span>
                </span>
              </motion.span>
            </Link>
          ))}
        </div>
      </div>

      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#ece6dd] to-transparent"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-b from-transparent to-scnt-bg-muted"
        aria-hidden
      />
    </section>
  )
}
