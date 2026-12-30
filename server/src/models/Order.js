const mongoose = require("mongoose");

const orderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    size: { type: String, default: "100ml" },
    quantity: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const addressSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    city: { type: String, required: true },
    addressLine1: { type: String, required: true },
    addressLine2: { type: String, default: "" },
    postalCode: { type: String, default: "" },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    isGuest: { type: Boolean, default: false, index: true },
    visitorId: { type: String, default: null, index: true },
    customerEmail: { type: String, default: "", trim: true },
    customerPhone: { type: String, default: "", trim: true },
    items: { type: [orderItemSchema], required: true },
    subtotal: { type: Number, required: true, min: 0, default: 0 },
    shipping: { type: Number, required: true, min: 0, default: 0 },
    discount: { type: Number, required: true, min: 0, default: 0 },
    promoCode: { type: String, default: "" },
    // No default: a missing value marks an order placed before the loyalty program.
    pointsEarned: { type: Number, min: 0 },
    pointsRedeemed: { type: Number, default: 0, min: 0 },
    reward: { type: String, default: "" },
    // The member whose code brought this first order, and what they earn once it is delivered.
    referredBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    referralPoints: { type: Number, default: 0, min: 0 },
    // Free 3ml decants to pack. Kept out of items, which would take bottles out of stock.
    giftScents: [
      {
        _id: false,
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
        name: String,
      },
    ],
    total: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["PENDING", "CONFIRMED", "PAID", "SHIPPED", "DELIVERED", "CANCELLED"],
      default: "PENDING",
      index: true,
    },
    statusDates: {
      CONFIRMED: Date,
      SHIPPED: Date,
      DELIVERED: Date,
    },
    expectedDelivery: { type: Date, default: null },
    trackingNote: { type: String, default: "", trim: true, maxlength: 500 },
    address: { type: addressSchema, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Order", orderSchema);
