const crypto = require("node:crypto");
const testClient = require("../helpers/testClient");
const { getUserAuth } = require("../helpers/authHelper");
const User = require("../../src/models/User");
const { signToken } = require("../../src/utils/jwt");
const { sendPasswordResetEmail } = require("../../src/services/emailService");

describe("Auth Domain Test Suite", () => {
  const timestamp = Date.now();
  const testUserEmail = `auth.test.${timestamp}@scnt.eg`;
  const testPassword = "ValidPassword123!";
  let authToken;
  let registeredUserId;

  afterAll(async () => {
    // Cleanup users created during this test
    await User.deleteMany({ email: { $regex: /auth\.test\./ } });
  });

  describe("User Registration (POST /api/auth/register)", () => {
    it("successfully registers a new user account with complete details", async () => {
      const payload = {
        full_name: "Test Auth User",
        email: testUserEmail,
        password: testPassword,
        address: {
          fullName: "Test Auth User",
          phone: "01012345678",
          city: "Cairo",
          addressLine1: "123 Nile Street",
          addressLine2: "Apt 4B",
          postalCode: "11511",
        },
      };

      const res = await testClient.post("/api/auth/register", payload);

      expect(res.status).toBe(201);
      expect(res.body).toBeDefined();
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("User registered successfully");
      expect(res.body.data).toBeDefined();
      expect(res.body.data.token).toBeDefined();
      expect(typeof res.body.data.token).toBe("string");

      const user = res.body.data.user;
      expect(user).toBeDefined();
      expect(user.id).toBeDefined();
      expect(user.email).toBe(testUserEmail.toLowerCase());
      expect(user.full_name).toBe("Test Auth User");
      expect(user.role).toBe("user");
      expect(user.isEmailVerified).toBe(false);
      expect(user.password).toBeUndefined(); // Security: password omitted
      expect(user.address).toBeDefined();
      expect(user.address.city).toBe("Cairo");

      authToken = res.body.data.token;
      registeredUserId = user.id;
    });
  });

  describe("User Login (POST /api/auth/login)", () => {
    it("successfully authenticates registered user and issues JWT token", async () => {
      const res = await testClient.post("/api/auth/login", {
        email: testUserEmail,
        password: testPassword,
      });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("Login successful");
      expect(res.body.data.token).toBeDefined();
      expect(res.body.data.user.email).toBe(testUserEmail.toLowerCase());
      expect(res.body.data.user.full_name).toBe("Test Auth User");
      expect(res.body.data.user.password).toBeUndefined();

      // Store fresh token
      authToken = res.body.data.token;
    });
  });

  describe("Profile Retrieval (GET /api/auth/me)", () => {
    it("retrieves current authenticated user profile", async () => {
      const res = await testClient.get("/api/auth/me", {
        Authorization: `Bearer ${authToken}`,
      });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("Profile retrieved");
      expect(res.body.data.id).toBe(registeredUserId);
      expect(res.body.data.email).toBe(testUserEmail.toLowerCase());
      expect(res.body.data.full_name).toBe("Test Auth User");
      expect(res.body.data.password).toBeUndefined();
    });
  });

  describe("Profile Update (PATCH /api/auth/me)", () => {
    it("updates full name and shipping address details", async () => {
      const updatePayload = {
        full_name: "Updated Auth User",
        address: {
          fullName: "Updated Auth User",
          phone: "01099998888",
          city: "Giza",
          addressLine1: "456 Pyramids Road",
          postalCode: "12345",
        },
      };

      const res = await testClient.patch("/api/auth/me", updatePayload, {
        Authorization: `Bearer ${authToken}`,
      });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("Profile updated");
      expect(res.body.data.full_name).toBe("Updated Auth User");
      expect(res.body.data.address.city).toBe("Giza");
      expect(res.body.data.address.phone).toBe("01099998888");

      // Verify persistence via GET /api/auth/me
      const verifyRes = await testClient.get("/api/auth/me", {
        Authorization: `Bearer ${authToken}`,
      });
      expect(verifyRes.body.data.full_name).toBe("Updated Auth User");
      expect(verifyRes.body.data.address.city).toBe("Giza");
    });
  });

  describe("Email Verification (POST /api/auth/verify-email)", () => {
    it("verifies user email address using SHA-256 verification token", async () => {
      // Generate a raw verification token and hash it into the user document
      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

      await User.findByIdAndUpdate(registeredUserId, {
        isEmailVerified: false,
        emailVerificationToken: tokenHash,
        emailVerificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });

      const res = await testClient.post("/api/auth/verify-email", { token: rawToken });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("Email verified successfully");
      expect(res.body.data.isEmailVerified).toBe(true);

      // Verify database state directly
      const updatedUser = await User.findById(registeredUserId);
      expect(updatedUser.isEmailVerified).toBe(true);
      expect(updatedUser.emailVerificationToken).toBeNull();
    });

    it("allows requesting a new verification email via POST /api/auth/resend-verification-email", async () => {
      // Set email to unverified first
      await User.findByIdAndUpdate(registeredUserId, { isEmailVerified: false });

      const res = await testClient.post(
        "/api/auth/resend-verification-email",
        {},
        { Authorization: `Bearer ${authToken}` }
      );

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("Verification email sent");
      expect(res.body.data.sent).toBe(true);
    });
  });

  describe("Password Change (POST /api/auth/change-password)", () => {
    const newPassword = "ChangedPassword456!";
    const bearer = (token) => ({ Authorization: `Bearer ${token}` });
    const me = (token) => testClient.get("/api/auth/me", bearer(token));
    let email, session;
    const change = (currentPassword, next = newPassword) =>
      testClient.post("/api/auth/change-password", { currentPassword, newPassword: next }, bearer(session));

    beforeAll(async () => {
      email = `auth.test.change.${timestamp}@scnt.eg`;
      const { body } = await testClient.post("/api/auth/register", { full_name: "Password Change", email, password: testPassword });
      // Opened a minute ago, so the whole-second comparison cannot decide the result
      session = signToken({ userId: body.data.user.id, role: "user", iat: Math.floor(Date.now() / 1000) - 60 });
    });

    it("needs a session", async () => {
      expect((await testClient.post("/api/auth/change-password", { newPassword })).status).toBe(401);
    });

    it("rejects a wrong password or bad input with 400 and keeps the customer signed in", async () => {
      expect((await change("WrongPassword123!")).status).toBe(400);
      expect((await change({ $ne: null })).status).toBe(400);
      expect((await change(testPassword, "short")).status).toBe(400);
      expect((await me(session)).status).toBe(200);
    });

    it("changes the password, signs out other sessions and cancels a waiting reset link", async () => {
      await testClient.post("/api/auth/forgot-password", { email });
      const resetToken = sendPasswordResetEmail.mock.lastCall[0].token;

      const res = await change(testPassword);
      expect(res.status).toBe(200);
      expect((await me(session)).status).toBe(401);
      expect((await me(res.body.data.token)).status).toBe(200);

      const reset = await testClient.post("/api/auth/reset-password", { token: resetToken, password: "FromOldLink789!" });
      expect(reset.status).toBe(400);
      expect((await testClient.post("/api/auth/login", { email, password: testPassword })).status).toBe(401);
      expect((await testClient.post("/api/auth/login", { email, password: newPassword })).status).toBe(200);
    });
  });

  describe("Password Reset (POST /api/auth/forgot-password, /reset-password)", () => {
    const newPassword = "BrandNewPassword456!";
    const forgot = (email) => testClient.post("/api/auth/forgot-password", { email });
    const reset = (token, password) => testClient.post("/api/auth/reset-password", { token, password });
    const login = (password) =>
      testClient.post("/api/auth/login", { email: testUserEmail, password });
    const lastToken = () => sendPasswordResetEmail.mock.lastCall[0].token;

    beforeEach(() => sendPasswordResetEmail.mockClear());

    it("answers the same for unknown emails, and sends nothing", async () => {
      const unknown = await forgot(`auth.test.nobody.${timestamp}@scnt.eg`);
      expect(unknown.status).toBe(200);
      expect(sendPasswordResetEmail).not.toHaveBeenCalled();

      const known = await forgot(` ${testUserEmail.toUpperCase()} `);
      expect(known.status).toBe(200);
      expect(known.body).toEqual(unknown.body);
      expect(sendPasswordResetEmail).toHaveBeenCalledTimes(1);
      expect(sendPasswordResetEmail.mock.lastCall[0].to).toBe(testUserEmail);
    });

    it("does not email the same account again during the cooldown", async () => {
      expect((await forgot(testUserEmail)).status).toBe(200);
      expect(sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it("lets the customer retry at once when the email could not be sent", async () => {
      await User.updateOne({ _id: registeredUserId }, { passwordResetExpiresAt: null });
      sendPasswordResetEmail.mockResolvedValueOnce({ sent: false, reason: "SMTP down" });
      await forgot(testUserEmail);
      for (let i = 0; i < 50; i++) {
        if (!(await User.findById(registeredUserId)).passwordResetExpiresAt) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      await forgot(testUserEmail);
      expect(sendPasswordResetEmail).toHaveBeenCalledTimes(2);
    });

    it("rejects bad input and expired links without changing the password", async () => {
      expect((await forgot({ $gt: "" })).status).toBe(400);
      expect((await reset({ $ne: null }, newPassword)).status).toBe(400);

      await User.updateOne({ _id: registeredUserId }, { passwordResetExpiresAt: null });
      await forgot(testUserEmail);
      expect((await reset(lastToken(), "short")).status).toBe(400);

      await User.updateOne({ _id: registeredUserId }, { passwordResetExpiresAt: new Date(Date.now() - 1000) });
      expect((await reset(lastToken(), newPassword)).status).toBe(400);
      expect((await login(testPassword)).status).toBe(200);
    });

    it("changes the password once and signs out older sessions", async () => {
      const oldSession = { Authorization: `Bearer ${authToken}` };
      await forgot(testUserEmail);
      const token = lastToken();
      expect((await User.findById(registeredUserId)).passwordResetToken).not.toBe(token);

      expect((await reset(token, newPassword)).status).toBe(200);
      expect((await reset(token, "AnotherPassword789!")).status).toBe(400);

      expect((await login(testPassword)).status).toBe(401);
      const fresh = await login(newPassword);
      expect(fresh.status).toBe(200);
      expect((await testClient.get("/api/auth/me", oldSession)).status).toBe(401);
      expect(
        (await testClient.get("/api/auth/me", { Authorization: `Bearer ${fresh.body.data.token}` })).status
      ).toBe(200);
    });
  });
});
