import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useI18n } from '../i18n/I18nContext'
import { getStoredAuthToken } from '../lib/authStorage'
import { fetchLoyalty, type LoyaltyReward, type LoyaltySummary } from '../services/loyaltyApi'

/** The member's points, with the headline and vial levels shown on the account home and the rewards page. Change refreshKey to reload. */
export function useCircle(refreshKey?: unknown) {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [data, setData] = useState<LoyaltySummary | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    fetchLoyalty()
      .then((d) => {
        if (!cancelled) setData(d)
      })
      .catch(() => {
        if (cancelled) return
        setFailed(true)
        if (!getStoredAuthToken()) navigate('/login', { replace: true, state: { from: pathname } })
      })
    return () => {
      cancelled = true
    }
  }, [attempt, refreshKey, navigate, pathname])

  const retry = useCallback(() => {
    setFailed(false)
    setAttempt((a) => a + 1)
  }, [])

  const n = (value: number) => value.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-EG')
  if (!data) return { data: null, failed, retry, n }

  const { balance, pending, rewards } = data
  const set = rewards.find((r) => r.picks)
  const bottle = rewards.find((r) => r.size)
  const ship = rewards.find((r) => r.freeShipping)
  const has = (r?: LoyaltyReward) => Boolean(r && balance >= r.points)

  const headline = has(bottle)
    ? t('circle.bottleReady')
    : has(set)
      ? t('circle.setReady')
      : balance + pending === 0 || !set
        ? t('circle.start')
        : balance + pending >= set.points
          ? t('circle.setSoon')
          : t('circle.toSet', { n: n(set.points - balance) })

  // The vials fill one after another.
  const slots = Array.from({ length: set?.picks ?? 0 }, (_, i) => ({
    level: Math.min(1, Math.max(0, (balance / set!.points) * set!.picks! - i)),
  }))

  return { data, failed, retry, n, set, bottle, ship, has, headline, slots }
}
