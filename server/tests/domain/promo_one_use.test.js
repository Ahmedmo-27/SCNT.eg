const testClient = require("../helpers/testClient");
const { getUserAuth } = require("../helpers/authHelper");
const { seedTestProduct, cleanTestCollections } = require("../helpers/seedHelper");
const Cart = require("../../src/models/Cart");
const Order = require("../../src/models/Order");
const PromoCode = require("../../src/models/PromoCode");

describe("Promo codes work once per customer", () => {
  let product;
  let phone;
  const code = "ONEUSE20";

  const newMember = () => getUserAuth({ email: `oneuse.${Date.now()}.${Math.random()}@scnt.eg` });
  const fillCart = (m) =>
    testClient.post(
      "/api/cart/replace",
      { lines: [{ productId: product._id.toString(), size: "100ml", quantity: 1 }] },
      m.headers
    );
  const apply = (m) => testClient.post("/api/cart/promo/apply", { code }, m.headers);
  const order = (m, withPhone = phone) =>
    testClient.post(
      "/api/orders",
      { address: { fullName: "One Use", phone: withPhone, city: "Cairo", addressLine1: "1 Test St", postalCode: "11511" } },
      m.headers
    );
  const stock = async () => (await product.constructor.findById(product._id)).stock;

  beforeAll(cleanTestCollections);
  afterAll(cleanTestCollections);
  beforeEach(async () => {
    await PromoCode.deleteMany({ code });
    await PromoCode.create({ code, discountType: "PERCENTAGE", discountValue: 20 });
    product = await seedTestProduct({ stock: 50 });
    phone = `010${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  });

  it("refuses a second use by the same account, in the cart and at checkout", async () => {
    const m = await newMember();
    await fillCart(m);
    expect((await apply(m)).status).toBe(200);
    expect((await order(m)).body.data).toMatchObject({ discount: 150, promoCode: code });

    await fillCart(m);
    expect((await apply(m)).status).toBe(400);

    // Put the code on the cart directly, as a guest-cart merge or restored cart would.
    await Cart.updateOne({ user: m.user._id }, { $set: { promoCode: code } });
    expect((await order(m, "01099999999")).status).toBe(400);
    expect(await stock()).toBe(49);

    // Reloading the cart drops the code, so the customer can still order at full price.
    const cart = await fillCart(m);
    expect(cart.body.data).toMatchObject({ promoCode: "", summary: { discount: 0 } });
    expect((await order(m)).body.data.discount).toBe(0);
  });

  it("refuses the same phone number on another account, however it is typed", async () => {
    const [first, second, stranger] = [await newMember(), await newMember(), await newMember()];
    await fillCart(first);
    await apply(first);
    expect((await order(first, `${phone.slice(0, 4)} ${phone.slice(4)}`)).status).toBe(201);

    await fillCart(second);
    await apply(second);
    expect((await order(second, `+2${phone}`)).status).toBe(400);

    await fillCart(stranger);
    await apply(stranger);
    const other = `011${phone.slice(3)}`;
    expect((await order(stranger, other)).body.data.discount).toBe(150);
  });

  it("gives the code back when the order is cancelled", async () => {
    const m = await newMember();
    await fillCart(m);
    await apply(m);
    const { body } = await order(m);
    await testClient.post(`/api/orders/${body.data._id}/cancel`, {}, m.headers);
    await fillCart(m);
    expect((await apply(m)).status).toBe(200);
    expect((await order(m)).body.data.discount).toBe(150);
  });

  it("allows only one discounted order from simultaneous checkouts", async () => {
    const m = await newMember();
    await fillCart(m);
    await apply(m);
    await Promise.all([1, 2, 3].map(() => order(m)));
    expect(await Order.countDocuments({ user: m.user._id, promoCode: code })).toBe(1);
  });
});
