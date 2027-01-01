const asyncHandler = require("../utils/asyncHandler");
const { successResponse } = require("../utils/apiResponse");
const ApiError = require("../utils/ApiError");
const Visit = require("../models/Visit");
const Cart = require("../models/Cart");
const Order = require("../models/Order");
const PromoCode = require("../models/PromoCode");
const User = require("../models/User");
const cartRepository = require("../repositories/cartRepository");
const { escapeRegex } = require("../utils/searchText");
const { getClientIp } = require("../middleware/requestLogger");
const {
  parseUserAgent,
  normalizeReferrerDomain,
} = require("../utils/userAgentParser");
const {
  getProductPriceForSize,
  getPromoIfValid,
  calculateDiscount,
} = require("../utils/promoHelper");

/** Loopback and private network addresses, also when written as IPv6 (::ffff:127.0.0.1). */
const LOCAL_IP = /^(::1$|(::ffff:)?(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.))/i;

/** A page on localhost or a private network address. */
const LOCAL_URL = /^https?:\/\/(localhost|\[::1\]|127\.[\d.]+|10\.[\d.]+|192\.168\.[\d.]+|172\.(1[6-9]|2\d|3[01])\.[\d.]+)(:\d+)?(\/|$)/i;

/** Visits from development: a local address or source, or the Claude app's browser, which also tests the live site. */
const DEV_VISIT = [{ ip: LOCAL_IP }, { referrer: LOCAL_URL }, { userAgent: / Claude\/\d/ }];
/** Also every browser that has signed in as admin, for its signed-out visits. */
const STAFF_VISIT = [...DEV_VISIT, { isAdmin: true }];

/**
 * Leaves out development, and staff unless admin visits were asked for. Goes by visitor because the visit the server adds for an order has no IP or browser,
 * and the Claude app's browser poses as a phone when it tests the mobile layout.
 * shortcut: reads every kept visit, store a dev flag on each visit when that gets slow.
 */
const excludeStaff = async (excludeAdmin = true) => ({
  $nor: [{ visitorId: { $in: await Visit.distinct("visitorId", { $or: excludeAdmin ? STAFF_VISIT : DEV_VISIT }) } }],
});

/**
 * Crawlers that pose as normal Chrome: they open one page each, from many addresses within a minute.
 * Someone who opens a second page, or came from a link or an ad, is never one of these.
 * shortcut: reads every kept visit and misses crawlers that come one at a time, use the visitor's network or country when that matters.
 */
const findBurstCrawlers = async () => {
  const crawlers = await Visit.aggregate([
    // Known bots and staff are hidden already, and must not make a real visitor beside them look like a burst
    { $match: { isBot: { $ne: true }, isAdmin: { $ne: true } } },
    {
      $group: {
        _id: "$visitorId",
        visits: { $sum: 1 },
        createdAt: { $first: "$createdAt" },
        ip: { $first: "$ip" },
        device: { $first: "$device" },
        referrerDomain: { $first: "$referrerDomain" },
        action: { $first: "$action" },
        path: { $first: "$path" },
      },
    },
    {
      $match: {
        visits: 1,
        ip: { $ne: null },
        device: "desktop",
        referrerDomain: "direct",
        action: "pageview",
        path: { $not: /[?&](utm_\w+|\w+clid)=/ },
      },
    },
    {
      $setWindowFields: {
        sortBy: { createdAt: 1 },
        output: { ips: { $addToSet: "$ip", window: { range: [-60, 60], unit: "second" } } },
      },
    },
    { $match: { "ips.1": { $exists: true } } },
    { $project: { _id: 1 } },
  ]);
  return crawlers.map((c) => c._id);
};

/** Quiz progress events. They are not page views, so only the quiz report counts them. */
const QUIZ_ACTION = /^quiz_/;

/**
 * Helper to build common date, admin & local development filters
 */
async function buildFilter(query = {}) {
  const excludeAdmin = query.excludeAdmin !== "false";
  const filter = await excludeStaff(excludeAdmin);
  filter.action = { $not: QUIZ_ACTION };
  const excludeBots = query.excludeBots !== "false";

  if (excludeAdmin) {
    filter.isAdmin = { $ne: true };
  }
  if (excludeBots) {
    filter.isBot = { $ne: true };
    filter.$nor.push({ visitorId: { $in: await findBurstCrawlers() } });
  }

  const range = query.range || "7d";
  const now = new Date();
  let startDate = new Date();

  if (range === "today" || range === "24h") {
    startDate.setHours(0, 0, 0, 0);
  } else if (range === "30d") {
    startDate.setDate(now.getDate() - 30);
  } else if (range === "90d") {
    startDate.setDate(now.getDate() - 90);
  } else {
    // Default 7d
    startDate.setDate(now.getDate() - 7);
  }

  filter.createdAt = { $gte: startDate };
  return { filter, startDate, range, now };
}

/** Meta adds utm_medium=paid to ad links, and Instagram adds utm_content=link_in_bio to the profile link. */
const PAID_PATH = /[?&]utm_medium=paid(&|$)/;
const BIO_PATH = /[?&]utm_content=link_in_bio(&|$)/;

/**
 * Limits the filter to one traffic source. Only the landing page carries the tag, so this follows the visitor,
 * not the page, and looks past the date range: someone who clicked an ad last week still counts as paid today.
 * shortcut: reads every kept visit's path, store the source on each visit when that gets slow.
 */
async function applySource(filter, source) {
  if (!["paid", "bio", "other"].includes(source)) return;
  const paid = await Visit.distinct("visitorId", { path: PAID_PATH });
  if (source === "paid") {
    filter.visitorId = { $in: paid };
    return;
  }
  const bio = await Visit.distinct("visitorId", { path: BIO_PATH });
  filter.visitorId = source === "bio" ? { $in: bio, $nin: paid } : { $nin: [...paid, ...bio] };
}

/**
 * Ingest visit from frontend
 */
const trackVisit = asyncHandler(async (req, res) => {
  const visitorId = String(req.body?.visitorId || "").trim().slice(0, 100);
  const sessionId = String(req.body?.sessionId || "").trim().slice(0, 100);
  const path = String(req.body?.path || "/").trim().slice(0, 500);

  if (!visitorId || !sessionId) {
    throw new ApiError(400, "visitorId and sessionId are required");
  }

  const userAgent = String(req.headers["user-agent"] || "").slice(0, 500);
  const ip = getClientIp(req);
  const { device, browser, os, isBot } = parseUserAgent(userAgent);
  // A local site that uses the live API has a public IP, so keep its origin as the source
  const origin = String(req.headers.origin || "");
  const referrer = LOCAL_URL.test(origin) ? origin : String(req.body?.referrer || "").trim().slice(0, 500);
  const referrerDomain = normalizeReferrerDomain(referrer);

  const isAdmin = req.user?.role === "admin";
  const userId = req.user?.userId || null;
  const title = String(req.body?.title || "").slice(0, 200);
  const screenResolution = req.body?.screenResolution ? String(req.body.screenResolution).slice(0, 20) : null;
  const locale = String(req.body?.locale || "en").slice(0, 10);

  // Automatically determine stage if not explicitly provided
  let stage = String(req.body?.stage || "").trim();
  if (!stage) {
    if (path.startsWith("/order-confirmation") || path.startsWith("/checkout/success")) {
      stage = "order_placed";
    } else if (path.startsWith("/checkout")) {
      stage = "checkout_start";
    } else if (path.startsWith("/cart")) {
      stage = "cart_view";
    } else if (path.startsWith("/product/")) {
      stage = "product_view";
    } else {
      stage = "browse";
    }
  }

  const action = String(req.body?.action || "pageview").trim().slice(0, 50);
  const sentMetadata = req.body?.metadata;
  const metadata =
    sentMetadata && typeof sentMetadata === "object" && JSON.stringify(sentMetadata).length <= 2000 ? sentMetadata : {};

  // Non-blocking write
  await Visit.create({
    visitorId,
    sessionId,
    path,
    title,
    referrer,
    referrerDomain,
    ip,
    userAgent,
    device,
    browser,
    os,
    screenResolution,
    locale,
    userId,
    isAdmin,
    isBot,
    stage,
    action,
    metadata,
  });

  res.status(200).json(successResponse({ tracked: true }));
});

/**
 * Admin: Get overview KPI metrics
 */
const getAnalyticsOverview = asyncHandler(async (req, res) => {
  const { filter, startDate, now } = await buildFilter(req.query);

  const fifteenMinutesAgo = new Date(now.getTime() - 15 * 60 * 1000);
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);

  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(yesterdayStart.getDate() - 1);

  const baseFilter = {
    isAdmin: filter.isAdmin,
    isBot: filter.isBot,
    action: filter.action,
    $nor: filter.$nor,
  };

  // Run aggregations in parallel
  const [
    periodStats,
    todayStats,
    yesterdayStats,
    activeVisitors,
    sessionCount,
  ] = await Promise.all([
    // Current period total pageviews & unique visitors
    Visit.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          totalPageviews: { $sum: 1 },
          uniqueVisitors: { $addToSet: "$visitorId" },
        },
      },
    ]),

    // Today stats
    Visit.aggregate([
      { $match: { ...baseFilter, createdAt: { $gte: todayStart } } },
      {
        $group: {
          _id: null,
          pageviews: { $sum: 1 },
          uniqueVisitors: { $addToSet: "$visitorId" },
        },
      },
    ]),

    // Yesterday stats
    Visit.aggregate([
      {
        $match: {
          ...baseFilter,
          createdAt: { $gte: yesterdayStart, $lt: todayStart },
        },
      },
      {
        $group: {
          _id: null,
          pageviews: { $sum: 1 },
          uniqueVisitors: { $addToSet: "$visitorId" },
        },
      },
    ]),

    // Active now (in last 15 mins)
    Visit.distinct("visitorId", {
      ...baseFilter,
      createdAt: { $gte: fifteenMinutesAgo },
    }),

    // Unique sessions in period
    Visit.distinct("sessionId", filter),
  ]);

  const totalPageviews = periodStats[0]?.totalPageviews || 0;
  const uniqueVisitors = periodStats[0]?.uniqueVisitors?.length || 0;
  const todayPageviews = todayStats[0]?.pageviews || 0;
  const todayUniqueVisitors = todayStats[0]?.uniqueVisitors?.length || 0;
  const yesterdayPageviews = yesterdayStats[0]?.pageviews || 0;
  const yesterdayUniqueVisitors = yesterdayStats[0]?.uniqueVisitors?.length || 0;
  const activeNow = activeVisitors.length || 0;
  const sessions = sessionCount.length || 1;
  const avgPagesPerSession = sessions > 0 ? Number((totalPageviews / sessions).toFixed(2)) : 1;

  // Day-over-day growth rate
  const pageviewsGrowth = yesterdayPageviews > 0
    ? Number((((todayPageviews - yesterdayPageviews) / yesterdayPageviews) * 100).toFixed(1))
    : todayPageviews > 0 ? 100 : 0;

  const visitorsGrowth = yesterdayUniqueVisitors > 0
    ? Number((((todayUniqueVisitors - yesterdayUniqueVisitors) / yesterdayUniqueVisitors) * 100).toFixed(1))
    : todayUniqueVisitors > 0 ? 100 : 0;

  res.status(200).json(
    successResponse({
      totalPageviews,
      uniqueVisitors,
      todayPageviews,
      todayUniqueVisitors,
      yesterdayPageviews,
      yesterdayUniqueVisitors,
      activeNow,
      avgPagesPerSession,
      growth: {
        pageviewsGrowth,
        visitorsGrowth,
      },
      range: req.query.range || "7d",
    })
  );
});

/**
 * Admin: Get time series trend data for chart
 */
const getAnalyticsTrend = asyncHandler(async (req, res) => {
  const { filter, range } = await buildFilter(req.query);

  const isHourly = range === "today" || range === "24h";

  const groupFormat = isHourly
    ? {
        year: { $year: "$createdAt" },
        month: { $month: "$createdAt" },
        day: { $dayOfMonth: "$createdAt" },
        hour: { $hour: "$createdAt" },
      }
    : {
        year: { $year: "$createdAt" },
        month: { $month: "$createdAt" },
        day: { $dayOfMonth: "$createdAt" },
      };

  const trendData = await Visit.aggregate([
    { $match: filter },
    {
      $group: {
        _id: groupFormat,
        pageviews: { $sum: 1 },
        visitorsSet: { $addToSet: "$visitorId" },
      },
    },
    {
      $project: {
        _id: 1,
        pageviews: 1,
        uniqueVisitors: { $size: "$visitorsSet" },
      },
    },
    { $sort: { "_id.year": 1, "_id.month": 1, "_id.day": 1, "_id.hour": 1 } },
  ]);

  // Format into clean timeline array
  const formatted = trendData.map((item) => {
    const { year, month, day, hour } = item._id;
    const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const label = isHourly
      ? `${dateStr} ${String(hour).padStart(2, "0")}:00`
      : dateStr;

    return {
      date: label,
      pageviews: item.pageviews,
      uniqueVisitors: item.uniqueVisitors,
    };
  });

  res.status(200).json(successResponse(formatted));
});

/**
 * Admin: How far visitors get in each scent quiz, and which scents it gives them
 */
const getQuizReport = asyncHandler(async (req, res) => {
  const { filter } = await buildFilter(req.query);

  const rows = await Visit.aggregate([
    { $match: { ...filter, action: QUIZ_ACTION } },
    {
      $group: {
        _id: {
          quiz: "$metadata.quiz",
          action: "$action",
          step: "$metadata.step",
          result: "$metadata.result",
        },
        visitors: { $addToSet: "$visitorId" },
      },
    },
  ]);

  const quizzes = ["matcher", "express", "full"].map((quiz) => {
    const own = rows.filter((row) => row._id.quiz === quiz);
    const visitors = (action, step) =>
      new Set(own.filter((row) => row._id.action === action && (!step || row._id.step === step)).flatMap((row) => row.visitors)).size;
    const lastStep = { matcher: 1, express: 3, full: 8 }[quiz];
    return {
      quiz,
      started: visitors("quiz_start"),
      steps: Array.from({ length: lastStep }, (_, i) => visitors("quiz_step", i + 1)),
      finished: visitors("quiz_result"),
      results: own
        .filter((row) => row._id.action === "quiz_result" && row._id.result)
        .map((row) => ({ scent: String(row._id.result), visitors: row.visitors.length }))
        .sort((a, b) => b.visitors - a.visitors),
    };
  });

  res.status(200).json(successResponse(quizzes));
});

/**
 * Admin: Top visited pages
 */
const getTopPages = asyncHandler(async (req, res) => {
  const { filter } = await buildFilter(req.query);

  const pages = await Visit.aggregate([
    { $match: filter },
    {
      $group: {
        // Without the query, or every ad click counts as its own page
        _id: { $first: { $split: ["$path", "?"] } },
        title: { $last: "$title" },
        pageviews: { $sum: 1 },
        visitorsSet: { $addToSet: "$visitorId" },
        lastVisited: { $max: "$createdAt" },
      },
    },
    {
      $project: {
        path: "$_id",
        title: 1,
        pageviews: 1,
        uniqueVisitors: { $size: "$visitorsSet" },
        lastVisited: 1,
      },
    },
    { $sort: { pageviews: -1 } },
    { $limit: 25 },
  ]);

  res.status(200).json(successResponse(pages));
});

/**
 * Admin: Top Referrers & Traffic Sources
 */
const getTopReferrers = asyncHandler(async (req, res) => {
  const { filter } = await buildFilter(req.query);

  const referrers = await Visit.aggregate([
    { $match: filter },
    {
      $group: {
        _id: "$referrerDomain",
        visits: { $sum: 1 },
        visitorsSet: { $addToSet: "$visitorId" },
      },
    },
    {
      $project: {
        domain: "$_id",
        visits: 1,
        uniqueVisitors: { $size: "$visitorsSet" },
      },
    },
    { $sort: { visits: -1 } },
    { $limit: 15 },
  ]);

  res.status(200).json(successResponse(referrers));
});

/**
 * Admin: Device, Browser, and OS breakdown
 */
const getDeviceBreakdown = asyncHandler(async (req, res) => {
  const { filter } = await buildFilter(req.query);

  const [devices, browsers, osList] = await Promise.all([
    Visit.aggregate([
      { $match: filter },
      { $group: { _id: "$device", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Visit.aggregate([
      { $match: filter },
      { $group: { _id: "$browser", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 8 },
    ]),
    Visit.aggregate([
      { $match: filter },
      { $group: { _id: "$os", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 8 },
    ]),
  ]);

  res.status(200).json(
    successResponse({
      devices: devices.map((d) => ({ name: d._id || "unknown", count: d.count })),
      browsers: browsers.map((b) => ({ name: b._id || "unknown", count: b.count })),
      os: osList.map((o) => ({ name: o._id || "unknown", count: o.count })),
    })
  );
});

/**
 * Admin: Real-time latest visits stream with pagination
 */
const getRealtimeVisits = asyncHandler(async (req, res) => {
  const excludeAdmin = req.query.excludeAdmin !== "false";
  const filter = await excludeStaff(excludeAdmin);
  if (excludeAdmin) filter.isAdmin = { $ne: true };

  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    Visit.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("userId", "full_name email")
      .lean(),
    Visit.countDocuments(filter),
  ]);

  res.status(200).json(
    successResponse({
      items,
      pagination: {
        total,
        page,
        pages: Math.ceil(total / limit) || 1,
        limit,
      },
    })
  );
});

/**
 * Admin: Get e-commerce buying funnel conversion metrics
 */
const getFunnelMetrics = asyncHandler(async (req, res) => {
  const { filter, startDate } = await buildFilter(req.query);
  await applySource(filter, req.query.source);
  const orderFilter = { createdAt: { $gte: startDate }, status: { $ne: "CANCELLED" }, $nor: filter.$nor };
  if (filter.visitorId) orderFilter.visitorId = filter.visitorId;

  const [
    allVisitors,
    productVisitors,
    cartVisitors,
    checkoutVisitors,
    completedOrders,
  ] = await Promise.all([
    // Stage 1: All visitors
    Visit.distinct("visitorId", filter),

    // Stage 2: Viewed a product
    Visit.distinct("visitorId", {
      ...filter,
      $or: [
        { stage: { $in: ["product_view", "cart_view", "checkout_start", "order_placed"] } },
        { path: { $regex: "^/product/" } },
      ],
    }),

    // Stage 3: Cart active or viewed
    Visit.distinct("visitorId", {
      ...filter,
      $or: [
        { stage: { $in: ["cart_view", "checkout_start", "order_placed"] } },
        { action: "add_to_cart" },
        { path: { $regex: "^/cart" } },
      ],
    }),

    // Stage 4: Checkout started
    Visit.distinct("visitorId", {
      ...filter,
      $or: [
        { stage: { $in: ["checkout_start", "order_placed"] } },
        { path: { $regex: "^/checkout" } },
      ],
    }),

    // Stage 5: Buyers, orders and verified revenue
    Order.aggregate([
      { $match: orderFilter },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          totalRevenue: { $sum: "$total" },
          buyers: { $addToSet: "$visitorId" },
        },
      },
    ]),
  ]);

  const step1 = allVisitors.length || 0;
  const step2 = Math.min(step1, productVisitors.length || 0);
  const step3 = Math.min(step2 || step1, cartVisitors.length || 0);
  const step4 = Math.min(step3 || step2 || step1, checkoutVisitors.length || 0);
  const orderCount = completedOrders[0]?.totalOrders || 0;
  // Visitors, like the other steps, so a repeat buyer counts once
  const step5 = completedOrders[0]?.buyers.length || 0;
  const totalRevenue = completedOrders[0]?.totalRevenue || 0;

  const pct = (part, total) => (total > 0 ? Number(((part / total) * 100).toFixed(1)) : 0);

  const stages = [
    {
      id: "browse",
      name: "Store Browsers",
      count: step1,
      percentageOfTotal: 100,
      dropOffCount: Math.max(0, step1 - step2),
      dropOffRate: pct(Math.max(0, step1 - step2), step1),
    },
    {
      id: "product_view",
      name: "Product Viewers",
      count: step2,
      percentageOfTotal: pct(step2, step1),
      dropOffCount: Math.max(0, step2 - step3),
      dropOffRate: pct(Math.max(0, step2 - step3), step2),
    },
    {
      id: "cart_view",
      name: "Cart Engaged",
      count: step3,
      percentageOfTotal: pct(step3, step1),
      dropOffCount: Math.max(0, step3 - step4),
      dropOffRate: pct(Math.max(0, step3 - step4), step3),
    },
    {
      id: "checkout_start",
      name: "Checkout Started",
      count: step4,
      percentageOfTotal: pct(step4, step1),
      dropOffCount: Math.max(0, step4 - step5),
      dropOffRate: pct(Math.max(0, step4 - step5), step4),
    },
    {
      id: "order_placed",
      name: "Buyers",
      count: step5,
      percentageOfTotal: pct(step5, step1),
      dropOffCount: 0,
      dropOffRate: 0,
    },
  ];

  res.status(200).json(
    successResponse({
      stages,
      conversionRate: pct(step5, step1),
      totalVisitors: step1,
      totalOrders: orderCount,
      totalRevenue,
      range: req.query.range || "7d",
    })
  );
});

/**
 * Admin: Visitors, carts, orders and revenue for each paid ad. A visitor belongs to the last ad they clicked.
 */
const getAdPerformance = asyncHandler(async (req, res) => {
  const { filter, startDate } = await buildFilter(req.query);

  const clicks = await Visit.aggregate([
    { $match: { path: PAID_PATH, $nor: filter.$nor } },
    { $sort: { createdAt: 1 } },
    { $group: { _id: "$visitorId", path: { $last: "$path" } } },
  ]);
  const visitorId = { $in: clicks.map((c) => c._id) };

  const [visitors, cartVisitors, orders] = await Promise.all([
    Visit.distinct("visitorId", { ...filter, visitorId }),
    Visit.distinct("visitorId", {
      ...filter,
      visitorId,
      stage: { $in: ["cart_view", "checkout_start", "order_placed"] },
    }),
    Order.aggregate([
      { $match: { visitorId, createdAt: { $gte: startDate }, status: { $ne: "CANCELLED" } } },
      { $group: { _id: "$visitorId", count: { $sum: 1 }, revenue: { $sum: "$total" } } },
    ]),
  ]);

  const active = new Set(visitors);
  const carted = new Set(cartVisitors);
  const ordersByVisitor = new Map(orders.map((o) => [o._id, o]));
  const ads = new Map();
  for (const { _id, path } of clicks) {
    const order = ordersByVisitor.get(_id);
    if (!active.has(_id) && !order) continue;
    const params = new URLSearchParams(path.split("?")[1]);
    const [source, campaign, ad] = ["utm_source", "utm_campaign", "utm_content"].map((key) => params.get(key) || "");
    const key = JSON.stringify([source, campaign, ad]);
    if (!ads.has(key)) ads.set(key, { source, campaign, ad, visitors: 0, carts: 0, orders: 0, revenue: 0 });
    const row = ads.get(key);
    row.visitors += 1;
    if (carted.has(_id)) row.carts += 1;
    row.orders += order?.count || 0;
    row.revenue += order?.revenue || 0;
  }

  res.status(200).json(successResponse([...ads.values()].sort((a, b) => b.visitors - a.visitors)));
});

/** Buying phases from lowest to highest; a session counts as the highest one it reached. */
const JOURNEY_PHASES = [
  { highestStage: "browse", outcomeStatus: "browsing" },
  { highestStage: "product_view", outcomeStatus: "product_interest" },
  { highestStage: "cart_view", outcomeStatus: "abandoned_cart" },
  { highestStage: "checkout_start", outcomeStatus: "abandoned_checkout" },
  { highestStage: "order_placed", outcomeStatus: "converted" },
];

/**
 * Admin: Get customer sessions and buying phase progress
 */
const getCustomerJourneys = asyncHandler(async (req, res) => {
  const { filter } = await buildFilter(req.query);
  await applySource(filter, req.query.source);

  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
  const stageFilter = String(req.query.stage || "all").trim();
  const typeFilter = String(req.query.type || "all").trim();
  const search = String(req.query.search || "").trim();

  const pathStarts = (prefix) => ({ $regexMatch: { input: { $ifNull: ["$path", ""] }, regex: `^${prefix}` } });
  const pipeline = [
    { $match: filter },
    { $sort: { createdAt: 1 } },
    {
      $group: {
        _id: "$sessionId",
        visitorId: { $last: "$visitorId" },
        userId: { $max: "$userId" },
        // First, because the visit the server adds for an order has no device
        ip: { $first: "$ip" },
        device: { $first: "$device" },
        browser: { $first: "$browser" },
        os: { $first: "$os" },
        startedAt: { $min: "$createdAt" },
        lastActiveAt: { $max: "$createdAt" },
        eventCount: { $sum: 1 },
        phase: {
          $max: {
            $switch: {
              branches: [
                { case: { $or: [{ $eq: ["$stage", "order_placed"] }, { $eq: ["$action", "order_placed"] }] }, then: 4 },
                { case: { $or: [{ $eq: ["$stage", "checkout_start"] }, pathStarts("/checkout")] }, then: 3 },
                {
                  case: { $or: [{ $eq: ["$stage", "cart_view"] }, { $eq: ["$action", "add_to_cart"] }, pathStarts("/cart")] },
                  then: 2,
                },
                { case: { $or: [{ $eq: ["$stage", "product_view"] }, pathStarts("/product/")] }, then: 1 },
              ],
              default: 0,
            },
          },
        },
      },
    },
  ];

  if (stageFilter !== "all") {
    const phases = JOURNEY_PHASES.map((_, i) => i).filter((i) => Object.values(JOURNEY_PHASES[i]).includes(stageFilter));
    pipeline.push({ $match: { phase: { $in: phases } } });
  }

  pipeline.push(
    {
      $lookup: {
        from: User.collection.name,
        localField: "userId",
        foreignField: "_id",
        pipeline: [{ $project: { full_name: 1, email: 1, address: 1 } }],
        as: "user",
      },
    },
    { $set: { user: { $first: "$user" } } }
  );
  if (typeFilter === "registered") pipeline.push({ $match: { user: { $exists: true } } });
  if (typeFilter === "guest") pipeline.push({ $match: { user: { $exists: false } } });
  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    pipeline.push({
      $match: {
        $or: ["user.full_name", "user.email", "user.address.phone", "visitorId", "_id"].map((field) => ({ [field]: rx })),
      },
    });
  }
  pipeline.push({
    $facet: {
      sessions: [{ $sort: { lastActiveAt: -1, _id: 1 } }, { $skip: (page - 1) * limit }, { $limit: limit }],
      count: [{ $count: "total" }],
    },
  });

  const [{ sessions, count }] = await Visit.aggregate(pipeline);
  const total = count[0]?.total || 0;

  const carts = await Cart.find({
    $or: [
      { user: { $in: sessions.map((s) => s.user?._id).filter(Boolean) } },
      { visitorId: { $in: sessions.map((s) => s.visitorId).filter(Boolean) }, user: null },
    ],
    "items.0": { $exists: true },
  }).lean();
  const userCartMap = new Map(carts.filter((c) => c.user).map((c) => [c.user.toString(), c]));
  const visitorCartMap = new Map(carts.filter((c) => c.visitorId).map((c) => [c.visitorId, c]));

  const items = sessions.map((session) => {
    const { user } = session;
    const cart = user ? userCartMap.get(user._id.toString()) : visitorCartMap.get(session.visitorId);
    const itemCount = cart?.items?.reduce((sum, i) => sum + (i.quantity || 1), 0) || 0;

    return {
      sessionId: session._id,
      visitorId: session.visitorId,
      isGuest: !user,
      user: user
        ? {
            _id: user._id,
            fullName: user.full_name || "Customer",
            email: user.email || "",
            phone: user.address?.phone || "",
            city: user.address?.city || user.address?.addressLine2 || "",
          }
        : null,
      device: session.device || "desktop",
      browser: session.browser || "Unknown",
      os: session.os || "Unknown",
      ip: session.ip || "",
      ...JOURNEY_PHASES[session.phase],
      cart: { hasItems: itemCount > 0, itemCount, promoCode: cart?.promoCode || "" },
      startedAt: session.startedAt,
      lastActiveAt: session.lastActiveAt,
      durationSeconds: Math.floor((session.lastActiveAt - session.startedAt) / 1000),
      eventCount: session.eventCount,
    };
  });

  res.status(200).json(
    successResponse({
      items,
      pagination: { total, page, pages: Math.ceil(total / limit) || 1, limit },
    })
  );
});

/**
 * Admin: Get detailed chronological event breadcrumbs for a session
 */
const getSessionJourneyTimeline = asyncHandler(async (req, res) => {
  const sessionId = String(req.params.sessionId || "").trim();
  if (!sessionId) throw new ApiError(400, "Session ID is required");

  const visits = await Visit.find({ sessionId })
    .sort({ createdAt: 1 })
    .populate("userId", "full_name email")
    .lean();

  if (!visits.length) {
    throw new ApiError(404, "No journey recorded for this session");
  }

  const timeline = visits.map((v) => {
    let actionLabel = "Viewed Page";
    if (v.action === "add_to_cart") actionLabel = "Added to Cart";
    else if (v.action === "remove_from_cart") actionLabel = "Removed from Cart";
    else if (v.action === "apply_coupon") actionLabel = "Applied Promo Code";
    else if (v.action === "quiz_start") actionLabel = "Started Scent Quiz";
    else if (v.action === "quiz_step") actionLabel = "Answered Quiz Question";
    else if (v.action === "quiz_result") actionLabel = "Got Quiz Result";
    else if (v.action === "order_placed" || v.stage === "order_placed") actionLabel = "Order Placed";
    else if (v.stage === "checkout_start") actionLabel = "Viewed Checkout";
    else if (v.stage === "product_view") actionLabel = "Viewed Product";
    else if (v.stage === "cart_view") actionLabel = "Viewed Cart";

    return {
      _id: v._id,
      timestamp: v.createdAt,
      stage: v.stage,
      action: v.action,
      actionLabel,
      path: v.path,
      title: v.title || v.path,
      metadata: v.metadata || {},
    };
  });

  const first = visits[0];
  const last = visits[visits.length - 1];

  res.status(200).json(
    successResponse({
      sessionId,
      visitorId: first.visitorId,
      // A customer can sign in partway through
      user: visits.find((v) => v.userId)?.userId || null,
      device: first.device,
      browser: first.browser,
      os: first.os,
      ip: first.ip,
      startedAt: first.createdAt,
      lastActiveAt: last.createdAt,
      totalEvents: visits.length,
      timeline,
    })
  );
});

/**
 * Admin: Get all currently active and abandoned carts holding products
 */
const getActiveCarts = asyncHandler(async (req, res) => {
  const status = req.query.status || "all";
  const type = req.query.type || "all";
  const search = req.query.search || "";
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));

  // A customer's cart has no visitor id, so it goes by the session that last changed it.
  // Browsers that block storage all share "anonymous_session".
  const staffSessions = await Visit.distinct("sessionId", { $or: STAFF_VISIT, sessionId: { $ne: "anonymous_session" } });
  const { $nor } = await excludeStaff();

  const result = await cartRepository.findAllCartsWithItems({
    exclude: [...$nor, { sessionId: { $in: staffSessions } }],
    status,
    type,
    search,
    page,
    limit,
  });

  const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;

  // Enrich cart items with calculations and guest metadata
  const formattedCarts = await Promise.all(
    result.carts.map(async (cart) => {
      const isGuest = !cart.user;

      let subtotal = 0;
      const lines = (cart.items || []).map((item) => {
        const product = item.product || {};
        const size = item.size || "100ml";
        const price = getProductPriceForSize(product, size);
        const quantity = Number(item.quantity || 1);
        const lineTotal = price * quantity;
        subtotal += lineTotal;

        return {
          productId: product._id,
          name: product.name || "Unknown Fragrance",
          slug: product.slug,
          size,
          unitPrice: price,
          quantity,
          lineTotal,
          image: Array.isArray(product.images) && product.images[0] ? product.images[0] : "",
          stock: product.stock ?? 0,
        };
      });

      // Calculate discount if promoCode exists
      let discount = 0;
      if (cart.promoCode && subtotal > 0) {
        try {
          const promo = await getPromoIfValid(cart.promoCode, subtotal, cart.items || []);
          if (promo) {
            const productMap = new Map();
            for (const item of cart.items || []) {
              if (item.product && item.product._id) {
                productMap.set(item.product._id.toString(), item.product);
              }
            }
            discount = calculateDiscount(promo, subtotal, cart.items || [], productMap);
          }
        } catch {
          // ignore promo calculation failure
        }
      }
      const total = Math.max(0, subtotal - discount);

      // Contact information from user account or captured checkout form
      const contactInfo = {
        fullName: cart.user?.full_name || cart.contact?.fullName || "",
        phone: cart.user?.phone || cart.user?.address?.phone || cart.contact?.phone || "",
        email: cart.user?.email || cart.contact?.email || "",
        governorate: cart.user?.address?.addressLine2 || cart.contact?.governorate || "",
        city: cart.user?.address?.city || cart.contact?.city || "",
        address: cart.user?.address?.addressLine1 || cart.contact?.address || "",
      };

      // Check visit history for checkout navigation and funnel activity
      const visitQuery = cart.user
        ? { $or: [{ userId: cart.user._id }, { visitorId: cart.visitorId }] }
        : { visitorId: cart.visitorId };

      let hasVisitedCheckout = false;
      let recentVisits = [];
      if (cart.visitorId || cart.user) {
        recentVisits = await Visit.find(visitQuery)
          .sort({ createdAt: -1 })
          .limit(15)
          .select("path stage action createdAt device browser os ip referrerDomain")
          .lean();

        hasVisitedCheckout = recentVisits.some(
          (v) =>
            v.stage === "checkout_start" ||
            v.action === "checkout_start" ||
            (v.path && v.path.toLowerCase().includes("/checkout"))
        );
      }

      const visitorMeta = isGuest ? recentVisits[0] : null;

      // If any checkout field was captured, customer definitely reached checkout
      const hasCheckoutFields = Boolean(
        contactInfo.fullName ||
        contactInfo.phone ||
        contactInfo.email ||
        contactInfo.governorate ||
        contactInfo.city ||
        contactInfo.address
      );
      if (hasCheckoutFields) {
        hasVisitedCheckout = true;
      }

      const lastActiveTime = new Date(cart.lastActiveAt || cart.updatedAt).getTime();
      const isAbandoned = lastActiveTime < twoHoursAgo;

      // Stage identification
      let stageKey = "cart";
      let stageLabel = "Cart Active (Viewing Items)";
      let stageProgress = 20;

      if (hasVisitedCheckout) {
        if (contactInfo.phone && (contactInfo.governorate || contactInfo.city) && contactInfo.address) {
          stageKey = "checkout_ready";
          stageLabel = "Checkout: Shipping & Contact Complete (Ready to Place)";
          stageProgress = 85;
        } else if (contactInfo.phone || contactInfo.fullName || contactInfo.email) {
          stageKey = "checkout_partial";
          stageLabel = "Checkout: Contact Partially Entered";
          stageProgress = 60;
        } else {
          stageKey = "checkout_view";
          stageLabel = "Checkout: Form Opened (No Details Entered)";
          stageProgress = 40;
        }
      } else if (cart.promoCode) {
        stageKey = "cart_coupon";
        stageLabel = "Cart: Items & Coupon Applied";
        stageProgress = 30;
      }

      // Completed vs pending steps
      const steps = [
        {
          id: "cart_items",
          label: "Cart Items Selected",
          status: lines.length > 0 ? "completed" : "missing",
          detail: lines.map((l) => `${l.quantity}x ${l.name} (${l.size})`).join(", "),
        },
        {
          id: "coupon",
          label: "Discount Coupon",
          status: cart.promoCode ? "completed" : "skipped",
          detail: cart.promoCode ? `Applied: ${cart.promoCode}` : "None entered (optional)",
        },
        {
          id: "checkout_entry",
          label: "Navigated to Checkout",
          status: hasVisitedCheckout ? "completed" : "missing",
          detail: hasVisitedCheckout ? "Visited /checkout page" : "Never navigated to checkout",
        },
        {
          id: "contact_identity",
          label: "Customer Contact",
          status: contactInfo.phone ? "completed" : (contactInfo.fullName || contactInfo.email) ? "partial" : "missing",
          detail: [
            contactInfo.fullName ? `Name: ${contactInfo.fullName}` : null,
            contactInfo.phone ? `Phone: ${contactInfo.phone}` : "Phone: Missing",
            contactInfo.email ? `Email: ${contactInfo.email}` : "Email: Missing",
          ].filter(Boolean).join(" · "),
        },
        {
          id: "shipping_destination",
          label: "Shipping Destination",
          status: (contactInfo.governorate && contactInfo.city) ? "completed" : (contactInfo.governorate || contactInfo.city) ? "partial" : "missing",
          detail: contactInfo.governorate ? `${contactInfo.governorate} — ${contactInfo.city || "City missing"}` : "Governorate & City missing",
        },
        {
          id: "street_address",
          label: "Street Address",
          status: contactInfo.address ? "completed" : "missing",
          detail: contactInfo.address || "Street address not provided",
        },
        {
          id: "order_confirmation",
          label: "Order Confirmation",
          status: "missing",
          detail: isAbandoned ? "Abandoned before placing order" : "In progress / actively browsing",
        },
      ];

      // Missing requirements list
      const missingFields = [];
      if (!hasVisitedCheckout) {
        missingFields.push({
          field: "Checkout Navigation",
          severity: "high",
          message: "Customer remained on the cart page and never clicked 'Proceed to Checkout'.",
        });
      }
      if (!contactInfo.phone) {
        missingFields.push({
          field: "Phone Number",
          severity: "critical",
          message: "Required for courier dispatch and Cash-on-Delivery confirmation.",
        });
      }
      if (!contactInfo.fullName) {
        missingFields.push({
          field: "Full Name",
          severity: "medium",
          message: "Customer full name is missing.",
        });
      }
      if (!contactInfo.governorate || !contactInfo.city) {
        missingFields.push({
          field: "Governorate & City",
          severity: "high",
          message: "Shipping destination (Governorate & City) not selected.",
        });
      }
      if (!contactInfo.address) {
        missingFields.push({
          field: "Street Address",
          severity: "medium",
          message: "Doorstep delivery street address not entered.",
        });
      }
      if (!contactInfo.email && isGuest) {
        missingFields.push({
          field: "Email Address",
          severity: "medium",
          message: "No email address captured; recovery email cannot be sent automatically.",
        });
      }
      missingFields.push({
        field: "Final Order Submission",
        severity: "critical",
        message: "Customer did not click 'Confirm Order' on checkout.",
      });

      return {
        _id: cart._id,
        isGuest,
        user: cart.user
          ? {
              _id: cart.user._id,
              fullName: cart.user.full_name || "Customer",
              email: cart.user.email || "",
              phone: cart.user.phone || cart.user.address?.phone || "",
              city: cart.user.address?.city || "",
              isRegistered: true,
            }
          : cart.contact && (cart.contact.fullName || cart.contact.phone || cart.contact.email)
          ? {
              _id: null,
              fullName: cart.contact.fullName || "Guest Customer",
              email: cart.contact.email || "",
              phone: cart.contact.phone || "",
              city: cart.contact.city || cart.contact.governorate || "",
              isRegistered: false,
              isCapturedLead: true,
            }
          : null,
        contact: {
          fullName: contactInfo.fullName,
          phone: contactInfo.phone,
          email: contactInfo.email,
          governorate: contactInfo.governorate,
          city: contactInfo.city,
          address: contactInfo.address,
        },
        recoverySentAt: cart.recoverySentAt || null,
        recoveryCount: cart.recoveryCount || 0,
        visitorId: cart.visitorId,
        visitorMeta: visitorMeta
          ? {
              device: visitorMeta.device,
              browser: visitorMeta.browser,
              os: visitorMeta.os,
              ip: visitorMeta.ip,
              referrerDomain: visitorMeta.referrerDomain,
            }
          : null,
        items: lines,
        itemCount: lines.reduce((sum, l) => sum + l.quantity, 0),
        subtotal,
        discount,
        total,
        promoCode: cart.promoCode || "",
        lastActiveAt: cart.lastActiveAt || cart.updatedAt,
        isAbandoned,
        orderProgress: {
          stageKey,
          stageLabel,
          stageProgress,
          hasVisitedCheckout,
          contactInfo,
          steps,
          missingFields,
          recentVisits: recentVisits.map((v) => ({
            path: v.path || "",
            stage: v.stage || "browse",
            action: v.action || "pageview",
            time: v.createdAt,
          })),
        },
      };
    })
  );

  res.status(200).json(
    successResponse({
      carts: formattedCarts,
      pagination: {
        total: result.total,
        page: result.page,
        pages: result.pages,
        limit: result.limit,
      },
    })
  );
});

/**
 * Admin: Get comprehensive coupon performance and list of users who used them
 */
const getCouponAnalytics = asyncHandler(async (_req, res) => {
  const [promos, orders, activeCarts] = await Promise.all([
    PromoCode.find({})
      .populate("applicableProducts.product", "name price")
      .sort({ createdAt: -1 })
      .lean(),
    Order.find({ promoCode: { $ne: "" }, status: { $ne: "CANCELLED" } })
      .populate("user", "full_name email phone")
      .sort({ createdAt: -1 })
      .lean(),
    Cart.find({ promoCode: { $ne: "" }, "items.0": { $exists: true } })
      .populate("user", "full_name email phone")
      .lean(),
  ]);

  // Group orders by promo code
  const ordersByCode = new Map();
  for (const o of orders) {
    const code = String(o.promoCode || "").trim().toUpperCase();
    if (!code) continue;
    if (!ordersByCode.has(code)) ordersByCode.set(code, []);
    ordersByCode.get(code).push(o);
  }

  // Group active carts by promo code
  const cartsByCode = new Map();
  for (const c of activeCarts) {
    const code = String(c.promoCode || "").trim().toUpperCase();
    if (!code) continue;
    if (!cartsByCode.has(code)) cartsByCode.set(code, []);
    cartsByCode.get(code).push(c);
  }

  // Build coupon analytics list
  const knownCodes = new Set(promos.map((p) => String(p.code).trim().toUpperCase()));

  const couponStats = promos.map((promo) => {
    const code = String(promo.code).trim().toUpperCase();
    const promoOrders = ordersByCode.get(code) || [];
    const promoCarts = cartsByCode.get(code) || [];

    const totalRedemptions = promoOrders.length;
    const totalRevenueDriven = promoOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
    const totalDiscountGiven = promoOrders.reduce((sum, o) => sum + Number(o.discount || 0), 0);

    const redemptions = promoOrders.map((o) => ({
      orderId: o._id,
      orderRef: `#${String(o._id).slice(-8).toUpperCase()}`,
      orderDate: o.createdAt,
      orderTotal: o.total,
      discountAmount: o.discount,
      orderStatus: o.status,
      customer: {
        _id: o.user?._id,
        fullName: o.user?.full_name || o.address?.fullName || "Customer",
        email: o.user?.email || "",
        phone: o.user?.phone || o.address?.phone || "",
      },
    }));

    const activeCartHolders = promoCarts.map((c) => ({
      cartId: c._id,
      isGuest: !c.user,
      customerName: c.user?.full_name || "Guest Visitor",
      customerEmail: c.user?.email || "",
      visitorId: c.visitorId,
      itemCount: c.items?.reduce((sum, i) => sum + (i.quantity || 1), 0) || 0,
      lastActiveAt: c.lastActiveAt || c.updatedAt,
    }));

    return {
      _id: promo._id,
      code,
      discountType: promo.discountType,
      discountValue: promo.discountValue,
      minSubtotal: promo.minSubtotal || 0,
      maxDiscount: promo.maxDiscount,
      isActive: promo.isActive,
      startsAt: promo.startsAt,
      expiresAt: promo.expiresAt,
      discountScope: promo.discountScope || "CERTAIN_PRODUCTS",
      applicableSizes: promo.applicableSizes || [],
      applicableProducts: promo.applicableProducts || [],
      totalRedemptions,
      totalRevenueDriven,
      totalDiscountGiven,
      activeCartsCount: promoCarts.length,
      redemptions,
      activeCartHolders,
    };
  });

  // Also include any ad-hoc codes from orders not in PromoCode collection
  for (const [code, promoOrders] of ordersByCode.entries()) {
    if (!knownCodes.has(code)) {
      const promoCarts = cartsByCode.get(code) || [];
      const totalRedemptions = promoOrders.length;
      const totalRevenueDriven = promoOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
      const totalDiscountGiven = promoOrders.reduce((sum, o) => sum + Number(o.discount || 0), 0);

      couponStats.push({
        _id: `custom_${code}`,
        code,
        discountType: "CUSTOM",
        discountValue: 0,
        minSubtotal: 0,
        maxDiscount: null,
        isActive: false,
        startsAt: null,
        expiresAt: null,
        totalRedemptions,
        totalRevenueDriven,
        totalDiscountGiven,
        activeCartsCount: promoCarts.length,
        redemptions: promoOrders.map((o) => ({
          orderId: o._id,
          orderRef: `#${String(o._id).slice(-8).toUpperCase()}`,
          orderDate: o.createdAt,
          orderTotal: o.total,
          discountAmount: o.discount,
          orderStatus: o.status,
          customer: {
            _id: o.user?._id,
            fullName: o.user?.full_name || o.address?.fullName || "Customer",
            email: o.user?.email || "",
            phone: o.user?.phone || o.address?.phone || "",
          },
        })),
        activeCartHolders: promoCarts.map((c) => ({
          cartId: c._id,
          isGuest: !c.user,
          customerName: c.user?.full_name || "Guest Visitor",
          customerEmail: c.user?.email || "",
          visitorId: c.visitorId,
          itemCount: c.items?.reduce((sum, i) => sum + (i.quantity || 1), 0) || 0,
          lastActiveAt: c.lastActiveAt || c.updatedAt,
        })),
      });
    }
  }

  const grandTotals = {
    totalCoupons: couponStats.length,
    totalRedemptions: couponStats.reduce((sum, c) => sum + c.totalRedemptions, 0),
    totalRevenueDriven: couponStats.reduce((sum, c) => sum + c.totalRevenueDriven, 0),
    totalDiscountGiven: couponStats.reduce((sum, c) => sum + c.totalDiscountGiven, 0),
    totalActiveCartHolders: couponStats.reduce((sum, c) => sum + c.activeCartsCount, 0),
  };

  res.status(200).json(
    successResponse({
      summary: grandTotals,
      coupons: couponStats,
    })
  );
});

module.exports = {
  trackVisit,
  getAnalyticsOverview,
  getAnalyticsTrend,
  getQuizReport,
  getTopPages,
  getTopReferrers,
  getDeviceBreakdown,
  getRealtimeVisits,
  getFunnelMetrics,
  getAdPerformance,
  getCustomerJourneys,
  getSessionJourneyTimeline,
  getActiveCarts,
  getCouponAnalytics,
};
