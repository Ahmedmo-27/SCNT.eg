import type { CSSProperties } from 'react'
import { useCatalog } from '../../context/CatalogContext'
import { perfumeTint } from '../../data/collectionThemes'
import { useI18n } from '../../i18n/I18nContext'
import { DiscoveryCard } from './DiscoveryCard'
import { webpSrc } from '../../lib/webpSrc'

type ScentPickerProps = {
  needed: number
  picks: string[]
  onPick: (picks: string[]) => void
}

/** Chooses the scents of a discovery set, for a reward or a referral gift. */
export function ScentPicker({ needed, picks, onPick }: ScentPickerProps) {
  const { t, locale } = useI18n()
  const { products } = useCatalog()
  const n = (value: number) => value.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-EG')
  const left = needed - picks.length

  return (
    <fieldset className="mt-6 min-w-0">
      <legend className="sr-only">{t('circle.pickLegend', { n: n(needed) })}</legend>
      <DiscoveryCard
        slots={Array.from({ length: needed }, (_, i) => {
          const p = products.find((x) => x.apiId === picks[i])
          return p ? { level: 1, color: perfumeTint[p.collection], name: p.name } : { name: '' }
        })}
      />
      <p className="mt-4 text-sm font-medium text-scnt-text" aria-live="polite">
        {left > 0 ? t(left === 1 ? 'circle.pickOne' : 'circle.pick', { n: n(left) }) : t('circle.pickDone')}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {products.map((p) => {
          const picked = picks.includes(p.apiId)
          const color = perfumeTint[p.collection]
          return (
            <label
              key={p.apiId}
              className="flex cursor-pointer flex-col items-center rounded-xl border border-scnt-border bg-scnt-bg px-2 pb-3 pt-3 text-center transition-colors hover:border-scnt-text/35 has-[:checked]:border-[var(--scent)] has-[:checked]:bg-[color-mix(in_srgb,var(--scent)_12%,var(--color-scnt-bg))] has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-45 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-scnt-text/40"
              style={{ '--scent': color } as CSSProperties}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={picked}
                disabled={!picked && left <= 0}
                onChange={() => onPick(picked ? picks.filter((id) => id !== p.apiId) : [...picks, p.apiId])}
              />
              {p.clearBackground_Image ? (
                <img src={webpSrc(p.clearBackground_Image) ?? p.clearBackground_Image} alt="" loading="lazy" className="h-20 w-auto object-contain" />
              ) : null}
              <span className="mt-2 text-sm font-medium leading-tight text-scnt-text">{p.name}</span>
              <span className="mt-1 text-xs leading-snug text-scnt-text-muted">
                {p.topNotes.slice(0, 2).join(locale === 'ar' ? '، ' : ', ')}
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
