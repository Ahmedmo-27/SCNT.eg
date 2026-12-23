import { apiGetDataAuthed } from './api'

export type LoyaltyReward = {
  id: string
  points: number
  /** Number of 3ml scents the customer chooses */
  picks?: number
  /** Makes one bottle of this size free */
  size?: string
}

export type LoyaltySummary = {
  balance: number
  pending: number
  redeemed: number
  pointsPerEgp: number
  rewards: LoyaltyReward[]
}

export function fetchLoyalty(): Promise<LoyaltySummary> {
  return apiGetDataAuthed<LoyaltySummary>('/loyalty/me')
}

/** EGP a reward takes off these items; 0 for a decant gift or when the cart has no matching bottle. The server recomputes it. */
export function rewardValue(
  reward: LoyaltyReward,
  items: { size?: string; price: number }[],
): number {
  if (!reward.size) return 0
  return Math.max(0, ...items.filter((i) => (i.size || '100ml') === reward.size).map((i) => i.price))
}
