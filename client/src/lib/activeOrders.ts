import type { UserOrder } from '../services/ordersApi'

export const TRACKING_STEPS = ['PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED'] as const

export function currentStep({ status, statusDates }: UserOrder): number {
  if (status !== 'PAID') return TRACKING_STEPS.indexOf(status as (typeof TRACKING_STEPS)[number])
  // Cash on delivery can be marked paid before shipping or after delivery, so go by the furthest dated step.
  return statusDates?.DELIVERED ? 3 : statusDates?.SHIPPED ? 2 : 1
}

/** PAID is left out: a cash order can go from shipped to paid, so it may already have arrived. */
export const isOnTheWay = (order: UserOrder) => ['PENDING', 'CONFIRMED', 'SHIPPED'].includes(order.status)

const arrival = ({ expectedDelivery }: UserOrder) => (expectedDelivery ? Date.parse(expectedDelivery) : Infinity)

/** Orders still on their way: earliest arrival first, then undated ones by how far along they are. */
export const activeOrders = (orders: UserOrder[]) =>
  // Two undated orders subtract to NaN, which falls through to the step.
  orders.filter(isOnTheWay).sort((a, b) => arrival(a) - arrival(b) || currentStep(b) - currentStep(a))
