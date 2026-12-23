const testClient = require("../helpers/testClient");
const { getAdminAuth, getUserAuth } = require("../helpers/authHelper");
const env = require("../../src/config/env");
const User = require("../../src/models/User");
const userRepository = require("../../src/repositories/userRepository");
const { buildUnsubscribeUrl } = require("../../src/utils/unsubscribe");

describe("Marketing unsubscribe", () => {
  let member;
  let path;

  const isInAudience = async () => {
    const users = await userRepository.findUsersForPromotion();
    return users.some((user) => user.id === member.user.id);
  };

  beforeAll(async () => {
    member = await getUserAuth({ email: `unsub.${Date.now()}@scnt.eg` });
    const url = new URL(buildUnsubscribeUrl(member.user.id));
    path = url.pathname + url.search;
  });

  afterAll(() => User.deleteOne({ _id: member.user._id }));

  it("rejects a forged link", async () => {
    const res = await testClient.post(path.replace(/t=.*/, `t=${"0".repeat(64)}`), {});
    expect(res.status).toBe(400);
    expect(await isInAudience()).toBe(true);
  });

  it("does not unsubscribe on GET, but does on POST", async () => {
    expect((await testClient.get(path)).status).toBe(200);
    expect(await isInAudience()).toBe(true);

    expect((await testClient.post(path, {})).status).toBe(200);
    expect(await isInAudience()).toBe(false);
  });

  it("refuses a broadcast above the recipient limit", async () => {
    const admin = await getAdminAuth({ email: `admin.unsub.${Date.now()}@scnt.eg` });
    const limit = env.marketingMaxRecipients;
    env.marketingMaxRecipients = 0;
    try {
      const res = await testClient.post(
        "/api/admin/mail/promotional",
        { subject: "Offer", contentHtml: "Hi" },
        admin.headers
      );
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Nothing was sent/);
    } finally {
      env.marketingMaxRecipients = limit;
      await User.deleteOne({ _id: admin.user._id });
    }
  });
});
