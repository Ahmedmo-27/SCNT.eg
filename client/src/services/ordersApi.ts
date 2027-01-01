import { apiGetDataAuthed, apiPostDataAuthed, apiPostCartData } from './api'

export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'PAID' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED'

export type OrderLineProduct = {
  _id: string
  name: string
  slug?: string
  images?: string[]
  translations?: { ar?: { name?: string } }
}

export type OrderLine = {
  quantity: number
  price: number
  size?: string
  product: OrderLineProduct | string | null
}

export type UserOrder = {
  _id: string
  total: number
  pointsEarned?: number
  status: OrderStatus
  statusDates?: Partial<Record<'CONFIRMED' | 'SHIPPED' | 'DELIVERED', string>>
  expectedDelivery?: string | null
  trackingNote?: string
  createdAt: string
  items: OrderLine[]
  address?: {
    fullName: string
    phone: string
    city: string
    addressLine1: string
    addressLine2?: string
    postalCode?: string
  }
}

export type CreateOrderAddress = {
  fullName: string
  phone: string
  city: string
  addressLine1: string
  addressLine2?: string
  postalCode?: string
}

export function fetchMyOrders(): Promise<UserOrder[]> {
  return apiGetDataAuthed<UserOrder[]>('/orders/my-orders')
}

/** Purchases made with the member's phone number before they had an account. */
export type PastPurchases = {
  /** TAP adds them at once; EMAIL and DETAILS need an emailed code, DETAILS after matching name and governorate. */
  step: 'TAP' | 'EMAIL' | 'DETAILS'
  orders: number
  sales: number
  /** Where the code goes, partly hidden */
  email: string | null
  /** A code was sent earlier and still works */
  codeSent: boolean
  /** null when the purchase is under another name */
  points: number | null
}

export function fetchPastPurchases(): Promise<PastPurchases | null> {
  return apiGetDataAuthed<PastPurchases | null>('/orders/past')
}

export function claimPastSales(): Promise<unknown> {
  return apiPostDataAuthed('/orders/past/claim', {})
}

export function sendPastPurchaseCode(details: { name?: string; governorate?: string }): Promise<unknown> {
  return apiPostDataAuthed('/orders/past/code', details)
}

export function confirmPastPurchases(code: string): Promise<unknown> {
  return apiPostDataAuthed('/orders/past/confirm', { code })
}

/** Creates an order from the current server cart (guest or signed in). */
export function createOrder(
  address: CreateOrderAddress,
  customerEmail?: string,
  reward?: string,
  rewardPicks?: string[],
  referralCode?: string,
): Promise<UserOrder> {
  return apiPostCartData<UserOrder>('/orders', { address, customerEmail, reward, rewardPicks, referralCode })
}

/** Cancels an order owned by the authenticated user (only if not yet shipped). */
export function cancelMyOrder(orderId: string, reason?: string): Promise<UserOrder> {
  return apiPostDataAuthed<UserOrder>(`/orders/${orderId}/cancel`, { reason })
}
