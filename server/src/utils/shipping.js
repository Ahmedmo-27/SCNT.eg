const SHIPPING_FEE_EGP = 80;
const FREE_SHIPPING_MIN_EGP = 1500;

/**
 * Free for Cairo orders whose items reach the minimum before discounts.
 * Keep in step with client/src/lib/shipping.ts.
 */
const getShippingFee = (subtotal, governorate) =>
  String(governorate || "").trim() === "Cairo" && subtotal >= FREE_SHIPPING_MIN_EGP
    ? 0
    : SHIPPING_FEE_EGP;

module.exports = { getShippingFee };
