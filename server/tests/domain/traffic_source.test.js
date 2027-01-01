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
    await visit("looker", adLink("a1"), { referrer: "https://localhost.example.com/" });
    // Came from the bio link and later an ad, so counts as paid only.
    await visit("both", "/?utm_content=link_in_bio&fbclid=y");
    await visit("both", adLink("a1"));
    await visit("bio", "/?utm_source=ig&utm_medium=social&utm_content=link_in_bio");
    await visit("direct", "/", { ip: "172.64.0.1" });
    // Local development: must not show up in any report, nor its order.
    await visit("dev", adLink("a1"), { ip: "::1" });
    await visit("dev", "/order-confirmation/1", { stage: "order_placed", action: "order_placed", ip: null });
    await visit("dev-lan", "/", { ip: "::ffff:192.168.1.5" });
    // The owner's browser, signed in as admin once and signed out since.
    await visit("dev-admin", "/admin", { ip: "41.0.0.1", isAdmin: true });
    await visit("dev-admin", "/", { ip: "41.0.0.1" });
    await visit("dev-referrer", "/", { ip: "41.0.0.1", referrer: "http://localhost:5173/admin" });
    await testClient.post(
      "/api/analytics/visit",
      { visitorId: "dev-origin", sessionId: "s-dev-origin", path: "/" },
      { origin: "http://localhost:5173", "x-forwarded-for": "41.0.0.1", "user-agent": "Mozilla/5.0 Chrome/156.0.0.0" }
    );
    // The Claude app's browser on the live site, first as itself and then posing as a phone.
    await visit("dev-claude", "/", { ip: "41.0.0.1", userAgent: "Mozilla/5.0 (KHTML, like Gecko) Claude/20.3155.1 Chrome/156.0.8078.159 Safari/537.36 MSIX" });
    await visit("dev-claude", "/cart", { ip: "41.0.0.1", stage: "cart_view", userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/156.0.0.0 Mobile Safari/537.36" });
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
    expect(await Visit.countDocuments({ visitorId: "dev-origin", ip: "41.0.0.1" })).toBe(1);
    const { items } = await report("realtime", "limit=100");
    expect(items).toHaveLength(8);
    expect(items.some((v) => v.visitorId.startsWith("dev"))).toBe(false);
  });

  it("still shows admin visits when asked", async () => {
    expect((await report("overview", "range=today&excludeAdmin=false")).uniqueVisitors).toBe(6);
    const { items } = await report("realtime", "limit=100&excludeAdmin=false");
    expect(items.filter((v) => v.visitorId.startsWith("dev")).map((v) => v.visitorId)).toEqual(["dev-admin", "dev-admin"]);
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

  it("reports quiz progress without counting it as page views", async () => {
    const before = (await report("overview", "range=today")).totalPageviews;
    const quiz = (visitorId, action, metadata, extra) => visit(visitorId, "/find-your-scnt", { action, metadata, ...extra });
    await quiz("looker", "quiz_start", { quiz: "matcher" });
    await quiz("looker", "quiz_step", { quiz: "matcher", step: 1 });
    await quiz("looker", "quiz_result", { quiz: "matcher", result: "deep-horizon" });
    await quiz("direct", "quiz_start", { quiz: "matcher" });
    await quiz("direct", "quiz_start", { quiz: "matcher" });
    await quiz("dev", "quiz_start", { quiz: "matcher" }, { ip: "::1" });
    const [matcher, express] = await report("quiz", "range=today");
    const after = (await report("overview", "range=today")).totalPageviews;
    await Visit.deleteMany({ action: /^quiz_/ });
    expect(matcher).toEqual({
      quiz: "matcher", started: 2, steps: [1], finished: 1, results: [{ scent: "deep-horizon", visitors: 1 }],
    });
    expect(express).toMatchObject({ started: 0, steps: [0, 0, 0], finished: 0 });
    expect(after).toBe(before);
  });

  it("leaves out crawlers that open one page each in a burst", async () => {
    const hoursAgo = (hours, seconds = 0) => new Date(Date.now() - hours * 3600_000 + seconds * 1000);
    const desktop = (visitorId, ip, createdAt, extra) =>
      visit(visitorId, "/faqs", { ip, createdAt, device: "desktop", referrerDomain: "direct", ...extra });
    await desktop("burst-1", "43.0.0.1", hoursAgo(48));
    await desktop("burst-2", "49.0.0.1", hoursAgo(48, 20));
    // Same minute, but these opened a second page, came from a link, or came from an ad.
    await desktop("burst-reader", "41.0.0.2", hoursAgo(48, 5));
    await desktop("burst-reader", "41.0.0.2", hoursAgo(48, 30));
    await desktop("burst-linked", "41.0.0.3", hoursAgo(48, 5), { referrerDomain: "google.com" });
    await desktop("burst-ad", "41.0.0.4", hoursAgo(48, 5), { path: adLink("a1") });
    // On its own beside a known bot, and two people behind one address.
    await desktop("burst-alone", "41.0.0.5", hoursAgo(60));
    await desktop("burst-known-bot", "66.0.0.1", hoursAgo(60, 5), { isBot: true });
    await desktop("burst-home-1", "41.0.0.6", hoursAgo(72));
    await desktop("burst-home-2", "41.0.0.6", hoursAgo(72, 10));
    const shown = async (query = "") =>
      (await report("journeys", `range=7d&limit=100&search=burst-${query}`)).items.map((s) => s.visitorId).sort();
    const [kept, all] = [await shown(), await shown("&excludeBots=false")];
    await Visit.deleteMany({ visitorId: /^burst-/ });
    expect(kept).toEqual(["burst-ad", "burst-alone", "burst-home-1", "burst-home-2", "burst-linked", "burst-reader"]);
    expect(all).toEqual(expect.arrayContaining(["burst-1", "burst-2"]));
  });

  it("counts a page once however it was linked", async () => {
    const pages = await report("top-pages", "range=today");
    expect(pages.find((p) => p.path === "/")).toMatchObject({ pageviews: 5, uniqueVisitors: 4 });
    expect(pages.some((p) => p.path.includes("?"))).toBe(false);
  });
});
