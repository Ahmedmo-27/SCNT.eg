import { useI18n } from '../../i18n/I18nContext'
import type { LoyaltyReward } from '../../services/loyaltyApi'
import { ScentPicker } from './ScentPicker'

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
  const n = (value: number) => value.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-EG')
  const needed = selected?.picks ?? 0
  const text = (r: LoyaltyReward) => {
    if (r.freeShipping) return { name: t('circle.shipName'), desc: t('circle.shipDesc'), blocked: t('circle.shipAlready') }
    if (r.size) return { name: t('circle.bottleName'), desc: t('circle.bottleDesc'), blocked: t('circle.needBottle') }
    return { name: t('circle.setName'), desc: t('circle.setDesc'), blocked: '' }
  }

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
              <span className="block font-medium">{text(r).name}</span>
              <span className="block text-scnt-text-muted">
                {isUsable(r) ? text(r).desc : text(r).blocked}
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
        <ScentPicker needed={needed} picks={picks} onPick={onPick} />
      ) : null}
    </fieldset>
  )
}
