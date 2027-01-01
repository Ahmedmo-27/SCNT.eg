const testClient = require("../helpers/testClient");
const { getUserAuth, getAdminAuth } = require("../helpers/authHelper");
const { seedTestProduct, cleanTestCollections } = require("../helpers/seedHelper");
const Order = require("../../src/models/Order");
const OfflineSale = require("../../src/models/OfflineSale");
const User = require("../../src/models/User");
const { sendPastPurchaseCodeEmail } = require("../../src/services/emailService");

const unique = () => `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
const mobile = () => `010${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

describe("Past guest purchases", () => {
  let product;
  let phone;
  let member;

  const signUp = (overrides = {}) =>
    getUserAuth({ email: `past.${unique()}@scnt.eg`, full_name: "Marwan Ali", address: { phone }, ...overrides });
  const seedOrder = (overrides = {}) =>
    Order.create({
      isGuest: true,
      customerPhone: phone,
      items: [{ product: product._id, quantity: 1, price: 750 }],
      subtotal: 750,
      shipping: 80,
      total: 830,
      pointsEarned: 0,
      status: "SHIPPED",
      address: { fullName: "Marwan", phone, city: "Maadi", addressLine1: "1 Road 9", addressLine2: "Cairo" },
      ...overrides,
    });
  const seedSale = (customer = {}, overrides = {}) =>
    OfflineSale.create({
      receiptNumber: `PAST-${unique()}`,
      items: [{ product: product._id, productName: "Test", quantity: 1, unitPrice: 500, subtotal: 500 }],
      subtotal: 500,
      total: 500,
      customer: { fullName: "Marwan Ali", phone, ...customer },
      ...overrides,
    });
  const past = async (who = member) => (await testClient.get("/api/orders/past", who.headers)).body.data;
  const post = (action, body = {}, who = member) => testClient.post(`/api/orders/past/${action}`, body, who.headers);
  const balance = async (who = member) => (await testClient.get("/api/loyalty/me", who.headers)).body.data.balance;
  const lastEmail = () => sendPastPurchaseCodeEmail.mock.calls.at(-1)[0];

  beforeAll(async () => {
    await cleanTestCollections();
    product = await seedTestProduct();
  });
  beforeEach(async () => {
    phone = mobile();
    member = await signUp();
    sendPastPurchaseCodeEmail.mockClear();
  });
  afterAll(async () => {
    await OfflineSale.deleteMany({ receiptNumber: /^PAST-/ });
    await User.deleteMany({ email: /^past\./ });
    await cleanTestCollections();
  });

  it("needs sign-in, and finds nothing for a new number", async () => {
    expect((await testClient.get("/api/orders/past")).status).toBe(401);
    expect(await past()).toBeNull();
    expect((await post("code")).status).toBe(400);
    expect((await post("claim")).status).toBe(400);
  });

  it("moves an order after the code sent to its own email", async () => {
    const order = await seedOrder({ customerEmail: "Marwan.Old@mail.com" });
    expect(await past()).toEqual({ step: "EMAIL", orders: 1, sales: 0, email: "m•••@mail.com", codeSent: false, points: 750 });
    expect(await balance()).toBe(0);

    expect((await post("code")).status).toBe(200);
    expect(lastEmail().to).toBe("marwan.old@mail.com");
    expect((await past()).codeSent).toBe(true);
    const { code } = lastEmail();
    expect((await post("confirm", { code: code === "000000" ? "000001" : "000000" })).status).toBe(400);
    expect((await post("confirm", { code: { $ne: null } })).status).toBe(400);
    expect((await post("confirm", { code })).body.data).toEqual({ orders: 1, sales: 0 });

    expect(await balance()).toBe(750);
    const mine = (await testClient.get("/api/orders/my-orders", member.headers)).body.data;
    expect(mine.map((o) => o._id)).toEqual([order._id.toString()]);
    expect(await past()).toBeNull();
    expect((await post("confirm", { code })).status).toBe(400);
  });

  it("asks for matching details when the order has no email", async () => {
    await seedOrder();
    expect(await past()).toMatchObject({ step: "DETAILS", orders: 1, points: 750 });
    expect((await post("code", { name: "Marwan", governorate: "Giza" })).status).toBe(400);
    expect((await post("code", { name: "Samir", governorate: "Cairo" })).status).toBe(400);
    expect((await post("code")).status).toBe(400);
    expect(sendPastPurchaseCodeEmail).not.toHaveBeenCalled();

    expect((await post("code", { name: "marwan", governorate: "Cairo" })).status).toBe(200);
    expect(lastEmail().to).toBe(member.user.email);
    expect((await post("confirm", { code: lastEmail().code })).status).toBe(200);
    expect(await balance()).toBe(750);
  });

  it("adds a shop sale in the member's name with one tap, and no other", async () => {
    await seedSale();
    await seedSale({ fullName: "Samir Adel", email: "samir@mail.com" });
    await seedSale({ fullName: "Walk-in Customer" });
    await seedSale({}, { paymentStatus: "PENDING" });

    expect(await past()).toEqual({ step: "TAP", orders: 0, sales: 1, email: null, codeSent: false, points: 500 });
    expect((await post("claim")).body.data).toEqual({ orders: 0, sales: 1 });
    expect(await balance()).toBe(500);

    // Another name: no points shown, and only that customer's inbox can confirm it.
    expect(await past()).toEqual({ step: "EMAIL", orders: 0, sales: 1, email: "s•••@mail.com", codeSent: false, points: null });
    expect((await post("claim")).status).toBe(400);
  });

  it("ignores other numbers, cancelled orders and orders that have an owner", async () => {
    await seedOrder({ status: "CANCELLED" });
    await seedOrder({ user: (await signUp({ address: { phone: mobile() } })).user._id, isGuest: false });
    expect(await past()).toBeNull();

    await seedOrder();
    expect(await past(await signUp({ address: { phone: mobile() } }))).toBeNull();
  });

  it("stops after five wrong codes, and when the code expires", async () => {
    await seedOrder({ customerEmail: "a@mail.com" });
    await post("code");
    const { code } = lastEmail();
    for (let i = 0; i < 5; i += 1) await post("confirm", { code: "wrong" });
    expect((await post("confirm", { code })).status).toBe(400);
    expect((await past()).codeSent).toBe(false);

    await post("code");
    await User.updateOne({ _id: member.user._id }, { $set: { "pastPurchaseCode.expiresAt": new Date(0) } });
    expect((await post("confirm", { code: lastEmail().code })).status).toBe(400);
    expect(await balance()).toBe(0);
  });

  it("gives an order to only one of two accounts with the same number", async () => {
    await seedOrder({ customerEmail: "a@mail.com" });
    const other = await signUp();
    await post("code");
    const mine = lastEmail().code;
    await post("code", {}, other);
    const theirs = lastEmail().code;
    await post("confirm", { code: mine });
    expect((await post("confirm", { code: theirs }, other)).body.data.orders).toBe(0);
    expect([await balance(), await balance(other)]).toEqual([750, 0]);
  });

  it("lets an admin credit a referral, but never for the member's own order", async () => {
    const admin = await getAdminAuth();
    const friend = await signUp({ full_name: "Moody", address: { phone: mobile() } });
    const order = await seedOrder({ customerEmail: "a@mail.com" });
    const refer = (email, headers = admin.headers) =>
      testClient.put(`/api/admin/orders/${order._id}/referrer`, { email }, headers);

    expect((await refer(friend.user.email, member.headers)).status).toBe(403);
    expect((await refer("nobody@scnt.eg")).status).toBe(404);
    expect((await refer(member.user.email)).status).toBe(400); // same phone as the order

    expect((await refer(friend.user.email)).status).toBe(200);
    expect(await balance(friend)).toBe(0);
    await testClient.put(`/api/admin/orders/${order._id}/status`, { status: "DELIVERED" }, admin.headers);
    expect(await balance(friend)).toBe(400);
    expect((await refer("")).status).toBe(200);
    expect(await balance(friend)).toBe(0);

    // A referral they made to themselves as a guest is dropped when the order becomes theirs.
    await Order.updateOne({ _id: order._id }, { referredBy: member.user._id, referralPoints: 400 });
    await post("code");
    await post("confirm", { code: lastEmail().code });
    expect(await balance()).toBe(750);
  });
});
