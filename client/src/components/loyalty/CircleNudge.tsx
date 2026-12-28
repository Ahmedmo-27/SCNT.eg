import { Link } from 'react-router-dom'
import { useI18n } from '../../i18n/I18nContext'
import { getStoredAuthToken } from '../../lib/authStorage'
import { circlePoints, DISCOVERY_SET } from '../../lib/circle'
import { EightPointStar } from '../ui/EightPointStar'

type CircleNudgeProps = {
  /** Fragrance spend after discounts, without shipping */
  amount: number
  /** Where a new member lands after signing up */
  returnTo: string
  className?: string
}

/** What this purchase earns, with a way to join for shoppers who are not logged in. */
export function CircleNudge({ amount, returnTo, className = '' }: CircleNudgeProps) {
  const { t, locale } = useI18n()
  const points = circlePoints(amount)
  if (points === 0) return null
  const n = points.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-EG')

  return (
    <div className={`flex items-start gap-3 rounded-xl bg-[#ecd5bf]/60 p-4 text-sm leading-relaxed text-scnt-text ${className}`}>
      <EightPointStar size={12} className="mt-1.5 shrink-0" />
      <p>
        {t(points >= DISCOVERY_SET.points ? 'circle.nudgeSet' : 'circle.nudge', { n })}
        {getStoredAuthToken() ? null : (
          <>
            {' '}
            <Link to="/register" state={{ from: returnTo }} className="font-medium underline underline-offset-4">
              {t('circle.nudgeJoin')}
            </Link>
          </>
        )}
      </p>
    </div>
  )
}
