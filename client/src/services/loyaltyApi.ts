import { apiGetDataAuthed, apiPostCartData } from './api'

export type LoyaltyReward = {
  id: string
  points: number
  /** Number of 3ml scents the customer chooses */
  picks?: number
  /** Makes one bottle of this size free */
  size?: string
  /** Waives the delivery fee of one order */
  freeShipping?: boolean
}

export type LoyaltySummary = {
  balance: number
  pending: number
  redeemed: number
  pointsPerEgp: number
  rewards: LoyaltyReward[]
  /** What a referral pays once the friend's order is delivered */
  referralPoints: number
  /** null until the member has received an order */
  referralCode: string | null
}

export function fetchLoyalty(): Promise<LoyaltySummary> {
  return apiGetDataAuthed<LoyaltySummary>('/loyalty/me')
}

/** Resolves when the code works; rejects when it does not. */
export function checkReferralCode(code: string): Promise<{ valid: true }> {
  return apiPostCartData<{ valid: true }>('/loyalty/referral', { code })
}

/** EGP a reward takes off these items; 0 for a decant gift, free shipping, or when the cart has no matching bottle. The server recomputes it. */
export function rewardValue(
  reward: LoyaltyReward,
  items: { size?: string; price: number }[],
): number {
  if (!reward.size) return 0
  return Math.max(0, ...items.filter((i) => (i.size || '100ml') === reward.size).map((i) => i.price))
}
