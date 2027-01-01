const asyncHandler = require("../utils/asyncHandler");
const { successResponse } = require("../utils/apiResponse");
const orderService = require("../services/orderService");
const loyaltyService = require("../services/loyaltyService");
const ApiError = require("../utils/ApiError");
const PromoCode = require("../models/PromoCode");
const User = require("../models/User");
const Product = require("../models/Product");
const Collection = require("../models/Collection");
const Order = require("../models/Order");
const OfflineSale = require("../models/OfflineSale");
const userRepository = require("../repositories/userRepository");
const env = require("../config/env");
const { sendPromotionalEmail } = require("../services/emailService");
const { getCache, setCache, deleteCache, invalidatePattern } = require("../utils/cache");
const { recordAuditAction } = require("../utils/auditLogger");
const {
  getOrCreateCostConfig,
  calculateStorewideRevenueAndSales,
  buildProductCogsMap,
  calculateSingleOrderMarginAndCogs,
} = require("../utils/cogsCalculator");

const getAllOrders = asyncHandler(async (req, res) => {
  const cacheKey = "admin:orders:all";

  // Try to get from cache
  const cachedOrders = await getCache(cacheKey);
  if (cachedOrders) {
    return res.status(200).json(successResponse(cachedOrders));
  }

  const [orders, products, costConfig] = await Promise.all([
    orderService.getAllOrders(),
    Product.find().lean(),
    getOrCreateCostConfig(),
  ]);

  const { productMap, defaultSizeCogs } = buildProductCogsMap(products, costConfig);

  const enrichedOrders = orders.map((o) => {
    const raw = typeof o.toObject === "function" ? o.toObject() : { ...o };
    const metrics = calculateSingleOrderMarginAndCogs(raw, productMap, defaultSizeCogs);
    return {
      ...raw,
      cogs: metrics.cogs,
      netRevenue: metrics.netRevenue,
      marginPercent: metrics.marginPercent,
      items: metrics.items,
    };
  });

  // Cache for 10 minutes (orders change frequently)
  await setCache(cacheKey, enrichedOrders, 600);

  res.status(200).json(successResponse(enrichedOrders));
});

const updateOrderStatus = asyncHandler(async (req, res) => {
  const { status, expectedDelivery, trackingNote } = req.body;
  const order = await orderService.updateOrderStatus(req.params.id, status, {
    expectedDelivery,
    trackingNote,
  });
  
  // Invalidate related caches
  await deleteCache("admin:orders:all");
  await invalidatePattern("admin:dashboard:*");

  await recordAuditAction(req, {
    action: "ORDER_STATUS_UPDATE",
    targetType: "Order",
    targetId: req.params.id,
    details: { status, expectedDelivery, trackingNote },
  });
  
  res.status(200).json(successResponse(order, "Order status updated"));
});

const updateOrderReferrer = asyncHandler(async (req, res) => {
  const email = String(req.body?.email || "").trim();
  const order = await loyaltyService.setOrderReferrer(req.params.id, email);
  await deleteCache("admin:orders:all");
  await recordAuditAction(req, {
    action: "ORDER_REFERRER_UPDATE",
    targetType: "Order",
    targetId: req.params.id,
    details: { email },
  });
  res.status(200).json(successResponse(order, "Referral updated"));
});

const normalizeSizes = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val.map((s) => String(s).trim()).filter(Boolean);
  if (typeof val === "string") return val.split(",").map((s) => s.trim()).filter(Boolean);
  return [];
};

const normalizeApplicableProducts = (list) => {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && (item.product || item.productId))
    .map((item) => {
      const product = item.product?._id || item.product || item.productId;
      const rawCount = item.maxCount != null && item.maxCount !== "" ? Number(item.maxCount) : null;
      const maxCount = Number.isFinite(rawCount) && rawCount > 0 ? rawCount : null;
      const rawSizes = Array.isArray(item.sizes)
        ? item.sizes
        : typeof item.sizes === "string" && item.sizes.trim()
        ? item.sizes.split(",").map((s) => s.trim()).filter(Boolean)
        : [];
      return { product, maxCount, sizes: rawSizes };
    });
};

const listPromoCodes = asyncHandler(async (_req, res) => {
  const cacheKey = "admin:promoCodes:all";

  // Try to get from cache
  const cachedPromos = await getCache(cacheKey);
  if (cachedPromos) {
    return res.status(200).json(successResponse(cachedPromos));
  }

  const promos = await PromoCode.find({})
    .populate("applicableProducts.product", "name price sizes images slug")
    .sort({ createdAt: -1 });
  
  // Cache for 30 minutes (promos change less frequently)
  await setCache(cacheKey, promos, 1800);
  
  res.status(200).json(successResponse(promos));
});

const createPromoCode = asyncHandler(async (req, res) => {
  const promo = await PromoCode.create({
    code: req.body?.code,
    discountType: req.body?.discountType,
    discountValue: req.body?.discountValue,
    discountScope: req.body?.discountScope === "WHOLE_CART" ? "WHOLE_CART" : "CERTAIN_PRODUCTS",
    applicableSizes: normalizeSizes(req.body?.applicableSizes),
    minSubtotal: req.body?.minSubtotal,
    maxDiscount: req.body?.maxDiscount,
    isActive: req.body?.isActive,
    startsAt: req.body?.startsAt,
    expiresAt: req.body?.expiresAt,
    applicableProducts: normalizeApplicableProducts(req.body?.applicableProducts),
  });
  
  // Invalidate cache
  await deleteCache("admin:promoCodes:all");

  const populated = await PromoCode.findById(promo._id).populate(
    "applicableProducts.product",
    "name price sizes images slug"
  );

  await recordAuditAction(req, {
    action: "PROMO_CREATE",
    targetType: "PromoCode",
    targetId: promo._id?.toString(),
    details: {
      code: promo.code,
      discountType: promo.discountType,
      discountValue: promo.discountValue,
      discountScope: promo.discountScope,
      applicableSizes: promo.applicableSizes,
      applicableProducts: promo.applicableProducts,
    },
  });
  
  res.status(201).json(successResponse(populated || promo, "Promo code created"));
});

const updatePromoCode = asyncHandler(async (req, res) => {
  const updateData = {
    code: req.body?.code,
    discountType: req.body?.discountType,
    discountValue: req.body?.discountValue,
    discountScope: req.body?.discountScope === "WHOLE_CART" ? "WHOLE_CART" : "CERTAIN_PRODUCTS",
    minSubtotal: req.body?.minSubtotal,
    maxDiscount: req.body?.maxDiscount,
    isActive: req.body?.isActive,
    startsAt: req.body?.startsAt,
    expiresAt: req.body?.expiresAt,
  };
  if (req.body?.applicableSizes !== undefined) {
    updateData.applicableSizes = normalizeSizes(req.body?.applicableSizes);
  }
  if (req.body?.applicableProducts !== undefined) {
    updateData.applicableProducts = normalizeApplicableProducts(req.body?.applicableProducts);
  }

  const promo = await PromoCode.findByIdAndUpdate(
    req.params.id,
    updateData,
    { new: true, runValidators: true }
  ).populate("applicableProducts.product", "name price sizes images slug");
  if (!promo) throw new ApiError(404, "Promo code not found");
  
  // Invalidate cache
  await deleteCache("admin:promoCodes:all");

  await recordAuditAction(req, {
    action: "PROMO_UPDATE",
    targetType: "PromoCode",
    targetId: promo._id?.toString(),
    details: { code: promo.code },
  });
  
  res.status(200).json(successResponse(promo, "Promo code updated"));
});

const deletePromoCode = asyncHandler(async (req, res) => {
  const deleted = await PromoCode.findByIdAndDelete(req.params.id);
  if (!deleted) throw new ApiError(404, "Promo code not found");
  
  // Invalidate cache
  await deleteCache("admin:promoCodes:all");

  await recordAuditAction(req, {
    action: "PROMO_DELETE",
    targetType: "PromoCode",
    targetId: req.params.id,
    details: { code: deleted.code },
  });
  
  res.status(200).json(successResponse(null, "Promo code deleted"));
});


const getDashboardSummary = asyncHandler(async (_req, res) => {
  const cacheKey = "admin:dashboard:summary";

  // Try to get from cache
  const cachedSummary = await getCache(cacheKey);
  if (cachedSummary) {
    return res.status(200).json(successResponse(cachedSummary));
  }

  const [
    usersCount,
    productsCount,
    ordersCount,
    collectionsCount,
    pendingOrders,
    offlineSalesCount,
    orders,
    offlineSales,
    products,
    costConfig,
  ] = await Promise.all([
    User.countDocuments({}),
    Product.countDocuments({}),
    Order.countDocuments({}),
    Collection.countDocuments({}),
    Order.countDocuments({ status: "PENDING" }),
    OfflineSale.countDocuments({}),
    Order.find({ status: { $ne: "CANCELLED" } }).select("items giftScents total subtotal discount shipping status").lean(),
    OfflineSale.find({}).select("items total subtotal discount channel").lean(),
    Product.find({}).select("name slug price sizes oilCostPerKg oilCostPerMl").lean(),
    getOrCreateCostConfig(),
  ]);

  const marginMetrics = calculateStorewideRevenueAndSales({
    orders,
    offlineSales,
    products,
    config: costConfig,
  });

  const summary = {
    usersCount,
    productsCount,
    ordersCount,
    collectionsCount,
    pendingOrders,
    totalRevenue: marginMetrics.totalRevenue,
    onlineRevenue: marginMetrics.onlineRevenue,
    offlineRevenue: marginMetrics.offlineRevenue,
    totalSales: marginMetrics.totalSales,
    onlineSales: marginMetrics.onlineSales,
    offlineSales: marginMetrics.offlineSales,
    marginPercent: marginMetrics.marginPercent,
    totalCogs: marginMetrics.totalCogs,
    offlineSalesCount,
  };

  // Cache for 5 minutes (frequently updated stats)
  await setCache(cacheKey, summary, 300);

  res.status(200).json(successResponse(summary));
});

const listUsers = asyncHandler(async (_req, res) => {
  const cacheKey = "admin:users:all";

  // Try to get from cache
  const cachedUsers = await getCache(cacheKey);
  if (cachedUsers) {
    return res.status(200).json(successResponse(cachedUsers));
  }

  const users = await User.find({})
    .select("-password -emailVerificationToken -passwordResetToken")
    .sort({ createdAt: -1 });

  // Cache for 15 minutes (users change infrequently in bulk)
  await setCache(cacheKey, users, 900);

  res.status(200).json(successResponse(users));
});

const getLoyaltyOverview = asyncHandler(async (_req, res) => {
  res.status(200).json(successResponse(await loyaltyService.getAdminOverview()));
});

const updateUserRole = asyncHandler(async (req, res) => {
  const role = String(req.body?.role || "").trim();
  if (!["user", "admin"].includes(role)) {
    throw new ApiError(400, "Role must be either user or admin");
  }

  const user = await User.findByIdAndUpdate(req.params.id, { role }, { new: true }).select(
    "-password -emailVerificationToken -passwordResetToken"
  );
  if (!user) throw new ApiError(404, "User not found");
  
  // Invalidate cache
  await deleteCache("admin:users:all");
  await invalidatePattern("admin:dashboard:*");

  await recordAuditAction(req, {
    action: "USER_ROLE_UPDATE",
    targetType: "User",
    targetId: req.params.id,
    details: { role, targetEmail: user.email },
  });
  
  res.status(200).json(successResponse(user, "User role updated"));
});

const deleteUser = asyncHandler(async (req, res) => {
  if (req.params.id === req.user.userId) {
    throw new ApiError(400, "You cannot delete your own account");
  }
  const deleted = await User.findByIdAndDelete(req.params.id);
  if (!deleted) throw new ApiError(404, "User not found");
  
  // Invalidate cache
  await deleteCache("admin:users:all");
  await invalidatePattern("admin:dashboard:*");

  await recordAuditAction(req, {
    action: "USER_DELETE",
    targetType: "User",
    targetId: req.params.id,
    details: { email: deleted.email },
  });
  
  res.status(200).json(successResponse(null, "User deleted"));
});

const listCollections = asyncHandler(async (_req, res) => {
  const cacheKey = "admin:collections:all";

  // Try to get from cache
  const cachedCollections = await getCache(cacheKey);
  if (cachedCollections) {
    return res.status(200).json(successResponse(cachedCollections));
  }

  const collections = await Collection.find({}).sort({ createdAt: -1 });

  // Cache for 30 minutes (collections change infrequently)
  await setCache(cacheKey, collections, 1800);

  res.status(200).json(successResponse(collections));
});

const createCollection = asyncHandler(async (req, res) => {
  const collection = await Collection.create({
    name: req.body?.name,
    slug: req.body?.slug,
    coverImage: req.body?.coverImage,
    clearBackground_Image: req.body?.clearBackground_Image,
    themeColor: req.body?.themeColor,
    tagline: req.body?.tagline,
    sub_tagline: req.body?.sub_tagline,
    description: req.body?.description,
  });
  
  // Invalidate related caches
  await deleteCache("admin:collections:all");
  await invalidatePattern("collections:*");
  await invalidatePattern("products:*");

  await recordAuditAction(req, {
    action: "COLLECTION_CREATE",
    targetType: "Collection",
    targetId: collection._id?.toString(),
    details: { name: collection.name, slug: collection.slug },
  });
  
  res.status(201).json(successResponse(collection, "Collection created"));
});

const updateCollection = asyncHandler(async (req, res) => {
  const collection = await Collection.findByIdAndUpdate(
    req.params.id,
    {
      name: req.body?.name,
      slug: req.body?.slug,
      coverImage: req.body?.coverImage,
      clearBackground_Image: req.body?.clearBackground_Image,
      themeColor: req.body?.themeColor,
      tagline: req.body?.tagline,
      sub_tagline: req.body?.sub_tagline,
      description: req.body?.description,
    },
    { new: true, runValidators: true }
  );
  if (!collection) throw new ApiError(404, "Collection not found");
  
  // Invalidate related caches
  await deleteCache("admin:collections:all");
  await invalidatePattern("collections:*");
  await invalidatePattern("products:*");

  await recordAuditAction(req, {
    action: "COLLECTION_UPDATE",
    targetType: "Collection",
    targetId: collection._id?.toString(),
    details: { name: collection.name },
  });
  
  res.status(200).json(successResponse(collection, "Collection updated"));
});

const deleteCollection = asyncHandler(async (req, res) => {
  const productsUsingCollection = await Product.countDocuments({ SCNTcollection: req.params.id });
  if (productsUsingCollection > 0) {
    throw new ApiError(400, "Collection has products and cannot be deleted");
  }

  const deleted = await Collection.findByIdAndDelete(req.params.id);
  if (!deleted) throw new ApiError(404, "Collection not found");
  
  // Invalidate related caches
  await deleteCache("admin:collections:all");
  await invalidatePattern("collections:*");
  await invalidatePattern("products:*");

  await recordAuditAction(req, {
    action: "COLLECTION_DELETE",
    targetType: "Collection",
    targetId: req.params.id,
    details: { name: deleted.name },
  });
  
  res.status(200).json(successResponse(null, "Collection deleted"));
});


const sendPromotionalBroadcast = asyncHandler(async (req, res) => {
  const subject = String(req.body?.subject || "").trim();
  const preheader = String(req.body?.preheader || "").trim();
  const contentHtml = String(req.body?.contentHtml || "").trim();
  const onlyVerified = Boolean(req.body?.onlyVerified);
  const startedAt = Date.now();

  if (!subject || !contentHtml) {
    throw new ApiError(400, "subject and contentHtml are required");
  }

  const users = await userRepository.findUsersForPromotion({ onlyVerified });
  const baseAudienceCount = users.length;
  const validEmailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const seenEmails = new Set();
  let missingEmailCount = 0;
  let invalidEmailCount = 0;
  let duplicateEmailCount = 0;
  const recipients = [];

  for (const user of users) {
    const normalizedEmail = String(user.email || "")
      .trim()
      .toLowerCase();
    if (!normalizedEmail) {
      missingEmailCount += 1;
      continue;
    }
    if (!validEmailRegex.test(normalizedEmail)) {
      invalidEmailCount += 1;
      continue;
    }
    if (seenEmails.has(normalizedEmail)) {
      duplicateEmailCount += 1;
      continue;
    }
    seenEmails.add(normalizedEmail);
    recipients.push({ email: normalizedEmail, userId: user._id });
  }

  // shortcut: sends inside one request, move to a background job when the list outgrows MARKETING_MAX_RECIPIENTS.
  if (recipients.length > env.marketingMaxRecipients) {
    throw new ApiError(
      400,
      `This would email ${recipients.length} people, above the limit of ${env.marketingMaxRecipients} per send. Nothing was sent.`
    );
  }

  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  const failureSamples = [];
  const skippedReasons = {};

  await Promise.all(
    recipients.map(async ({ email, userId }) => {
      try {
        const result = await sendPromotionalEmail({
          to: email,
          userId,
          subject,
          preheader,
          contentHtml,
        });
        if (result?.sent) {
          sentCount += 1;
          return;
        }
        skippedCount += 1;
        const reason = result?.reason || "unknown";
        skippedReasons[reason] = (skippedReasons[reason] || 0) + 1;
      } catch (error) {
        failedCount += 1;
        if (failureSamples.length < 5) {
          failureSamples.push({
            email,
            reason: error?.message || "Unexpected mailer error",
          });
        }
      }
    })
  );

  const attemptedCount = recipients.length;
  const processedCount = sentCount + failedCount + skippedCount;
  const processingMs = Date.now() - startedAt;

  await recordAuditAction(req, {
    action: "PROMOTIONAL_EMAIL_BROADCAST",
    targetType: "EmailCampaign",
    details: {
      subject,
      targetedRecipients: attemptedCount,
      sentCount,
      failedCount,
      skippedCount,
      onlyVerified,
    },
  });

  res.status(200).json(
    successResponse(
      {
        totalUsers: baseAudienceCount,
        targetedRecipients: attemptedCount,
        attemptedCount,
        processedCount,
        sentCount,
        failedCount,
        skippedCount,
        omittedCount: missingEmailCount + invalidEmailCount + duplicateEmailCount,
        omittedBreakdown: {
          missingEmailCount,
          invalidEmailCount,
          duplicateEmailCount,
        },
        skippedBreakdown: skippedReasons,
        failureSamples,
        onlyVerified,
        processingMs,
      },
      "Promotional campaign processed"
    )
  );
});


module.exports = {
  getAllOrders,
  updateOrderStatus,
  getDashboardSummary,
  listUsers,
  getLoyaltyOverview,
  updateOrderReferrer,
  updateUserRole,
  deleteUser,
  listCollections,
  createCollection,
  updateCollection,
  deleteCollection,
  listPromoCodes,
  createPromoCode,
  updatePromoCode,
  deletePromoCode,
  sendPromotionalBroadcast,
};
