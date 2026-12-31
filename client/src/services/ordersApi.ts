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
