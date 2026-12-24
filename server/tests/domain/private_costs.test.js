const testClient = require("../helpers/testClient");
const { getAdminAuth, getUserAuth } = require("../helpers/authHelper");
const { seedTestProduct, cleanTestCollections } = require("../helpers/seedHelper");

describe("Costs stay private", () => {
  let admin;
  let product;

  beforeAll(async () => {
    await cleanTestCollections();
    admin = await getAdminAuth();
    product = await seedTestProduct({ oilCostPerKg: 4321, oilCostPerMl: 4.321 });
  });
  afterAll(cleanTestCollections);

  it("never sends oil costs to customers, but does to admins", async () => {
    const member = await getUserAuth({ email: `costs.${Date.now()}@scnt.eg` });
    const id = product._id.toString();
    await testClient.post("/api/cart/add", { productId: id, quantity: 1, size: "100ml" }, member.headers);
    const responses = [
      await testClient.get("/api/products"),
      await testClient.get(`/api/products/${product.slug}`),
      await testClient.get("/api/cart", member.headers),
      await testClient.post("/api/wishlist/add", { productId: id }, member.headers),
      await testClient.get("/api/wishlist", member.headers),
      await testClient.post(
        "/api/orders",
        { address: { fullName: "Buyer", phone: "01012345678", city: "Cairo", addressLine1: "1 St" } },
        member.headers
      ),
      await testClient.get("/api/orders/my-orders", member.headers),
      // Reviews need no account or phone number
      await testClient.put(`/api/products/${id}/review`, { rating: 5, review: "Lovely", guestName: "Buyer" }),
    ];
    responses.push(await testClient.get(`/api/orders/${responses[5].body.data._id}`, member.headers));
    for (const res of responses) {
      expect(res.status).toBeLessThan(300);
      expect(res.text).not.toMatch(/oilCost|4321|4\.321/);
    }

    const forAdmin = await testClient.get("/api/admin/products", admin.headers);
    expect(forAdmin.body.data[0]).toMatchObject({ oilCostPerKg: 4321, oilCostPerMl: 4.321 });
    expect(forAdmin.body.data[0].collection.name).toBeDefined();
    expect((await testClient.get("/api/admin/products", member.headers)).status).toBe(403);
  });
});
