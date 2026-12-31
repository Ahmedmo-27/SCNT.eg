import { CircleCard } from '../components/loyalty/CircleCard'
import { AccountSubpage } from '../components/profile/AccountSubpage'
import { useI18n } from '../i18n/I18nContext'

export function ProfileRewardsPage() {
  const { t } = useI18n()
  return (
    <AccountSubpage title={t('profile.rewards')} className="max-w-6xl">
      <CircleCard />
    </AccountSubpage>
  )
}
