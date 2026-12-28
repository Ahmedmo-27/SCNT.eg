const testClient = require("../helpers/testClient");
const { getAdminAuth } = require("../helpers/authHelper");
const Cart = require("../../src/models/Cart");
const Order = require("../../src/models/Order");
const Visit = require("../../src/models/Visit");

const LAST_WEEK = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
const adLink = (ad) => `/?fbclid=x${ad}&utm_medium=paid&utm_source=ig&utm_campaign=c1&utm_content=${ad}`;

describe("Traffic source reports", () => {
  let admin;
  const report = async (name, query) =>
    (await testClient.get(`/api/admin/analytics/${name}?${query}`, admin)).body.data;
  const visit = (visitorId, path, extra = {}) =>
    Visit.collection.insertOne({
      visitorId, sessionId: `s-${visitorId}`, path, stage: "browse", action: "pageview",
      isAdmin: false, isBot: false, createdAt: new Date(), ...extra,
    });

  beforeAll(async () => {
    admin = (await getAdminAuth()).headers;
    await Promise.all([Visit.deleteMany({}), Order.deleteMany({})]);
    // Clicked one ad last week, another since, then came back today without a tag and bought.
    await visit("buyer", adLink("a1"), { createdAt: LAST_WEEK });
    await visit("buyer", adLink("a2"), { createdAt: new Date(LAST_WEEK.getTime() + 60_000) });
    await visit("buyer", "/find-your-scnt", { stage: "cart_view", action: "add_to_cart" });
    await visit("looker", adLink("a1"));
    // Came from the bio link and later an ad, so counts as paid only.
    await visit("both", "/?utm_content=link_in_bio&fbclid=y");
    await visit("both", adLink("a1"));
    await visit("bio", "/?utm_source=ig&utm_medium=social&utm_content=link_in_bio");
    await visit("direct", "/", { ip: "172.64.0.1" });
    // Local development: must not show up in any report, nor its order.
    await visit("dev", adLink("a1"), { ip: "::1" });
    await visit("dev", "/order-confirmation/1", { stage: "order_placed", action: "order_placed", ip: null });
    await visit("dev-lan", "/", { ip: "::ffff:192.168.1.5" });
    const order = (visitorId, total, status) => ({ visitorId, total, status, createdAt: new Date() });
    await Order.collection.insertMany([
      order("buyer", 750, "PENDING"),
      order("looker", 999, "CANCELLED"),
      order("direct", 500, "PENDING"),
      order("dev", 300, "PENDING"),
    ]);
  });
  afterAll(() => Promise.all([Visit.deleteMany({}), Order.deleteMany({})]));

  it.each([
    ["paid", 3, 750],
    ["bio", 1, 0],
    ["other", 1, 500],
    ["all", 5, 1250],
  ])("limits the funnel and journeys to %s traffic", async (source, visitors, revenue) => {
    const funnel = await report("funnel", `range=today&source=${source}`);
    expect([funnel.totalVisitors, funnel.totalRevenue]).toEqual([visitors, revenue]);
    const journeys = await report("journeys", `range=today&source=${source}`);
    expect(journeys.pagination.total).toBe(visitors);
  });

  it("credits each visitor to the last ad they clicked", async () => {
    const row = (ad, visitors, carts, orders, revenue) => ({
      source: "ig", campaign: "c1", ad, visitors, carts, orders, revenue,
    });
    expect(await report("ads", "range=today")).toEqual([row("a1", 2, 0, 0, 0), row("a2", 1, 1, 1, 750)]);
  });

  it("leaves local development out of the visit totals and the live stream", async () => {
    expect(await report("overview", "range=today")).toMatchObject({ uniqueVisitors: 5, todayUniqueVisitors: 5, activeNow: 5 });
    const { items } = await report("realtime", "limit=100");
    expect(items).toHaveLength(8);
    expect(items.some((v) => v.visitorId.startsWith("dev"))).toBe(false);
  });

  it("leaves local development out of the active carts", async () => {
    const oid = () => new Order()._id;
    const cart = (extra) => ({ items: [{ product: oid(), size: "100ml", quantity: 1 }], lastActiveAt: new Date(), ...extra });
    await visit("dev", "/", { ip: "127.0.0.1", sessionId: "anonymous_session" });
    await Cart.deleteMany({});
    await Cart.collection.insertMany([
      cart({ visitorId: "direct", promoCode: "GUEST" }),
      cart({ user: oid(), sessionId: "s-looker", promoCode: "MEMBER" }),
      cart({ user: oid(), sessionId: "anonymous_session", promoCode: "NOSTORAGE" }),
      cart({ visitorId: "dev", promoCode: "DEVGUEST" }),
      cart({ user: oid(), sessionId: "s-dev", promoCode: "DEVMEMBER" }),
    ]);
    const { carts, pagination } = await report("carts", "");
    await Cart.deleteMany({});
    expect(carts.map((c) => c.promoCode).sort()).toEqual(["GUEST", "MEMBER", "NOSTORAGE"]);
    expect(pagination.total).toBe(3);
  });

  it("counts a page once however it was linked", async () => {
    const pages = await report("top-pages", "range=today");
    expect(pages.find((p) => p.path === "/")).toMatchObject({ pageviews: 5, uniqueVisitors: 4 });
    expect(pages.some((p) => p.path.includes("?"))).toBe(false);
  });
});
