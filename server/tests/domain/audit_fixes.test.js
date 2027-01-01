const testClient = require("../helpers/testClient");
const { getAdminAuth, getUserAuth } = require("../helpers/authHelper");
const { seedTestProduct, cleanTestCollections } = require("../helpers/seedHelper");
const env = require("../../src/config/env");
const CostConfig = require("../../src/models/CostConfig");
const Order = require("../../src/models/Order");
const Product = require("../../src/models/Product");
const PromoCode = require("../../src/models/PromoCode");
const PromotionCampaign = require("../../src/models/PromotionCampaign");
const Review = require("../../src/models/Review");
const User = require("../../src/models/User");
const Visit = require("../../src/models/Visit");

const id = (doc) => doc._id.toString();
const guest = () => ({ "x-visitor-id": `audit-${Date.now()}-${Math.random()}` });
const address = { fullName: "Audit Buyer", phone: "01012345678", city: "Cairo", addressLine1: "1 Road 9" };

describe("Audit fixes", () => {
  let admin;
  const fill = (headers, product, quantity = 1) =>
    testClient.post("/api/cart/replace", { lines: [{ productId: id(product), quantity, size: "100ml" }] }, headers);

  beforeAll(async () => {
    await cleanTestCollections();
    await Visit.deleteMany({});
    admin = (await getAdminAuth()).headers;
  });
  afterAll(async () => {
    await cleanTestCollections();
    await Visit.deleteMany({});
  });

  it("stops a promo code when its campaign is renamed or deleted, and keeps a 0 discount", async () => {
    const created = await testClient.post(
      "/api/admin/promotions",
      { name: "Audit", title: { en: "Audit" }, promoCode: "AUDITOLD", discountValue: 0 },
      admin
    );
    expect(created.status).toBe(201);
    const isActive = async (code) => (await PromoCode.findOne({ code })).isActive;
    expect((await PromoCode.findOne({ code: "AUDITOLD" })).discountValue).toBe(0);

    await PromotionCampaign.create({ name: "Shares it", title: { en: "x" }, promoCode: "AUDITSHARED" });
    await testClient.put(`/api/admin/promotions/${created.body.data._id}`, { promoCode: "AUDITSHARED" }, admin);
    expect(await isActive("AUDITOLD")).toBe(false);
    expect(await isActive("AUDITSHARED")).toBe(true);
    // The other campaign still uses this code.
    await testClient.del(`/api/admin/promotions/${created.body.data._id}`, admin);
    expect(await isActive("AUDITSHARED")).toBe(true);
    await testClient.del(`/api/admin/promotions/${id(await PromotionCampaign.findOne({ name: "Shares it" }))}`, admin);
    expect(await isActive("AUDITSHARED")).toBe(false);
  });

  it("refuses an order to an admin who has since been demoted", async () => {
    const product = await seedTestProduct({ stock: 5 });
    const buyer = guest();
    await fill(buyer, product);
    const url = `/api/orders/${(await testClient.post("/api/orders", { address }, buyer)).body.data._id}`;
    const former = await getAdminAuth({ email: `former.${Date.now()}@scnt.eg` });
    expect((await testClient.get(url, former.headers)).status).toBe(200);
    await User.updateOne({ _id: former.user._id }, { role: "user" });
    expect((await testClient.get(url, former.headers)).status).toBe(403);
  });

  it("does not store reviews that are too long or for a missing product", async () => {
    const product = await seedTestProduct();
    const send = (productId, review) =>
      testClient.put(`/api/products/${productId}/review`, { rating: 5, review, guestName: "A" });
    expect((await send("650000000000000000000099", "Nice")).status).toBe(404);
    expect((await send(id(product), "x".repeat(2001))).status).toBe(400);
    expect(await Review.countDocuments()).toBe(0);
  });

  it("shows new products, new stock and new prices at once", async () => {
    const first = await seedTestProduct({ stock: 5 });
    const list = async () => (await testClient.get("/api/products?limit=100")).body.data.items;
    const before = (await list()).length;
    const buyer = guest();
    expect((await fill(buyer, first)).body.data.summary.subtotal).toBe(750);

    const added = await testClient.post(
      "/api/products",
      { name: "Audit New", slug: "audit-new", inspired_from: "Audit New", collection: first.SCNTcollection.toString(), price: 700 },
      admin
    );
    expect(added.status).toBe(201);
    expect(await list()).toHaveLength(before + 1);

    await testClient.post("/api/orders", { address }, buyer);
    expect((await list()).find((p) => p._id === id(first)).stock).toBe(4);

    await fill(buyer, first);
    await testClient.put(`/api/products/${id(first)}`, { sizes: [{ size: "100ml", price: 900 }] }, admin);
    expect((await testClient.get("/api/cart", buyer)).body.data.summary.subtotal).toBe(900);
  });

  it("drops a deleted product from the cart, and refuses part bottles", async () => {
    const [kept, gone] = [await seedTestProduct(), await seedTestProduct()];
    const buyer = guest();
    const both = { lines: [kept, gone].map((p) => ({ productId: id(p), quantity: 1, size: "100ml" })) };
    await testClient.post("/api/cart/replace", both, buyer);
    await Product.deleteOne({ _id: gone._id });

    const cart = (await testClient.get("/api/cart", buyer)).body.data;
    expect(cart.lines.map((l) => l.productId)).toEqual([id(kept)]);
    expect((await testClient.post("/api/cart/replace", both, buyer)).body.data.lines).toHaveLength(1);
    expect((await fill(buyer, kept, 1.5)).status).toBe(400);
    expect((await testClient.post("/api/orders", { address }, buyer)).status).toBe(201);
  });

  it("leaves cancelled orders out of revenue and coupon reports", async () => {
    await Order.deleteMany({});
    const product = await seedTestProduct();
    const order = (status, total, visitorId = "audit-buyer") =>
      Order.create({
        isGuest: true,
        visitorId,
        items: [{ product: product._id, size: "100ml", quantity: 1, price: total }],
        subtotal: total,
        total,
        promoCode: "AUDITREPORT",
        status,
        address,
      });
    await order("PENDING", 300);
    await order("PENDING", 400);
    await order("CANCELLED", 1500, "audit-canceller");
    const funnel = (await testClient.get("/api/admin/analytics/funnel", admin)).body.data;
    expect(funnel).toMatchObject({ totalRevenue: 700, totalOrders: 2 });
    expect(funnel.stages[4].count).toBe(1);
    const coupons = (await testClient.get("/api/admin/analytics/coupons", admin)).body.data.coupons;
    expect(coupons.find((c) => c.code === "AUDITREPORT").totalRevenueDriven).toBe(700);
  });

  it("creates the cost settings once when several requests need them first", async () => {
    await CostConfig.deleteMany({});
    const all = await Promise.all(Array.from({ length: 8 }, () => testClient.get("/api/admin/orders", admin)));
    expect(all.map((r) => r.status)).toEqual(Array(8).fill(200));
    expect(await CostConfig.countDocuments()).toBe(1);
    expect((await CostConfig.findOne()).cards.thankYouCard.unitCost).toBe(0.7);
  });

  it("keeps the new card price, and records who logged the expense", async () => {
    const res = await testClient.post(
      "/api/admin/expenses",
      { title: "Cards", category: "THANK_YOU_CARDS", amount: 200, quantity: 100, syncWithCostConfig: true },
      admin
    );
    expect(res.body.data.recordedBy).toBeTruthy();
    expect((await CostConfig.findOne()).cards.thankYouCard.unitCost).toBe(2);
    // A category that uses its own $or must still apply while searching.
    const found = await testClient.get("/api/admin/expenses?category=BOTTLES_50ML&search=Cards", admin);
    expect(found.body.data.items).toHaveLength(0);
  });

  it("asks members to verify a new email, and refuses short passwords", async () => {
    const member = await getUserAuth({ email: `audit.old.${Date.now()}@scnt.eg` });
    await User.updateOne({ _id: member.user._id }, { isEmailVerified: true });
    const same = await testClient.patch("/api/auth/me", { email: member.user.email }, member.headers);
    expect(same.body.data.isEmailVerified).toBe(true);
    const changed = await testClient.patch("/api/auth/me", { email: `audit.new.${Date.now()}@scnt.eg` }, member.headers);
    expect(changed.body.data.isEmailVerified).toBe(false);
    expect((await User.findById(member.user._id)).emailVerificationToken).toBeTruthy();

    const short = { full_name: "Short", email: `short.${Date.now()}@scnt.eg`, password: "1234567" };
    expect((await testClient.post("/api/auth/register", short)).status).toBe(400);
  });

  it("answers bad input with 400, and hides unexpected errors", async () => {
    expect((await testClient.get("/api/admin/offline-sales?search=(", admin)).status).toBe(200);
    expect((await testClient.get("/api/admin/expenses?search=(", admin)).status).toBe(200);
    expect((await testClient.get("/api/admin/logs?search=(", admin)).status).toBe(200);
    expect((await testClient.get("/api/orders/not-an-id", admin)).status).toBe(400);

    const spy = jest.spyOn(Product, "countDocuments").mockRejectedValueOnce(new Error("secret host down"));
    const res = await testClient.get("/api/products?q=x");
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(res.body.message).not.toMatch(/secret/);
  });

  it("refuses requests that skip Cloudflare once the secret is set", async () => {
    env.originSecret = "test-origin";
    try {
      expect((await testClient.get("/api/products")).status).toBe(403);
      expect((await testClient.get("/api/products", { "x-origin-secret": "test-origin" })).status).toBe(200);
      expect((await testClient.get("/api/health")).status).toBe(200);
    } finally {
      env.originSecret = undefined;
    }
  });

  it("pages and filters journeys, and searches active carts", async () => {
    const member = await getUserAuth({ email: `journey.${Date.now()}@scnt.eg`, full_name: "Journey (Member)" });
    const visit = (sessionId, extra) =>
      Visit.create({ visitorId: `v-${sessionId}`, sessionId, path: "/", isAdmin: false, isBot: false, ...extra });
    await visit("s-browse", {});
    await visit("s-buy", { path: "/find-your-scnt", action: "quiz_start", createdAt: new Date(Date.now() - 1000) });
    await visit("s-buy", { path: "/checkout", stage: "checkout_start", device: "mobile", browser: "Safari" });
    await visit("s-buy", { stage: "order_placed", action: "order_placed", userId: member.user._id });
    await visit("s-cart", { action: "add_to_cart" });

    const journeys = async (query) =>
      (await testClient.get(`/api/admin/analytics/journeys?${query}`, admin)).body.data;
    const page = await journeys("limit=1");
    expect(page.items).toHaveLength(1);
    expect(page.pagination.total).toBeGreaterThanOrEqual(3);
    expect((await journeys("stage=converted&type=registered")).items.map((s) => s.sessionId)).toEqual(["s-buy"]);
    expect((await journeys("stage=abandoned_cart")).items.map((s) => s.sessionId)).toEqual(["s-cart"]);
    const [found] = (await journeys("search=journey%20(")).items;
    expect(found).toMatchObject({ sessionId: "s-buy", eventCount: 2, isGuest: false, device: "mobile", browser: "Safari", highestStage: "order_placed" });
    expect((await journeys("type=guest")).items.every((s) => s.isGuest)).toBe(true);
    const { timeline, user } = (await testClient.get("/api/admin/analytics/journeys/s-buy", admin)).body.data;
    expect(timeline.map((step) => step.actionLabel)).toEqual(["Started Scent Quiz", "Viewed Checkout", "Order Placed"]);
    expect(user.full_name).toBe("Journey (Member)");

    const product = await seedTestProduct();
    await fill(member.headers, product);
    await fill(guest(), product);
    const carts = (await testClient.get("/api/admin/analytics/carts?search=journey%20(", admin)).body.data;
    expect(carts.pagination.total).toBe(1);
    expect(carts.carts[0].user.fullName).toBe("Journey (Member)");
    expect((await testClient.get("/api/admin/analytics/carts?type=guest&search=audit-", admin)).body.data.carts[0].isGuest).toBe(true);
  });
});
