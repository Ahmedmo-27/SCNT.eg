const crypto = require("crypto");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const OfflineSale = require("../models/OfflineSale");
const Product = require("../models/Product");
const User = require("../models/User");
const ApiError = require("../utils/ApiError");
const { normalizeSize } = require("../utils/cogsCalculator");
const { phonePattern } = require("../utils/phone");

/** SCNT Circle program terms. Points are stamped on each order, so changing the rate never rewrites history. */
const POINTS_PER_EGP = 1;
const REWARDS = [
  { id: "DISCOVERY_SET", points: 400, picks: 3 },
  { id: "FREE_SHIPPING", points: 800, freeShipping: true },
  { id: "FREE_50ML", points: 3000, size: "50ml" },
];
/** What a member earns when a friend's first order is delivered. The friend gets a discovery set. */
const REFERRAL_POINTS = 400;
const REFERRAL_PICKS = 3;

const EARNED_STATUSES = ["SHIPPED", "DELIVERED", "PAID"];
const LOCK_TTL_MS = 60_000;

/** Fragrance spend only: discounts reduce it, shipping never counts. */
const calculatePoints = ({ subtotal, discount }) =>
  Math.floor(Math.max(0, Number(subtotal || 0) - Number(discount || 0)) * POINTS_PER_EGP);

/** An order can be marked paid after it is delivered, so the delivery date counts too. */
const isDelivered = (order) =>
  order.status !== "CANCELLED" && (order.status === "DELIVERED" || Boolean(order.statusDates?.DELIVERED));

/**
 * The balance is derived from orders instead of stored, so cancelling, reinstating
 * or deleting a sale corrects it with no extra bookkeeping.
 */
const tallyPoints = (orders = [], offlineSales = [], referrals = []) => {
  let earned = 0;
  let pending = 0;
  let redeemed = 0;

  for (const order of orders) {
    if (order.status === "CANCELLED") continue;
    // Orders placed before the program launched have no stamped points.
    const points = order.pointsEarned ?? calculatePoints(order);
    if (EARNED_STATUSES.includes(order.status)) earned += points;
    else pending += points;
    redeemed += order.pointsRedeemed || 0;
  }
  for (const sale of offlineSales) {
    if (sale.paymentStatus === "PAID") earned += calculatePoints(sale);
  }
  for (const order of referrals) {
    if (order.status === "CANCELLED") continue;
    if (isDelivered(order)) earned += order.referralPoints || 0;
    else pending += order.referralPoints || 0;
  }

  // Can dip below zero when a shipped order is refused after its points were spent.
  return { balance: Math.max(0, earned - redeemed), pending, redeemed };
};

const ORDER_FIELDS = "user status statusDates subtotal discount pointsEarned pointsRedeemed";
const REFERRAL_FIELDS = "referredBy referralPoints status statusDates";
const SALE_FIELDS = "user paymentStatus subtotal discount";

// No 0/O or 1/I/L, so a code survives being read aloud or copied by hand.
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 6;

/** The member's code, created the first time it is needed. */
const getOrCreateReferralCode = async (userId) => {
  const user = await User.findById(userId).select("referralCode").lean();
  if (!user || user.referralCode) return user?.referralCode || null;

  let code;
  do {
    code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join("");
  } while (await User.exists({ referralCode: code }));
  // Another request may have saved one first, so read back whichever won.
  await User.updateOne({ _id: userId, referralCode: null }, { $set: { referralCode: code } });
  return (await User.findById(userId).select("referralCode").lean())?.referralCode || null;
};

/** Members can refer friends once they have received an order themselves. */
const canRefer = (orders, sales) => orders.some(isDelivered) || sales.some((s) => s.paymentStatus === "PAID");

const loadPurchases = (userId) =>
  Promise.all([
    Order.find({ user: userId }).select(ORDER_FIELDS).lean(),
    OfflineSale.find({ user: userId }).select(SALE_FIELDS).lean(),
  ]);

const getSummary = async (userId) => {
  const [[orders, sales], referrals] = await Promise.all([
    loadPurchases(userId),
    Order.find({ referredBy: userId }).select(REFERRAL_FIELDS).lean(),
  ]);
  return {
    ...tallyPoints(orders, sales, referrals),
    pointsPerEgp: POINTS_PER_EGP,
    rewards: REWARDS,
    referralPoints: REFERRAL_POINTS,
    referralCode: canRefer(orders, sales) ? await getOrCreateReferralCode(userId) : null,
  };
};

/** Account id behind a working referral code. */
const findReferrer = async (rawCode) => {
  const code = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
  const referrer = code ? await User.findOne({ referralCode: code }).select("_id").lean() : null;
  if (!referrer || !canRefer(...(await loadPurchases(referrer._id)))) {
    throw new ApiError(400, "This referral code is not valid");
  }
  return referrer._id;
};

/** Checks a friend's code and first-order status; returns who earns the points and the gift to pack. */
const resolveReferral = async ({ code, userId, phone, picks }) => {
  const referredBy = await findReferrer(code);

  const samePhone = phonePattern(phone);
  const buyer = [{ customerPhone: samePhone }];
  const offlineBuyer = [{ "customer.phone": samePhone }];
  if (userId) {
    buyer.push({ user: userId });
    offlineBuyer.push({ user: userId });
  }
  const [ordered, boughtOffline] = await Promise.all([
    Order.exists({ status: { $ne: "CANCELLED" }, $or: buyer }),
    OfflineSale.exists({ $or: offlineBuyer }),
  ]);
  if (ordered || boughtOffline || String(userId) === String(referredBy)) {
    throw new ApiError(400, "Referral gifts are for first orders only. Remove the referral code to continue.");
  }

  return {
    referredBy,
    referralPoints: REFERRAL_POINTS,
    giftScents: await resolveGiftScents(picks, REFERRAL_PICKS),
  };
};

/** The scents a customer chose for a decant gift, with names kept as they were on the order date. */
const resolveGiftScents = async (picks, count) => {
  const ids = Array.isArray(picks) ? [...new Set(picks)] : [];
  const valid = ids.length === count && picks.length === count &&
    ids.every((id) => typeof id === "string" && mongoose.isValidObjectId(id));
  const products = valid ? await Product.find({ _id: { $in: ids } }).select("name").lean() : [];
  if (products.length !== count) throw new ApiError(400, `Choose ${count} different scents for your gift`);
  return products.map((p) => ({ product: p._id, name: p.name }));
};

/** Validates a reward against the balance and cart; returns its EGP value or gift. Call inside withLoyaltyLock. */
const resolveReward = async (userId, rewardId, items, picks, shipping) => {
  const reward = REWARDS.find((r) => r.id === rewardId);
  if (!reward) throw new ApiError(400, "Unknown reward");

  const { balance } = await getSummary(userId);
  if (balance < reward.points) {
    throw new ApiError(400, "You do not have enough points for this reward");
  }
  if (reward.picks) {
    return { ...reward, value: 0, giftScents: await resolveGiftScents(picks, reward.picks) };
  }

  if (reward.freeShipping) {
    if (shipping === 0) {
      throw new ApiError(400, "Shipping is already free on this order. Keep your points for another reward.");
    }
    return { ...reward, value: 0 };
  }

  const prices = items.filter((i) => normalizeSize(i.size) === reward.size).map((i) => i.price);
  if (prices.length === 0) {
    throw new ApiError(400, `Add a ${reward.size} bottle to your cart to use this reward`);
  }
  return { ...reward, value: Math.max(...prices) };
};

/** One checkout per customer at a time, so parallel requests cannot spend the same points or promo code twice. */
const withLoyaltyLock = async (userId, fn) => {
  const lockedAt = new Date();
  const locked = await User.findOneAndUpdate(
    {
      _id: userId,
      $or: [{ loyaltyLockedAt: null }, { loyaltyLockedAt: { $lt: new Date(lockedAt - LOCK_TTL_MS) } }],
    },
    { $set: { loyaltyLockedAt: lockedAt } }
  );
  // An unknown account falls through to the order code, which reports it properly.
  if (!locked && (await User.exists({ _id: userId }))) throw new ApiError(409, "Another order is being placed. Please try again in a moment.");
  try {
    return await fn();
  } finally {
    await User.updateOne({ _id: userId, loyaltyLockedAt: lockedAt }, { $set: { loyaltyLockedAt: null } });
  }
};

/** Account an offline sale should credit, matched on the email the admin typed. */
const findMemberIdByEmail = async (email) => {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized) return null;
  const user = await User.findOne({ email: normalized }).select("_id").lean();
  return user?._id || null;
};

/** Credits a member for an order they brought in without using their code. An empty email removes the credit. */
const setOrderReferrer = async (orderId, email) => {
  const order = await Order.findById(orderId);
  if (!order) throw new ApiError(404, "Order not found");
  if (order.status === "CANCELLED") throw new ApiError(400, "This order is cancelled");

  let referredBy = null;
  if (String(email || "").trim()) {
    referredBy = await findMemberIdByEmail(email);
    if (!referredBy) throw new ApiError(404, "No account uses this email");
    const ownPhone = phonePattern(order.customerPhone || order.address?.phone);
    const ownOrder =
      String(order.user) === String(referredBy) ||
      (ownPhone && (await User.exists({ _id: referredBy, "address.phone": ownPhone })));
    if (ownOrder) throw new ApiError(400, "Members cannot refer themselves");
  }

  return Order.findByIdAndUpdate(
    orderId,
    { $set: { referredBy, referralPoints: referredBy ? REFERRAL_POINTS : 0 } },
    { new: true }
  );
};

/** Points per customer plus program totals. shortcut: loads all orders, move to an aggregation past ~10k orders. */
const getAdminOverview = async () => {
  const [orders, sales] = await Promise.all([
    Order.find().select(`${ORDER_FIELDS} ${REFERRAL_FIELDS} customerPhone`).lean(),
    OfflineSale.find().select(`${SALE_FIELDS} customer.phone`).lean(),
  ]);

  // People, not accounts: one customer may order from two accounts, or buy offline with none.
  const purchases = new Map();
  const countPurchase = (id, phone, user) => {
    const person = String(phone || "").replace(/\D/g, "").slice(-10) || String(user || id);
    purchases.set(person, (purchases.get(person) || 0) + 1);
  };
  orders.filter((o) => o.status !== "CANCELLED").forEach((o) => countPurchase(o._id, o.customerPhone, o.user));
  sales.forEach((s) => countPurchase(s._id, s.customer?.phone, s.user));

  const byUser = new Map();
  const bucket = (id) => {
    const key = id.toString();
    if (!byUser.has(key)) byUser.set(key, { orders: [], sales: [], referrals: [] });
    return byUser.get(key);
  };
  orders.filter((o) => o.user).forEach((o) => bucket(o.user).orders.push(o));
  sales.filter((s) => s.user).forEach((s) => bucket(s.user).sales.push(s));
  orders.filter((o) => o.referredBy).forEach((o) => bucket(o.referredBy).referrals.push(o));

  const members = {};
  const giftPoints = Math.min(...REWARDS.map((r) => r.points));
  let outstandingPoints = 0;
  let membersWithReward = 0;
  let redeemedPoints = 0;
  for (const [userId, { orders: o, sales: s, referrals: r }] of byUser) {
    const tally = tallyPoints(o, s, r);
    members[userId] = tally;
    outstandingPoints += tally.balance;
    redeemedPoints += tally.redeemed;
    if (tally.balance >= giftPoints) membersWithReward += 1;
  }

  return {
    members,
    outstandingPoints,
    membersWithReward,
    redeemedPoints,
    buyers: purchases.size,
    repeatBuyers: [...purchases.values()].filter((n) => n > 1).length,
  };
};

module.exports = {
  POINTS_PER_EGP,
  REWARDS,
  REFERRAL_POINTS,
  calculatePoints,
  tallyPoints,
  getSummary,
  resolveReward,
  findReferrer,
  resolveReferral,
  setOrderReferrer,
  withLoyaltyLock,
  findMemberIdByEmail,
  getAdminOverview,
};
