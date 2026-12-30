import type { LoyaltyReward } from '../services/loyaltyApi'

/**
 * SCNT Circle terms for shoppers who are not logged in.
 * The server decides real points: keep in step with server/src/services/loyaltyService.js.
 */
export const POINTS_PER_EGP = 1
export const DISCOVERY_SET = { id: 'DISCOVERY_SET', points: 400, picks: 3 } satisfies LoyaltyReward
export const FREE_SHIPPING = { id: 'FREE_SHIPPING', points: 800, freeShipping: true } satisfies LoyaltyReward
export const FREE_BOTTLE = { id: 'FREE_50ML', points: 3000, size: '50ml' } satisfies LoyaltyReward

/** What a member earns once a referred friend's first order is delivered. */
export const REFERRAL_POINTS = 400

/** Points for an amount spent on fragrance: after discounts, before shipping. */
export const circlePoints = (egp: number) => Math.floor(Math.max(0, egp) * POINTS_PER_EGP)
