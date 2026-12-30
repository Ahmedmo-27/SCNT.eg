const Order = require("../models/Order");
const User = require("../models/User");

const ensureUserOrdersLinked = async (user) => {
  if (!user) return null;
  if (Array.isArray(user.orders) && user.orders.length > 0) return user;

  const legacyOrders = await Order.find({ user: user._id }).select("_id").sort({ createdAt: -1 });
  if (legacyOrders.length === 0) return user;

  user.orders = legacyOrders.map((order) => order._id);
  await user.save();
  return user;
};

const createOrder = async (payload) => {
  const order = await Order.create(payload);
  if (payload.user) {
    await User.findByIdAndUpdate(payload.user, { $addToSet: { orders: order._id } });
  }
  return order;
};

const findByUserId = async (userId) => {
  let user = await User.findById(userId).select("orders");
  user = await ensureUserOrdersLinked(user);
  if (!user || !Array.isArray(user.orders) || user.orders.length === 0) return [];

  const populatedUser = await User.findById(userId)
    .select("orders")
    .populate({
      path: "orders",
      options: { sort: { createdAt: -1 } },
      populate: { path: "items.product" },
    });

  return populatedUser?.orders || [];
};

// The whole account would carry the password hash into API replies.
const ORDER_REFS = [{ path: "items.product" }, { path: "user", select: "full_name email" }];
const findById = (id) => Order.findById(id).populate(ORDER_REFS);
const userHasOrder = async (userId, orderId) => {
  let user = await User.findById(userId).select("orders");
  user = await ensureUserOrdersLinked(user);
  if (!user) return false;
  return user.orders.some((id) => id.toString() === orderId.toString());
};

// Admin only, so it may name who referred the customer.
const findAll = () =>
  Order.find({}).populate([...ORDER_REFS, { path: "referredBy", select: "full_name" }]).sort({ createdAt: -1 });

const TRACKING_STEPS = ["CONFIRMED", "SHIPPED", "DELIVERED"];
/** Dates the new step and clears later ones, so moving an order back also moves its timeline back.
 * Returns null if the order is no longer at fromStatus, so stock moves once per change. */
const updateStatus = (id, status, details, fromStatus) => {
  const update = { $set: { ...details, status }, $unset: {} };
  const step = TRACKING_STEPS.indexOf(status);
  if (step >= 0) update.$set[`statusDates.${status}`] = new Date();
  if (step >= 0 || status === "PENDING") {
    for (const later of TRACKING_STEPS.slice(step + 1)) update.$unset[`statusDates.${later}`] = 1;
  }
  return Order.findOneAndUpdate({ _id: id, status: fromStatus }, update, { new: true });
};
const updateDetails = (id, details) => Order.findByIdAndUpdate(id, { $set: details }, { new: true });

module.exports = {
  createOrder,
  findByUserId,
  findById,
  userHasOrder,
  findAll,
  updateStatus,
  updateDetails,
};
