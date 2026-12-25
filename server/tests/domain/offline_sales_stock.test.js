const testClient = require("../helpers/testClient");
const { getAdminAuth, getUserAuth } = require("../helpers/authHelper");
const { seedTestProduct, cleanTestCollections } = require("../helpers/seedHelper");
const Product = require("../../src/models/Product");

const URL = "/api/admin/offline-sales";

describe("Offline sale stock", () => {
  let headers;
  const stockOf = async (product) => (await Product.findById(product._id)).stock;
  const lines = (product, quantity) => [{ product: product._id.toString(), quantity, unitPrice: 700, size: "100ml" }];
  const sell = (product, quantity, extra = {}) => testClient.post(URL, { items: lines(product, quantity), ...extra }, headers);

  beforeAll(async () => {
    await cleanTestCollections();
    ({ headers } = await getAdminAuth());
  });
  afterAll(cleanTestCollections);

  it("refuses to sell more than is left, and keeps stock when the sale cannot be saved", async () => {
    const product = await seedTestProduct({ stock: 1 });
    expect((await sell(product, 3)).status).toBe(400);
    expect((await sell(product, 1, { channel: "NOT_A_CHANNEL" })).status).toBeGreaterThanOrEqual(400);
    expect(await stockOf(product)).toBe(1);
    expect((await sell(product, 3, { deductStock: false })).status).toBe(201);
    expect(await stockOf(product)).toBe(1);
  });

  it("moves only the difference on edit, and gives bottles back once on delete", async () => {
    const product = await seedTestProduct({ stock: 5 });
    const { _id } = (await sell(product, 3)).body.data;
    expect(await stockOf(product)).toBe(2);

    const edit = (quantity) => testClient.patch(`${URL}/${_id}`, { items: lines(product, quantity), adjustStock: true }, headers);
    expect((await edit(1)).status).toBe(200);
    expect(await stockOf(product)).toBe(4);
    expect((await edit(6)).status).toBe(400);
    expect(await stockOf(product)).toBe(4);

    const remove = () => testClient.del(`${URL}/${_id}?restoreStock=true`, headers);
    expect((await Promise.all([remove(), remove()])).map((r) => r.status).sort()).toEqual([200, 404]);
    expect(await stockOf(product)).toBe(5);
  });

  it("does not give back bottles a sale never took", async () => {
    const product = await seedTestProduct({ stock: 5 });
    const { _id } = (await sell(product, 3, { deductStock: false })).body.data;
    await testClient.patch(`${URL}/${_id}`, { items: lines(product, 2), adjustStock: true }, headers);
    expect(await stockOf(product)).toBe(3);
  });

  it("gives back only what was taken when an edit left stock alone", async () => {
    const product = await seedTestProduct({ stock: 5 });
    const { _id } = (await sell(product, 1)).body.data;
    await testClient.patch(`${URL}/${_id}`, { items: lines(product, 3), adjustStock: false }, headers);
    expect(await stockOf(product)).toBe(4);
    await testClient.del(`${URL}/${_id}?restoreStock=true`, headers);
    expect(await stockOf(product)).toBe(5);
  });

  it("keeps password and token hashes out of order and user replies", async () => {
    const member = await getUserAuth({ email: `hash.${Date.now()}@scnt.eg` });
    const product = await seedTestProduct({ stock: 5 });
    const cart = { lines: [{ productId: product._id.toString(), quantity: 1, size: "100ml" }] };
    await testClient.post("/api/cart/replace", cart, member.headers);
    const address = { fullName: "Hash Check", phone: "01012345678", city: "Cairo", addressLine1: "1 Road 9" };
    const order = await testClient.post("/api/orders", { address }, member.headers);
    expect(order.status).toBe(201);

    const own = await testClient.get(`/api/orders/${order.body.data._id}`, member.headers);
    expect(own.body.data.user.email).toBe(member.user.email);
    const replies = [
      own,
      await testClient.get("/api/admin/orders", headers),
      await testClient.get("/api/admin/users", headers),
    ];
    for (const reply of replies) {
      expect(reply.status).toBe(200);
      expect(JSON.stringify(reply.body)).not.toMatch(/"password"|passwordResetToken|emailVerificationToken/);
    }
  });
});
