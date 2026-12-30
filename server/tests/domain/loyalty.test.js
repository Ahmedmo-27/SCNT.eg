const testClient = require("../helpers/testClient");
const { getUserAuth, getAdminAuth } = require("../helpers/authHelper");
const { seedTestProduct, cleanTestCollections } = require("../helpers/seedHelper");
const Order = require("../../src/models/Order");
const OfflineSale = require("../../src/models/OfflineSale");
const Product = require("../../src/models/Product");
const User = require("../../src/models/User");
const PromoCode = require("../../src/models/PromoCode");
const { tallyPoints, getAdminOverview } = require("../../src/services/loyaltyService");
const {
  buildProductCogsMap,
  calculateSingleOrderMarginAndCogs,
  calculateOrdersMarginAndSales,
} = require("../../src/utils/cogsCalculator");

const address = {
  fullName: "Circle Member",
  phone: "01012345678",
  city: "Cairo",
  addressLine1: "1 Test Street",
  postalCode: "11511",
};

describe("SCNT Circle loyalty", () => {
  let admin;
  let member;
  let product;
  let picks;

  const setCart = (lines) =>
    testClient.post(
      "/api/cart/replace",
      { lines: lines.map(([size, quantity]) => ({ productId: product._id.toString(), size, quantity })) },
      member.headers
    );
  const order = (reward, rewardPicks) =>
    testClient.post("/api/orders", { address, reward, rewardPicks }, member.headers);
  const setStatus = (id, status) =>
    testClient.put(`/api/admin/orders/${id}/status`, { status }, admin.headers);
  const summary = async () => (await testClient.get("/api/loyalty/me", member.headers)).body.data;
  const stock = async () => (await Product.findById(product._id)).stock;
  /** Gives the member points through a past order that predates the program (no stamped points). */
  const seedPastOrder = (subtotal) =>
    Order.collection.insertOne({
      user: member.user._id,
      items: [],
      subtotal,
      discount: 0,
      shipping: 80,
      total: subtotal + 80,
      status: "PAID",
      createdAt: new Date(),
    });

  beforeAll(async () => {
    await cleanTestCollections();
    admin = await getAdminAuth();
  });

  beforeEach(async () => {
    member = await getUserAuth({ email: `circle.${Date.now()}.${Math.random()}@scnt.eg` });
    product = await seedTestProduct({ stock: 50 });
    const others = [await seedTestProduct(), await seedTestProduct()];
    picks = [product, ...others].map((p) => p._id.toString());
  });

  afterAll(async () => {
    await OfflineSale.deleteMany({ "customer.email": /^circle\./ });
    await cleanTestCollections();
  });

  it("requires sign-in for the summary and admin rights for the overview", async () => {
    expect((await testClient.get("/api/loyalty/me")).status).toBe(401);
    expect((await testClient.get("/api/admin/loyalty", member.headers)).status).toBe(403);
  });

  it("holds points as pending, releases them when shipped, and removes them on cancel", async () => {
    await setCart([["100ml", 1]]);
    const { body } = await order();
    expect(body.data.pointsEarned).toBe(750); // shipping earns nothing
    expect(await summary()).toMatchObject({ balance: 0, pending: 750 });

    await setStatus(body.data._id, "PAID");
    await setStatus(body.data._id, "SHIPPED");
    expect(await summary()).toMatchObject({ balance: 750, pending: 0 });

    await setStatus(body.data._id, "DELIVERED");
    expect(await summary()).toMatchObject({ balance: 750, pending: 0 });
    const cancel = await testClient.post(`/api/orders/${body.data._id}/cancel`, {}, member.headers);
    expect(cancel.status).toBe(400);

    await setStatus(body.data._id, "CANCELLED");
    expect(await summary()).toMatchObject({ balance: 0, pending: 0 });
  });

  it("counts orders placed before the program", async () => {
    await seedPastOrder(1500);
    expect((await summary()).balance).toBe(1500);
  });

  it("adds the chosen decants to pack, costs them, and returns the points on cancel", async () => {
    await seedPastOrder(400);
    await setCart([["100ml", 1]]);
    const { status, body } = await order("DISCOVERY_SET", picks);
    expect(status).toBe(201);
    expect(body.data).toMatchObject({
      discount: 0,
      total: 830,
      pointsEarned: 750,
      pointsRedeemed: 400,
      reward: "DISCOVERY_SET",
    });
    expect(body.data.giftScents.map((g) => g.product).sort()).toEqual([...picks].sort());
    expect(await stock()).toBe(49); // only the bottle leaves stock, not the decant of the same scent
    expect((await summary()).balance).toBe(0);

    const saved = await Order.findById(body.data._id).lean();
    const { productMap, defaultSizeCogs } = buildProductCogsMap([], {});
    const cost = (o) => calculateSingleOrderMarginAndCogs(o, productMap, defaultSizeCogs).cogs;
    const decant = defaultSizeCogs._breakdowns.decant3ml;
    const giftCost = 3 * decant.totalCogs; // each scent ships on its own card
    expect(giftCost).toBeGreaterThan(0);
    expect(cost(saved) - cost({ ...saved, giftScents: [] })).toBeCloseTo(giftCost, 1);
    const total = (o) => calculateOrdersMarginAndSales([o], productMap, defaultSizeCogs).cogs;
    expect(total(saved)).toBeCloseTo(cost(saved), 1);

    await testClient.post(`/api/orders/${body.data._id}/cancel`, {}, member.headers);
    expect((await summary()).balance).toBe(400);
  });

  it("refuses a discovery set without three different real scents", async () => {
    await seedPastOrder(400);
    await setCart([["100ml", 1]]);
    const [a, b] = picks;
    for (const bad of [undefined, [a, b], [a, a, b], [a, a, b, picks[2]], [a, b, "nope"], [a, b, "0".repeat(24)], [a, b, { $ne: "" }]]) {
      expect((await order("DISCOVERY_SET", bad)).status).toBe(400);
    }
    expect(await stock()).toBe(50);
    expect((await summary()).balance).toBe(400);
  });

  it("makes one 50ml bottle free, and refuses when none is in the cart", async () => {
    await seedPastOrder(3000);
    await setCart([["100ml", 1]]);
    expect((await order("FREE_50ML")).status).toBe(400);
    expect(await stock()).toBe(50);

    await setCart([["100ml", 1], ["50ml", 2]]);
    const { body } = await order("FREE_50ML");
    expect(body.data).toMatchObject({ subtotal: 1750, discount: 500, pointsRedeemed: 3000 });
  });

  it("refuses unknown or unaffordable rewards without touching stock", async () => {
    await setCart([["100ml", 1]]);
    expect((await order("DISCOVERY_SET", picks)).status).toBe(400);
    expect((await order("NOPE")).status).toBe(400);
    expect((await order({ $ne: "" })).status).toBe(400);
    expect(await stock()).toBe(50);
    // A refused reward must not leave the customer locked out of ordering.
    expect((await order()).status).toBe(201);
  });

  it("refuses to combine a reward with a promo code", async () => {
    await seedPastOrder(750);
    await PromoCode.create({ code: "CIRCLETEST", discountType: "PERCENTAGE", discountValue: 10 });
    await setCart([["100ml", 1]]);
    await testClient.post("/api/cart/promo/apply", { code: "CIRCLETEST" }, member.headers);
    const cart = await testClient.get("/api/cart", member.headers);
    expect(cart.body.data.promoCode).toBe("CIRCLETEST");
    expect((await order("DISCOVERY_SET", picks)).status).toBe(400);
    expect(await stock()).toBe(50);
  });

  it("lets only one of several simultaneous checkouts spend the points", async () => {
    await seedPastOrder(400);
    await setCart([["100ml", 1]]);
    const results = await Promise.all([1, 2, 3, 4].map(() => order("DISCOVERY_SET", picks)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await Order.countDocuments({ user: member.user._id, pointsRedeemed: 400 })).toBe(1);
  });

  it("credits paid offline sales linked by email and reverses them on delete", async () => {
    const sale = await testClient.post(
      "/api/admin/offline-sales",
      {
        items: [{ product: product._id.toString(), size: "100ml", quantity: 1, unitPrice: 700 }],
        discount: 50,
        customer: { fullName: "Bazaar Buyer", email: member.user.email.toUpperCase() },
      },
      admin.headers
    );
    expect(sale.status).toBe(201);
    expect((await summary()).balance).toBe(650);

    const overview = (await testClient.get("/api/admin/loyalty", admin.headers)).body.data;
    expect(overview.members[member.user._id.toString()].balance).toBe(650);

    await testClient.patch(
      `/api/admin/offline-sales/${sale.body.data._id}`,
      { customer: { fullName: "Bazaar Buyer", email: "" } },
      admin.headers
    );
    expect((await summary()).balance).toBe(0);

    await testClient.patch(
      `/api/admin/offline-sales/${sale.body.data._id}`,
      { customer: { fullName: "Bazaar Buyer", email: member.user.email } },
      admin.headers
    );
    expect((await summary()).balance).toBe(650);

    // The member changes their email; an unrelated edit must not unlink the sale.
    await User.updateOne({ _id: member.user._id }, { email: `circle.new.${Date.now()}@scnt.eg` });
    await testClient.patch(
      `/api/admin/offline-sales/${sale.body.data._id}`,
      { notes: "typo fixed", customer: { fullName: "Bazaar Buyer", email: member.user.email } },
      admin.headers
    );
    expect((await summary()).balance).toBe(650);

    await testClient.del(`/api/admin/offline-sales/${sale.body.data._id}`, admin.headers);
    expect((await summary()).balance).toBe(0);
  });

  it("counts a returning customer once across accounts and offline sales", async () => {
    const counts = async () => {
      const { buyers, repeatBuyers } = await getAdminOverview();
      return [buyers, repeatBuyers];
    };
    const [buyers, repeat] = await counts();
    const phone = `10${String(Date.now()).slice(-8)}`;
    const base = { items: [], subtotal: 500, discount: 0, shipping: 80, total: 580, createdAt: new Date() };
    await Order.collection.insertOne({ ...base, user: member.user._id, status: "SHIPPED", customerPhone: `0${phone}` });
    await Order.collection.insertOne({ ...base, user: null, status: "CANCELLED", customerPhone: `0${phone}` });
    expect(await counts()).toEqual([buyers + 1, repeat]);

    await Order.collection.insertOne({ ...base, user: admin.user._id, status: "PENDING", customerPhone: `+20 ${phone}` });
    expect(await counts()).toEqual([buyers + 1, repeat + 1]);

    await OfflineSale.collection.insertOne({
      subtotal: 500,
      customer: { phone: `0${phone}`, email: "circle.offline@scnt.eg" },
    });
    expect(await counts()).toEqual([buyers + 1, repeat + 1]);
  });

  it("makes shipping free for points, without losing the points this order earns", async () => {
    await seedPastOrder(800);
    await setCart([["100ml", 1]]);
    const { body } = await order("FREE_SHIPPING");
    expect(body.data).toMatchObject({
      shipping: 0,
      discount: 0,
      total: 750,
      pointsEarned: 750,
      pointsRedeemed: 800,
      reward: "FREE_SHIPPING",
    });
    expect((await summary()).balance).toBe(0);
    await testClient.post(`/api/orders/${body.data._id}/cancel`, {}, member.headers);
    expect((await summary()).balance).toBe(800);
  });

  it("does not spend points on shipping that is already free", async () => {
    await seedPastOrder(800);
    await setCart([["100ml", 2]]);
    const res = await testClient.post(
      "/api/orders",
      { address: { ...address, addressLine2: "Cairo" }, reward: "FREE_SHIPPING" },
      member.headers
    );
    expect(res.status).toBe(400);
    expect(await stock()).toBe(50);
    expect((await summary()).balance).toBe(800);
  });

  describe("referrals", () => {
    let code;
    let friend;
    let phone;

    const deliverTo = (user, extra = {}) =>
      Order.collection.insertOne({
        user,
        items: [],
        subtotal: 500,
        discount: 0,
        shipping: 80,
        total: 580,
        status: "DELIVERED",
        createdAt: new Date(),
        ...extra,
      });
    const newPhone = () => `010${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
    const fillCart = (headers) =>
      testClient.post(
        "/api/cart/replace",
        { lines: [{ productId: product._id.toString(), size: "100ml", quantity: 1 }] },
        headers
      );
    const friendOrder = (extra = {}, headers = friend) =>
      testClient.post(
        "/api/orders",
        { address: { ...address, phone }, referralCode: code, rewardPicks: picks, ...extra },
        // Each test counts as its own visitor, or the hourly order limit stops them.
        { ...headers, "cf-connecting-ip": phone }
      );

    beforeEach(async () => {
      phone = newPhone();
      friend = { "x-visitor-id": `friend-${Date.now()}-${Math.random()}` };
      await deliverTo(member.user._id, { customerPhone: newPhone() });
      code = (await summary()).referralCode;
      await fillCart(friend);
    });

    it("gives a code only after a delivered order, and keeps the same one", async () => {
      expect(code).toMatch(/^[2-9A-HJKMNP-Z]{6}$/);
      const codes = await Promise.all([summary(), summary()]);
      expect(codes.map((s) => s.referralCode)).toEqual([code, code]);

      const fresh = await getUserAuth({ email: `circle.${Date.now()}.${Math.random()}@scnt.eg` });
      const get = async () => (await testClient.get("/api/loyalty/me", fresh.headers)).body.data.referralCode;
      expect(await get()).toBeNull();
      const { insertedId } = await deliverTo(fresh.user._id, { status: "SHIPPED" });
      expect(await get()).toBeNull();
      await setStatus(insertedId, "DELIVERED");
      const parallel = await Promise.all([get(), get(), get()]);
      expect(new Set(parallel).size).toBe(1);
      expect(parallel[0]).toBeTruthy();
    });

    it("packs the friend's set and pays the member on delivery", async () => {
      const { status, body } = await friendOrder({ referralCode: ` ${code.toLowerCase()} ` });
      expect(status).toBe(201);
      expect(body.data).toMatchObject({ total: 830, isGuest: true, pointsRedeemed: 0, referralPoints: 400 });
      expect(body.data.giftScents.map((g) => g.product).sort()).toEqual([...picks].sort());
      const id = body.data._id;
      expect(await summary()).toMatchObject({ balance: 500, pending: 400 });

      await setStatus(id, "SHIPPED");
      expect(await summary()).toMatchObject({ balance: 500, pending: 400 });
      await setStatus(id, "DELIVERED");
      expect(await summary()).toMatchObject({ balance: 900, pending: 0 });
      await setStatus(id, "PAID");
      expect(await summary()).toMatchObject({ balance: 900, pending: 0 });

      const overview = (await testClient.get("/api/admin/loyalty", admin.headers)).body.data;
      expect(overview.members[member.user._id.toString()].balance).toBe(900);
      const listed = (await testClient.get("/api/admin/orders", admin.headers)).body.data.find((o) => o._id === id);
      expect(Object.keys(listed.referredBy).sort()).toEqual(["_id", "full_name"]);

      await setStatus(id, "CANCELLED");
      expect(await summary()).toMatchObject({ balance: 500, pending: 0 });
    });

    it("is for first orders only, whatever way the phone is written", async () => {
      const spaced = `+20 ${phone.slice(1, 4)} ${phone.slice(4)}`;
      const { insertedId } = await deliverTo(null, { customerPhone: spaced });
      expect((await friendOrder()).status).toBe(400);
      expect(await stock()).toBe(50);

      await setStatus(insertedId, "CANCELLED");
      await OfflineSale.collection.insertOne({
        receiptNumber: `circle-${phone}`,
        subtotal: 500,
        customer: { phone: spaced, email: "circle.walkin@scnt.eg" },
      });
      expect((await friendOrder()).status).toBe(400);
      expect(await stock()).toBe(50);
    });

    it("refuses the member's own code", async () => {
      await fillCart(member.headers);
      expect((await friendOrder({}, member.headers)).status).toBe(400);
      expect(await stock()).toBe(50);
    });

    it("refuses bad codes and picks without blocking the order itself", async () => {
      const check = (value) => testClient.post("/api/loyalty/referral", { code: value });
      expect((await check(code)).body.data).toEqual({ valid: true });
      for (const bad of ["NOPE99", { $ne: null }, ["x"], 5]) {
        expect((await check(bad)).status).toBe(400);
        expect((await friendOrder({ referralCode: bad })).status).toBe(400);
      }
      expect((await friendOrder({ rewardPicks: picks.slice(1) })).status).toBe(400);
      expect(await stock()).toBe(50);
      expect((await friendOrder({ referralCode: "" })).body.data.giftScents).toEqual([]);
    });

    it("does not combine with a promo code or a reward", async () => {
      await PromoCode.create({ code: `REF${Date.now()}`, discountType: "PERCENTAGE", discountValue: 10 }).then((p) =>
        testClient.post("/api/cart/promo/apply", { code: p.code }, friend)
      );
      expect((await friendOrder()).body.message).toMatch(/cannot be combined/);
      await fillCart(member.headers);
      const both = await friendOrder({ reward: "DISCOVERY_SET" }, member.headers);
      expect(both.body.message).toMatch(/cannot be combined/);
      expect(await stock()).toBe(50);
    });
  });

  it("never shows a negative balance", () => {
    expect(
      tallyPoints([{ status: "SHIPPED", pointsEarned: 100, pointsRedeemed: 750 }]).balance
    ).toBe(0);
  });
});
