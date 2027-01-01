const crypto = require("crypto");
const Order = require("../models/Order");
const OfflineSale = require("../models/OfflineSale");
const User = require("../models/User");
const ApiError = require("../utils/ApiError");
const { phonePattern } = require("../utils/phone");
const { deleteCache, invalidatePattern } = require("../utils/cache");
const { calculatePoints } = require("./loyaltyService");
const { sendPastPurchaseCodeEmail } = require("./emailService");

const CODE_TTL_MINUTES = 15;
const MAX_ATTEMPTS = 5;

/** Words of a name, ignoring case, accents and the Arabic letters people spell in more than one way. */
const nameWords = (value) =>
  String(value || "")
    .normalize("NFKD")
    .replace(/[\p{M}ـ]/gu, "")
    .toLowerCase()
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** "Marwan" matches "Marwan Ali", but "Marwan Ali" does not match "Marwan Samir". */
const sameName = (a, b) => {
  const [short, long] = [nameWords(a), nameWords(b)].sort((x, y) => x.length - y.length);
  return short.length > 0 && short.every((word) => long.includes(word));
};

const samePlace = (a, b) => nameWords(a).length > 0 && nameWords(a).join(" ") === nameWords(b).join(" ");

const cleanEmail = (value) => {
  const email = String(value || "").trim().toLowerCase();
  return email.includes("@") ? email : "";
};
const maskEmail = (email) => email.replace(/^(.).*(?=@)/, "$1•••");
const hashCode = (userId, code) => crypto.createHash("sha256").update(`${userId}:${code}`).digest("hex");

/** Ownerless purchases made with the phone saved on the account. Unpaid sales wait, as they earn nothing yet. */
const findUnclaimed = async (user) => {
  const phone = phonePattern(user.address?.phone);
  if (!phone) return [];
  const [orders, sales] = await Promise.all([
    Order.find({ user: null, status: { $ne: "CANCELLED" }, $or: [{ customerPhone: phone }, { "address.phone": phone }] })
      .select("customerEmail address subtotal discount createdAt")
      .lean(),
    OfflineSale.find({ user: null, paymentStatus: "PAID", "customer.phone": phone })
      .select("customer subtotal discount saleDate")
      .lean(),
  ]);
  return [
    ...orders.map((o) => ({
      id: o._id,
      isOrder: true,
      date: o.createdAt,
      name: o.address?.fullName,
      places: [o.address?.addressLine2, o.address?.city],
      email: cleanEmail(o.customerEmail),
      points: calculatePoints(o),
    })),
    ...sales.map((s) => ({
      id: s._id,
      isOrder: false,
      date: s.saleDate,
      name: s.customer?.fullName === "Walk-in Customer" ? "" : s.customer?.fullName,
      email: cleanEmail(s.customer?.email),
      points: calculatePoints(s),
    })),
  ].sort((a, b) => b.date - a.date);
};

/**
 * What the customer can confirm next, and how:
 * TAP: shop sales in their own name. EMAIL: a code to the email on the purchase.
 * DETAILS: no email on the purchase, so its details must match and the code goes to their own email.
 */
const nextBatch = async (user) => {
  const all = await findUnclaimed(user);
  const tap = all.filter((p) => !p.isOrder && sameName(p.name, user.full_name));
  if (tap.length) return { step: "TAP", purchases: tap };

  const email = all.find((p) => p.email)?.email;
  if (email) return { step: "EMAIL", email, purchases: all.filter((p) => p.email === email) };

  const named = all.filter((p) => nameWords(p.name).length > 0);
  return named.length ? { step: "DETAILS", email: cleanEmail(user.email), purchases: named } : null;
};

const loadUser = async (userId) => {
  const user = await User.findById(userId).select("full_name email address +pastPurchaseCode").lean();
  if (!user) throw new ApiError(404, "User not found");
  return user;
};

/** Says that purchases exist, never what they are: the phone number is not proven to be theirs yet. */
const getPastPurchases = async (userId) => {
  const user = await loadUser(userId);
  const batch = await nextBatch(user);
  if (!batch) return null;
  const { step, email, purchases } = batch;
  const orders = purchases.filter((p) => p.isOrder).length;
  const pending = user.pastPurchaseCode;
  const sentIds = pending ? [...pending.orders, ...pending.sales].map(String) : [];
  return {
    step,
    orders,
    sales: purchases.length - orders,
    email: email ? maskEmail(email) : null,
    // Phones often reload the page while the customer is reading the email.
    codeSent:
      purchases.some((p) => sentIds.includes(String(p.id))) &&
      pending.expiresAt > new Date() &&
      pending.attempts < MAX_ATTEMPTS,
    // Points show what was spent, so a stranger's name gets no number.
    points: purchases.every((p) => sameName(p.name, user.full_name))
      ? purchases.reduce((sum, p) => sum + p.points, 0)
      : null,
  };
};

const link = async (userId, orderIds, saleIds) => {
  const orders = await Order.find({ _id: { $in: orderIds }, user: null, status: { $ne: "CANCELLED" } })
    .select("subtotal discount referredBy")
    .lean();
  const linked = [];
  for (const order of orders) {
    const ownReferral = String(order.referredBy) === String(userId);
    const { modifiedCount } = await Order.updateOne(
      { _id: order._id, user: null },
      {
        $set: {
          user: userId,
          isGuest: false,
          pointsEarned: calculatePoints(order),
          // Nobody earns a referral from their own order.
          ...(ownReferral && { referredBy: null, referralPoints: 0 }),
        },
      }
    );
    if (modifiedCount) linked.push(order._id);
  }
  if (linked.length) await User.updateOne({ _id: userId }, { $addToSet: { orders: { $each: linked } } });
  const sales = await OfflineSale.updateMany({ _id: { $in: saleIds }, user: null }, { $set: { user: userId } });

  await deleteCache("admin:orders:all");
  await invalidatePattern("admin:dashboard:*");
  return { orders: linked.length, sales: sales.modifiedCount };
};

const claimNamedSales = async (userId) => {
  const batch = await nextBatch(await loadUser(userId));
  if (batch?.step !== "TAP") throw new ApiError(400, "There is nothing to add");
  return link(userId, [], batch.purchases.map((p) => p.id));
};

const sendCode = async (userId, { name, governorate } = {}) => {
  const user = await loadUser(userId);
  const batch = await nextBatch(user);
  if (!batch || batch.step === "TAP") throw new ApiError(400, "There is nothing to confirm");

  let { purchases } = batch;
  if (batch.step === "DETAILS") {
    purchases = purchases.filter(
      (p) => sameName(p.name, name) && (!p.isOrder || p.places.some((place) => samePlace(place, governorate)))
    );
    if (!purchases.length) throw new ApiError(400, "These details do not match your past purchase");
  }

  const code = String(crypto.randomInt(1_000_000)).padStart(6, "0");
  await User.updateOne(
    { _id: userId },
    {
      $set: {
        pastPurchaseCode: {
          hash: hashCode(userId, code),
          expiresAt: new Date(Date.now() + CODE_TTL_MINUTES * 60 * 1000),
          attempts: 0,
          orders: purchases.filter((p) => p.isOrder).map((p) => p.id),
          sales: purchases.filter((p) => !p.isOrder).map((p) => p.id),
        },
      },
    }
  );
  const result = await sendPastPurchaseCodeEmail({ to: batch.email, code, expiresInMinutes: CODE_TTL_MINUTES });
  if (!result.sent) throw new ApiError(502, "We could not send the email. Please try again later.");
  return { email: maskEmail(batch.email) };
};

const confirmCode = async (userId, rawCode) => {
  // Counted before the check, so parallel guesses cannot pass the limit.
  const user = await User.findOneAndUpdate(
    {
      _id: userId,
      "pastPurchaseCode.expiresAt": { $gt: new Date() },
      "pastPurchaseCode.attempts": { $lt: MAX_ATTEMPTS },
    },
    { $inc: { "pastPurchaseCode.attempts": 1 } },
    { new: true }
  ).select("+pastPurchaseCode");
  const pending = user?.pastPurchaseCode;
  const code = typeof rawCode === "string" ? rawCode.trim() : "";
  if (!pending || pending.hash !== hashCode(userId, code)) {
    throw new ApiError(400, "This code is wrong or has expired");
  }
  await User.updateOne({ _id: userId }, { $unset: { pastPurchaseCode: 1 } });
  return link(userId, pending.orders, pending.sales);
};

module.exports = { getPastPurchases, claimNamedSales, sendCode, confirmCode, sameName };
