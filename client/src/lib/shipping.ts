export const SHIPPING_FEE_EGP = 80
export const FREE_SHIPPING_MIN_EGP = 1500

/**
 * Free for Cairo orders whose items reach the minimum before discounts.
 * The server decides the real charge: keep in step with server/src/utils/shipping.js.
 */
export function shippingFee(subtotal: number, governorate: string): number {
  return governorate === 'Cairo' && subtotal >= FREE_SHIPPING_MIN_EGP ? 0 : SHIPPING_FEE_EGP
}
