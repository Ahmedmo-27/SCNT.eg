const testClient = require("../helpers/testClient");
const { getAdminAuth, getUserAuth } = require("../helpers/authHelper");
const { seedTestProduct, cleanTestCollections } = require("../helpers/seedHelper");
const Order = require("../../src/models/Order");
const PromoCode = require("../../src/models/PromoCode");
const orderRepository = require("../../src/repositories/orderRepository");

const address = { fullName: "Guest Buyer", phone: "+20 101 234 5678", city: "Maadi", addressLine1: "1 Road 9", addressLine2: "Cairo" };
const guest = () => ({ "x-visitor-id": `guest-${Date.now()}-${Math.random()}` });
const fill = (headers, lines) =>
  testClient.post(
    "/api/cart/replace",
    { lines: lines.map(([product, quantity = 1, size = "100ml"]) => ({ productId: product._id.toString(), quantity, size })) },
    headers
  );
const buy = (headers, overrides = {}) => testClient.post("/api/orders", { address: { ...address, ...overrides } }, headers);

describe("Guest checkout and stock", () => {
  const stockOf = async (product) => (await product.constructor.findById(product._id)).stock;

  beforeAll(cleanTestCollections);
  afterAll(cleanTestCollections);

  it("places an order with only a phone number, no account or postal code", async () => {
    const product = await seedTestProduct({ stock: 5 });
    const headers = guest();
    await fill(headers, [[product, 2]]);

    const res = await buy(headers);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      user: null,
      isGuest: true,
      customerPhone: "01012345678",
      pointsEarned: 0,
      subtotal: 1500,
      shipping: 0,
    });
    expect(await stockOf(product)).toBe(3);
    expect((await testClient.get("/api/cart", headers)).body.data.items).toHaveLength(0);

    const url = `/api/orders/${res.body.data._id}`;
    expect((await testClient.get(url, headers)).status).toBe(200);
    expect((await testClient.get(url, guest())).status).toBe(403);
    expect((await testClient.get(url)).status).toBe(403);

    // The admin list and status changes must cope with an order that has no account.
    const admin = await getAdminAuth();
    expect((await testClient.get("/api/admin/orders", admin.headers)).status).toBe(200);
    expect((await testClient.get("/api/admin/loyalty", admin.headers)).status).toBe(200);
    const shipped = await testClient.put(`/api/admin/orders/${res.body.data._id}/status`, { status: "SHIPPED" }, admin.headers);
    expect(shipped.status).toBe(200);
  });

  it("accepts a phone typed in Arabic digits", async () => {
    const product = await seedTestProduct({ stock: 5 });
    const headers = guest();
    await fill(headers, [[product]]);
    expect((await buy(headers, { phone: "٠١٠١٢٣٤٥٦٧٨" })).body.data.customerPhone).toBe("01012345678");
  });

  it("refuses guests without their own visitor id, and guests asking for a reward", async () => {
    expect((await buy({})).status).toBe(400);
    expect((await buy({ "x-visitor-id": "anonymous_visitor" })).status).toBe(400);

    const product = await seedTestProduct({ stock: 5 });
    const headers = guest();
    await fill(headers, [[product]]);
    expect((await testClient.post("/api/orders", { address, reward: "anything" }, headers)).status).toBe(401);
    expect(await stockOf(product)).toBe(5);
  });

  it("lets a guest phone number use a promo code once", async () => {
    await PromoCode.create({ code: "GUESTONCE", discountType: "PERCENTAGE", discountValue: 20 });
    const product = await seedTestProduct({ stock: 5 });
    const phone = "01112223334";
    const [first, second] = [guest(), guest()];
    for (const headers of [first, second]) {
      await fill(headers, [[product]]);
      expect((await testClient.post("/api/cart/promo/apply", { code: "GUESTONCE" }, headers)).status).toBe(200);
    }
    expect((await buy(first, { phone })).body.data.discount).toBe(150);
    expect((await buy(second, { phone })).status).toBe(400);
  });

  it("sells the last bottle once when two people order together", async () => {
    const product = await seedTestProduct({ stock: 1 });
    const buyers = [guest(), guest()];
    for (const headers of buyers) await fill(headers, [[product]]);

    const statuses = (await Promise.all(buyers.map((headers) => buy(headers)))).map((r) => r.status);
    expect(statuses.sort()).toEqual([201, 400]);
    expect(await stockOf(product)).toBe(0);
  });

  it("places one order when a guest sends the same cart twice at once", async () => {
    const product = await seedTestProduct({ stock: 5 });
    const headers = guest();
    await fill(headers, [[product]]);

    const statuses = (await Promise.all([buy(headers), buy(headers)])).map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(await stockOf(product)).toBe(4);
    // The lock is released, so the same guest can order again.
    await fill(headers, [[product]]);
    expect((await buy(headers)).status).toBe(201);
  });

  it("counts both sizes of a scent together, and takes nothing when one line is short", async () => {
    const [plenty, last] = [await seedTestProduct({ stock: 5 }), await seedTestProduct({ stock: 1 })];
    const headers = guest();
    await fill(headers, [[plenty], [last, 1, "50ml"], [last, 1, "100ml"]]);

    const res = await buy(headers);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/insufficient stock/i);
    expect([await stockOf(plenty), await stockOf(last)]).toEqual([5, 1]);
  });

  it("puts stock back when saving the order fails", async () => {
    const product = await seedTestProduct({ stock: 4 });
    const headers = guest();
    await fill(headers, [[product]]);
    const spy = jest.spyOn(orderRepository, "createOrder").mockRejectedValueOnce(new Error("database down"));
    expect((await buy(headers)).status).toBe(500);
    spy.mockRestore();
    expect(await stockOf(product)).toBe(4);
  });

  it("returns stock once when an order is cancelled twice at the same moment, and leaves size stock alone", async () => {
    const member = await getUserAuth({ email: `cancel.twice.${Date.now()}@scnt.eg` });
    const product = await seedTestProduct({ stock: 5, sizes: [{ size: "100ml", price: 750, stock: 0 }] });
    await fill(member.headers, [[product, 2]]);
    const { _id } = (await buy(member.headers)).body.data;
    expect(await stockOf(product)).toBe(3);

    const cancel = () => testClient.post(`/api/orders/${_id}/cancel`, {}, member.headers);
    const results = await Promise.all([cancel(), cancel()]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    const after = await product.constructor.findById(product._id);
    expect(after.stock).toBe(5);
    expect(after.sizes[0].stock).toBe(0);

    // Bringing it back takes the bottles again, and is refused when they are gone.
    const admin = await getAdminAuth();
    const setStatus = (status) => testClient.put(`/api/admin/orders/${_id}/status`, { status }, admin.headers);
    await product.constructor.updateOne({ _id: product._id }, { stock: 1 });
    expect((await setStatus("PENDING")).status).toBe(400);
    expect((await Order.findById(_id)).status).toBe("CANCELLED");
    await product.constructor.updateOne({ _id: product._id }, { stock: 2 });
    expect((await setStatus("PENDING")).status).toBe(200);
    expect(await stockOf(product)).toBe(0);
  });
});
