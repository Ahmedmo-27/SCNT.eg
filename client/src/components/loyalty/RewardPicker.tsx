import type { CSSProperties } from 'react'
import { useCatalog } from '../../context/CatalogContext'
import { perfumeTint } from '../../data/collectionThemes'
import { useI18n } from '../../i18n/I18nContext'
import type { LoyaltyReward } from '../../services/loyaltyApi'
import { DiscoveryCard } from './DiscoveryCard'
import { webpSrc } from '../../lib/webpSrc'

type RewardPickerProps = {
  rewards: LoyaltyReward[]
  selected?: LoyaltyReward
  isUsable: (reward: LoyaltyReward) => boolean
  hasPromo: boolean
  disabled: boolean
  picks: string[]
  onSelect: (rewardId: string) => void
  onPick: (picks: string[]) => void
}

const optionClass =
  'relative flex cursor-pointer items-center gap-3 rounded-xl border border-scnt-border bg-scnt-bg px-4 py-3 transition-colors has-[:checked]:border-scnt-text has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-55 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-scnt-text/40'

/** Rewards the customer can afford, and the scents for a discovery set. */
export function RewardPicker({
  rewards,
  selected,
  isUsable,
  hasPromo,
  disabled,
  picks,
  onSelect,
  onPick,
}: RewardPickerProps) {
  const { t, locale } = useI18n()
  const { products } = useCatalog()
  const n = (value: number) => value.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-EG')
  const needed = selected?.picks ?? 0
  const left = needed - picks.length

  return (
    <fieldset className="mt-8 min-w-0" disabled={hasPromo || disabled}>
      <legend className="font-serif text-2xl text-scnt-text">{t('circle.use')}</legend>
      {hasPromo ? <p className="mt-2 text-sm text-scnt-text-muted">{t('circle.noStack')}</p> : null}
      <div className="mt-4 grid gap-3 text-sm text-scnt-text">
        {rewards.map((r) => (
          <label key={r.id} className={optionClass}>
            <input
              type="radio"
              name="reward"
              className="accent-scnt-text"
              checked={selected?.id === r.id}
              disabled={!isUsable(r)}
              onChange={() => onSelect(r.id)}
            />
            <span className="flex-1">
              <span className="block font-medium">{t(r.size ? 'circle.bottleName' : 'circle.setName')}</span>
              <span className="block text-scnt-text-muted">
                {isUsable(r) ? t(r.size ? 'circle.bottleDesc' : 'circle.setDesc') : t('circle.needBottle')}
              </span>
            </span>
            <span className="shrink-0 text-scnt-text-muted">{t('circle.points', { n: n(r.points) })}</span>
          </label>
        ))}
        <label className={optionClass}>
          <input
            type="radio"
            name="reward"
            className="accent-scnt-text"
            checked={!selected}
            onChange={() => onSelect('')}
          />
          {t('circle.keep')}
        </label>
      </div>

      {needed > 0 ? (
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
      ) : null}
    </fieldset>
  )
}
