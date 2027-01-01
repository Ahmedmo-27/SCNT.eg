const mongoose = require("mongoose");

const addressSchema = new mongoose.Schema(
  {
    fullName: { type: String, default: "" },
    phone: { type: String, default: "" },
    city: { type: String, default: "" },
    addressLine1: { type: String, default: "" },
    addressLine2: { type: String, default: "" },
    postalCode: { type: String, default: "" },
  },
  { _id: false }
);

const wishlistItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    full_name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true },
    address: { type: addressSchema, default: () => ({}) },
    cart: { type: mongoose.Schema.Types.ObjectId, ref: "Cart", default: null },
    wishlist: { type: [wishlistItemSchema], default: [] },
    orders: [{ type: mongoose.Schema.Types.ObjectId, ref: "Order" }],
    role: { type: String, enum: ["user", "admin"], default: "user" },
    isEmailVerified: { type: Boolean, default: false },
    emailVerificationToken: { type: String, default: null },
    emailVerificationExpiresAt: { type: Date, default: null },
    passwordResetToken: { type: String, default: null },
    passwordResetExpiresAt: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
    marketingOptOut: { type: Boolean, default: false },
    loyaltyLockedAt: { type: Date, default: null },
    referralCode: { type: String, default: null },
    // Emailed code that moves these past guest purchases into the account
    pastPurchaseCode: {
      type: {
        _id: false,
        hash: String,
        expiresAt: Date,
        attempts: Number,
        orders: [mongoose.Schema.Types.ObjectId],
        sales: [mongoose.Schema.Types.ObjectId],
      },
      default: undefined,
      select: false,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
