const orderRepository = require("../repositories/orderRepository");
const productRepository = require("../repositories/productRepository");
const cartRepository = require("../repositories/cartRepository");
const userRepository = require("../repositories/userRepository");
const PromoCode = require("../models/PromoCode");
const Visit = require("../models/Visit");
const ApiError = require("../utils/ApiError");
const loyaltyService = require("./loyaltyService");
const {
  sendOrderConfirmationEmail,
  sendNewOrderNotificationEmail,
  sendOrderStatusEmail,
} = require("./emailService");
const { deleteCache } = require("../utils/cache");
const {
  normalizePromoCode,
  getProductPriceForSize,
  getPromoIfValid,
  hasUsedPromo,
  calculateDiscount,
} = require("../utils/promoHelper");
const { getShippingFee } = require("../utils/shipping");

const requiredAddressFields = ["fullName", "phone", "city", "addressLine1", "postalCode"];

const validateAddress = (address) => {
  if (!address) throw new ApiError(400, "Address is required");
  for (const field of requiredAddressFields) {
    if (!address[field]) {
      throw new ApiError(400, `Address field ${field} is required`);
    }
  }
};

const normalizeOrderOwner = (ownerArg) => {
  if (typeof ownerArg === "string") {
    return { userId: ownerArg, visitorId: null, sessionId: null };
  }
  if (ownerArg && typeof ownerArg === "object") {
    return {
      userId: ownerArg.userId || null,
      visitorId: ownerArg.visitorId ? String(ownerArg.visitorId).trim() : null,
      sessionId: ownerArg.sessionId ? String(ownerArg.sessionId).trim() : null,
    };
  }
  throw new ApiError(400, "Missing user or visitor identifier for order");
};

const createOrderFromCart = async (ownerArg, address, customerEmail = "", rewardId = "", rewardPicks = []) => {
  const { userId } = normalizeOrderOwner(ownerArg);
  const place = () => placeOrder(ownerArg, address, customerEmail, rewardId, rewardPicks);
  // Points and promo codes can each be spent once, so a customer places one order at a time.
  return userId ? loyaltyService.withLoyaltyLock(userId, place) : place();
};

const placeOrder = async (ownerArg, address, customerEmail, rewardId, rewardPicks) => {
  validateAddress(address);

  const owner = normalizeOrderOwner(ownerArg);
  if (!owner.userId) {
    throw new ApiError(401, "An account is required to place an order. Please register or log in.");
  }

  const user = await userRepository.findById(owner.userId).select("email full_name");
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  const customerName = user.full_name || address.fullName;
  const recipientEmail = user.email || String(customerEmail || address.email || "").trim();

  let cart = await cartRepository.findRawByUserId(owner.userId);
  if ((!cart || cart.items.length === 0) && owner.visitorId) {
    await cartRepository.mergeGuestCartIntoUserCart(owner.visitorId, owner.userId);
    cart = await cartRepository.findRawByUserId(owner.userId);
  }

  if (!cart || cart.items.length === 0) {
    throw new ApiError(400, "Cart is empty");
  }

  const productIds = cart.items.map((item) => item.product);
  const products = await productRepository.findByIds(productIds);
  const productMap = new Map(products.map((product) => [product._id.toString(), product]));

  const orderItems = [];
  const emailItems = [];
  let subtotal = 0;

  for (const item of cart.items) {
    const product = productMap.get(item.product.toString());
    if (!product) throw new ApiError(400, "Cart contains invalid product");
    if (product.stock < item.quantity) {
      throw new ApiError(400, `Insufficient stock for ${product.name}`);
    }

    const itemSize = item.size || "100ml";
    const unitPrice = getProductPriceForSize(product, itemSize);
    const quantity = Number(item.quantity);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new ApiError(400, `Invalid price for ${product.name}`);
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new ApiError(400, `Invalid quantity for ${product.name}`);
    }

    orderItems.push({
      product: product._id,
      size: itemSize,
      quantity,
      price: unitPrice,
    });
    emailItems.push({
      name: `${product.name} (${itemSize})`,
      quantity,
      unitPrice,
      lineTotal: unitPrice * quantity,
    });
    subtotal += unitPrice * quantity;
  }

  const promo = await getPromoIfValid(cart.promoCode, subtotal, cart.items);
  if (cart.promoCode && String(cart.promoCode).trim() && !promo) {
    throw new ApiError(
      400,
      `The promo code "${cart.promoCode}" is no longer valid or applicable to the items in your cart. Please remove or update it before completing checkout.`
    );
  }

  if (promo && (await hasUsedPromo(promo.code, { userId: owner.userId, phone: address.phone }))) {
    throw new ApiError(
      400,
      `The promo code "${promo.code}" has already been used with this account or phone number. Remove it from your cart to continue.`
    );
  }

  if (rewardId && promo) {
    throw new ApiError(400, "A reward cannot be combined with a promo code. Remove one to continue.");
  }
  // Checked before stock is touched, so a refused reward leaves inventory alone.
  const reward = rewardId
    ? await loyaltyService.resolveReward(owner.userId, rewardId, orderItems, rewardPicks)
    : null;
  const giftScents = reward?.giftScents || [];
  if (giftScents.length > 0) {
    emailItems.push({
      name: `SCNT Circle gift, 3ml each: ${giftScents.map((g) => g.name).join(", ")}`,
      quantity: 1,
      unitPrice: 0,
      lineTotal: 0,
    });
  }

  for (const item of cart.items) {
    await productRepository.updateProduct(item.product, { $inc: { stock: -item.quantity } });
  }

  const discount = reward
    ? reward.value
    : calculateDiscount(promo, subtotal, cart.items, productMap);
  // Checkout sends the governorate as addressLine2.
  const shipping = getShippingFee(subtotal, address.addressLine2);
  const total = Math.max(0, subtotal + shipping - discount);

  const orderPayload = {
    user: owner.userId,
    isGuest: false,
    visitorId: owner.visitorId || null,
    customerEmail: recipientEmail,
    customerPhone: address.phone,
    items: orderItems,
    subtotal,
    shipping,
    discount,
    promoCode: promo?.code || "",
    pointsEarned: loyaltyService.calculatePoints({ subtotal, discount }),
    pointsRedeemed: reward?.points || 0,
    reward: reward?.id || "",
    giftScents,
    total,
    address,
  };

  const order = await orderRepository.createOrder(orderPayload);

  await cartRepository.upsertByUserId(owner.userId, [], "");
  await deleteCache(`cart:user:${owner.userId}`);
  if (owner.visitorId) {
    await cartRepository.upsertByOwner({ visitorId: owner.visitorId }, [], "");
    await deleteCache(`cart:guest:${owner.visitorId}`);
  }

  // Track order completion milestone for buying funnel analytics
  Visit.create({
    visitorId: owner.visitorId || cart.visitorId || (owner.userId ? `user_${owner.userId}` : "guest"),
    sessionId: owner.sessionId || cart.sessionId || `session_${order._id}`,
    path: `/order-confirmation/${order._id}`,
    title: "Order Placed",
    userId: owner.userId || null,
    stage: "order_placed",
    action: "order_placed",
    metadata: {
      orderId: order._id.toString(),
      total: order.total,
      promoCode: order.promoCode,
      itemCount: order.items.length,
      isGuest: !owner.userId,
    },
  }).catch(() => {});

  sendNewOrderNotificationEmail({
    order,
    customerName,
    customerEmail: recipientEmail,
    items: emailItems,
  }).catch((error) => {
    console.error("Failed to send new order notification email:", error.message);
  });

  if (recipientEmail) {
    sendOrderConfirmationEmail({
      to: recipientEmail,
      customerName,
      orderNumber: order._id,
      orderDate: order.createdAt || new Date(),
      items: emailItems,
      subtotal: order.subtotal,
      shipping: order.shipping,
      discount: order.discount,
      total: order.total,
      shippingAddress: order.address,
      pointsEarned: order.pointsEarned,
    }).catch((error) => {
      console.error("Failed to send order confirmation email:", error.message);
    });
  }

  return order;
};

const getMyOrders = (userId) => orderRepository.findByUserId(userId);

const getOrderById = async (id, currentUser, visitorId = null) => {
  const order = await orderRepository.findById(id);
  if (!order) throw new ApiError(404, "Order not found");

  const isAdmin = currentUser?.role === "admin";
  if (isAdmin) return order;

  if (currentUser?.userId) {
    const isOwner = await orderRepository.userHasOrder(currentUser.userId, order._id);
    if (isOwner) return order;
  }

  if (order.isGuest && visitorId && order.visitorId === String(visitorId).trim()) {
    return order;
  }

  throw new ApiError(403, "Not authorized");
};

const restoreOrderStock = async (order) => {
  if (!order || !Array.isArray(order.items)) return;
  for (const item of order.items) {
    const prodId = item.product?._id || item.product;
    if (!prodId) continue;
    const product = await productRepository.findById(prodId);
    if (product) {
      const updateQuery = { $inc: { stock: item.quantity } };
      if (Array.isArray(product.sizes) && product.sizes.length > 0) {
        updateQuery.sizes = product.sizes.map((s) => {
          if (s.size === item.size) {
            return {
              size: s.size,
              price: s.price,
              stock: (Number(s.stock) || 0) + item.quantity,
            };
          }
          return s;
        });
      }
      await productRepository.updateProduct(product._id, updateQuery);
    }
  }
};

const deductOrderStock = async (order) => {
  if (!order || !Array.isArray(order.items)) return;
  for (const item of order.items) {
    const prodId = item.product?._id || item.product;
    if (!prodId) continue;
    const product = await productRepository.findById(prodId);
    if (product) {
      const updateQuery = { $inc: { stock: -item.quantity } };
      if (Array.isArray(product.sizes) && product.sizes.length > 0) {
        updateQuery.sizes = product.sizes.map((s) => {
          if (s.size === item.size) {
            return {
              size: s.size,
              price: s.price,
              stock: Math.max(0, (Number(s.stock) || 0) - item.quantity),
            };
          }
          return s;
        });
      }
      await productRepository.updateProduct(product._id, updateQuery);
    }
  }
};

const getAllOrders = () => orderRepository.findAll();

/** Missing fields are left alone; empty ones are cleared. */
const parseTrackingDetails = ({ expectedDelivery, trackingNote }) => {
  const details = {};
  if (expectedDelivery !== undefined) {
    const valid =
      typeof expectedDelivery === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(expectedDelivery) &&
      !Number.isNaN(Date.parse(expectedDelivery));
    if (expectedDelivery && !valid) throw new ApiError(400, "Invalid expected delivery date");
    details.expectedDelivery = expectedDelivery ? new Date(expectedDelivery) : null;
  }
  if (trackingNote !== undefined) {
    if (typeof trackingNote !== "string" || trackingNote.trim().length > 500) {
      throw new ApiError(400, "Tracking note must be text of at most 500 characters");
    }
    details.trackingNote = trackingNote.trim();
  }
  return details;
};

const updateOrderStatus = async (id, status, tracking = {}) => {
  const allowed = ["PENDING", "CONFIRMED", "PAID", "SHIPPED", "DELIVERED", "CANCELLED"];
  if (!allowed.includes(status)) {
    throw new ApiError(400, "Invalid status");
  }
  const details = parseTrackingDetails(tracking);

  const existing = await orderRepository.findById(id);
  if (!existing) throw new ApiError(404, "Order not found");

  if (existing.status === status) {
    if (Object.keys(details).length === 0) return existing;
    const updated = await orderRepository.updateDetails(id, details);
    await deleteCache("admin:orders:all");
    return updated;
  }

  // Orders shipped before step dates existed would otherwise fall back to Confirmed once paid.
  if (
    status === "PAID" &&
    ["SHIPPED", "DELIVERED"].includes(existing.status) &&
    !existing.statusDates?.[existing.status]
  ) {
    details[`statusDates.${existing.status}`] = existing.updatedAt;
  }

  if (status === "CANCELLED" && existing.status !== "CANCELLED") {
    await restoreOrderStock(existing);
  } else if (existing.status === "CANCELLED" && status !== "CANCELLED") {
    await deductOrderStock(existing);
  }

  const order = await orderRepository.updateStatus(id, status, details);
  if (!order) throw new ApiError(404, "Order not found");

  await deleteCache("admin:orders:all");
  await deleteCache("admin:dashboard:summary");

  const recipient = order.customerEmail || existing.user?.email;
  if (recipient && (status === "SHIPPED" || status === "DELIVERED")) {
    sendOrderStatusEmail({
      to: recipient,
      customerName: order.address?.fullName,
      orderNumber: order._id,
      status,
      expectedDelivery: order.expectedDelivery,
      note: order.trackingNote,
    }).catch((error) => {
      console.error("Failed to send order status email:", error.message);
    });
  }

  return order;
};

const cancelOrder = async (id, currentUser, reason = "") => {
  const order = await orderRepository.findById(id);
  if (!order) throw new ApiError(404, "Order not found");

  const isAdmin = currentUser?.role === "admin";
  const isOwner =
    currentUser?.userId &&
    order.user &&
    ((order.user._id && order.user._id.toString() === currentUser.userId.toString()) ||
      order.user.toString() === currentUser.userId.toString());

  if (!isAdmin && !isOwner) {
    throw new ApiError(403, "Not authorized to cancel this order");
  }

  if (order.status === "CANCELLED") {
    throw new ApiError(400, "Order is already cancelled");
  }

  if (!isAdmin && ["SHIPPED", "DELIVERED", "PAID"].includes(order.status)) {
    throw new ApiError(
      400,
      "Orders that have already been shipped or paid cannot be cancelled online. Please contact support."
    );
  }

  await restoreOrderStock(order);

  const updatedOrder = await orderRepository.updateStatus(id, "CANCELLED");

  await deleteCache("admin:orders:all");
  await deleteCache("admin:dashboard:summary");

  return updatedOrder;
};

module.exports = {
  createOrderFromCart,
  getMyOrders,
  getOrderById,
  getAllOrders,
  updateOrderStatus,
  cancelOrder,
  restoreOrderStock,
  deductOrderStock,
};
