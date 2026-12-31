const testClient = require("../helpers/testClient");
const { getAdminAuth, getUserAuth } = require("../helpers/authHelper");
const env = require("../../src/config/env");
const emailService = require("../../src/services/emailService");
const mailboxService = require("../../src/services/mailboxService");
const MailMessage = require("../../src/models/MailMessage");
const OfflineSale = require("../../src/models/OfflineSale");
const Order = require("../../src/models/Order");
const User = require("../../src/models/User");

describe("Admin mailbox", () => {
  const run = `${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
  const customer = `buyer.${run}@example.com`;
  const originalSecret = env.mailWebhookSecret;
  let admin;
  let member;
  let sequence = 0;

  const rawEmail = ({ subject = `Hello ${run}`, headers = [], messageId = `<${++sequence}.${run}@example.com>`, body } = {}) =>
    [
      ...headers,
      `From: Mona <${customer}>`,
      "To: support@scnt-eg.me",
      `Subject: ${subject}`,
      "Date: Tue, 01 Dec 2026 10:00:00 +0000",
      `Message-ID: ${messageId}`,
      ...(body || ["Content-Type: text/plain; charset=utf-8", "", "Where is my order?"]),
    ].join("\r\n");

  const deliver = (raw, { to = "support@scnt-eg.me", secret = "test-secret" } = {}) =>
    testClient.post("/api/mail/inbound", raw, {
      "Content-Type": "message/rfc822",
      "x-mail-to": to,
      ...(secret ? { "x-mail-secret": secret } : {}),
    });
  const stored = async (raw, options) => MailMessage.findById((await deliver(raw, options)).body.data.id).lean();
  const api = (method, path, body) =>
    testClient.request({ method, path: `/api/admin/mailbox${path}`, body, headers: admin.headers });
  const newDraft = async (overrides) =>
    (
      await api("POST", "/drafts", {
        from: "support@scnt-eg.me",
        to: [customer],
        subject: `Draft ${run}`,
        text: "Hello <b>Mona</b>",
        ...overrides,
      })
    ).body.data.draft;
  const upload = (draftId, filename, content = "file content") =>
    testClient.post(`/api/admin/mailbox/drafts/${draftId}/attachments?filename=${encodeURIComponent(filename)}`, content, {
      ...admin.headers,
      "Content-Type": "application/octet-stream",
    });

  beforeAll(async () => {
    env.mailWebhookSecret = "test-secret";
    admin = await getAdminAuth({ email: `admin.mail.${run}@scnt.eg` });
    member = await getUserAuth({ email: `user.mail.${run}@scnt.eg` });
  });

  beforeEach(() => {
    emailService.listSenders = jest.fn(async () => [{ name: "SCNT.eg Support", email: "support@scnt-eg.me" }]);
    emailService.sendEmail = jest.fn(async () => ({ sent: true, messageId: `<out.${++sequence}.${run}@relay.example.com>` }));
  });

  afterAll(async () => {
    env.mailWebhookSecret = originalSecret;
    const threads = await MailMessage.distinct("threadId", { $or: [{ "from.email": customer }, { "to.email": customer }] });
    for (const threadId of threads) {
      await mailboxService.updateThread(threadId, { trashed: true });
      await mailboxService.deleteThread(threadId);
    }
    await User.deleteMany({ _id: { $in: [admin.user._id, member.user._id] } });
  });

  it("refuses incoming mail without the right secret", async () => {
    expect((await deliver(rawEmail(), { secret: "" })).status).toBe(401);
    expect((await deliver(rawEmail(), { secret: "wrong" })).status).toBe(401);
    env.mailWebhookSecret = "";
    expect((await deliver(rawEmail(), { secret: "" })).status).toBe(401);
    env.mailWebhookSecret = "test-secret";
  });

  it("is only for admins", async () => {
    expect((await testClient.get("/api/admin/mailbox/threads")).status).toBe(401);
    expect((await testClient.get("/api/admin/mailbox/threads", member.headers)).status).toBe(403);
  });

  it("stores a repeated delivery once and merges its recipients", async () => {
    const raw = rawEmail();
    const [first] = await Promise.all([deliver(raw), deliver(raw, { to: "orders@scnt-eg.me" }), deliver(raw)]);
    const message = await MailMessage.findById(first.body.data.id);
    expect([...message.deliveredTo].sort()).toEqual(["orders@scnt-eg.me", "support@scnt-eg.me"]);
    expect(await MailMessage.countDocuments({ messageId: message.messageId })).toBe(1);
  });

  it("trusts only Cloudflare's own DMARC result", async () => {
    const check = async (...headers) => (await stored(rawEmail({ headers }))).senderVerified;
    const pass = "Authentication-Results: mx.cloudflare.net; dkim=pass header.d=example.com; dmarc=pass header.from=example.com";
    const fail = "Authentication-Results: mx.cloudflare.net; dmarc=fail header.from=example.com";
    expect(await check(pass)).toBe(true);
    expect(await check(fail, pass)).toBe(false);
    expect(await check("Authentication-Results: evil.example; dmarc=pass")).toBe(false);
    expect(await check('Authentication-Results: mx.cloudflare.net; spf=none smtp.mailfrom="; dmarc=pass "@x.com; dmarc=fail')).toBe(false);
    expect(await check()).toBe(false);
  });

  it("keeps replies in their conversation and unrelated mail apart", async () => {
    const first = await stored(rawEmail({ subject: `Order ${run}` }));
    const draft = await newDraft({ replyTo: first._id, subject: `Re: Order ${run}` });
    const sent = (await api("POST", `/drafts/${draft._id}/send`)).body.data;
    expect(sent.threadId).toBe(first.threadId);
    expect(emailService.sendEmail.mock.lastCall[0].headers["In-Reply-To"]).toBe(first.messageId);

    const byHeader = await stored(rawEmail({ subject: "Changed", headers: [`In-Reply-To: ${sent.messageId}`] }));
    const bySubject = await stored(rawEmail({ subject: `RE: Order ${run}` }));
    const unrelated = await stored(rawEmail({ subject: `Order ${run}` }));
    expect(byHeader.threadId).toBe(first.threadId);
    expect(bySubject.threadId).toBe(first.threadId);
    expect(unrelated.threadId).not.toBe(first.threadId);
  });

  it("lists, searches, archives, trashes and deletes conversations", async () => {
    const subject = `Folders (${run})`;
    const { threadId } = await stored(rawEmail({ subject }));
    const inFolder = async (folder) =>
      (await api("GET", `/threads?folder=${folder}&q=${encodeURIComponent(subject)}`)).body.data.threads.map(({ _id }) => _id);

    expect(await inFolder("inbox")).toEqual([threadId]);
    expect((await api("DELETE", `/threads/${threadId}`)).status).toBe(400);
    await api("PATCH", `/threads/${threadId}`, { archived: true });
    expect(await inFolder("inbox")).toEqual([]);
    expect(await inFolder("archive")).toEqual([threadId]);
    await api("PATCH", `/threads/${threadId}`, { trashed: true });
    expect(await inFolder("trash")).toEqual([threadId]);
    expect((await api("DELETE", `/threads/${threadId}`)).status).toBe(200);
    expect((await api("GET", `/threads/${threadId}`)).status).toBe(404);
    expect((await api("GET", "/threads?folder=constructor")).status).toBe(400);
  });

  it("sends once when two requests race, with escaped text and replies to the sender", async () => {
    const draft = await newDraft();
    const results = await Promise.all([1, 2].map(() => api("POST", `/drafts/${draft._id}/send`)));
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(emailService.sendEmail).toHaveBeenCalledTimes(1);
    const mail = emailService.sendEmail.mock.lastCall[0];
    expect(mail.replyTo).toBe("support@scnt-eg.me");
    expect(mail.html).toContain("Hello &lt;b&gt;Mona&lt;/b&gt;");
    expect((await api("PUT", `/drafts/${draft._id}`, {})).status).toBe(409);
  });

  it("returns a rejected email to drafts, but not one that may have been sent", async () => {
    const draft = await newDraft();
    const send = () => api("POST", `/drafts/${draft._id}/send`);
    const key = () => emailService.sendEmail.mock.lastCall[0].headers.IdempotencyKey;

    emailService.sendEmail.mockRejectedValueOnce(Object.assign(new Error("rejected"), { brevoStatus: 400 }));
    expect((await send()).status).toBe(502);
    expect((await MailMessage.findById(draft._id)).status).toBe("draft");
    const rejectedKey = key();

    emailService.sendEmail.mockRejectedValueOnce(new Error("timeout"));
    expect((await send()).status).toBe(504);
    const unclearKey = key();
    expect(unclearKey).not.toBe(rejectedKey);
    expect((await MailMessage.findById(draft._id)).status).toBe("sending");
    expect((await send()).status).toBe(409);

    await MailMessage.updateOne({ _id: draft._id }, { sendAttemptAt: new Date(0) });
    expect((await send()).status).toBe(200);
    expect(key()).toBe(unclearKey);
  });

  it("rejects unlisted senders and bad recipients", async () => {
    for (const overrides of [{ from: "ceo@other.com" }, { to: [] }, { to: ["not-an-email"] }, { text: " " }]) {
      const draft = await newDraft(overrides);
      expect((await api("POST", `/drafts/${draft._id}/send`)).status).toBe(400);
      expect((await MailMessage.findById(draft._id)).status).toBe("draft");
      await mailboxService.deleteDraft(draft._id);
    }
    expect(emailService.sendEmail).not.toHaveBeenCalled();
  });

  it("sends, forwards and downloads attachments, and refuses types Brevo cannot send", async () => {
    const draft = await newDraft();
    expect((await upload(draft._id, "photo.webp")).status).toBe(400);
    expect((await upload(draft._id, "فاتورة.pdf")).status).toBe(201);
    await api("POST", `/drafts/${draft._id}/send`);
    expect(emailService.sendEmail.mock.lastCall[0].attachments).toEqual([
      { name: "فاتورة.pdf", content: Buffer.from("file content").toString("base64") },
    ]);

    const part = (type, name, content) => [
      "--b", `Content-Type: ${type}; name="${name}"`, `Content-Disposition: attachment; filename="${name}"`, "", content,
    ];
    const received = await stored(
      rawEmail({
        body: [
          'Content-Type: multipart/mixed; boundary="b"', "",
          "--b", "Content-Type: text/html", "", "<style>x{}</style><p>See <b>files</b></p>",
          ...part("text/html", "page.html", "<script>alert(1)</script>"),
          ...part("image/webp", "bottle.webp", "webp"),
          "--b--",
        ],
      })
    );
    expect(received.text).toBe("See files");

    const file = received.attachments[0];
    const download = await api("GET", `/attachments/${file._id}`);
    expect(download.text).toContain("alert(1)");
    expect(download.headers["content-type"]).toBe("application/octet-stream");
    expect(download.headers["content-disposition"]).toMatch(/^attachment/);

    const forwarded = await api("POST", "/drafts", { forwardOf: received._id, from: "support@scnt-eg.me", to: [customer], text: "Fwd" });
    expect(forwarded.body.data.draft.attachments.map(({ filename }) => filename)).toEqual(["page.html"]);
    expect(forwarded.body.data.skippedFiles).toEqual(["bottle.webp"]);
  });

  it("stores contact form requests, and verifies only a member's own email and order", async () => {
    const { user, headers } = member;
    const own = await Order.collection.insertOne({ user: user._id, total: 1, status: "PENDING", items: [], createdAt: new Date() });
    const ref = `SCNT-${String(own.insertedId).slice(-8).toUpperCase()}`;
    const text = `Request ${run}`;
    const send = (overrides, auth) =>
      testClient.post("/api/mail/requests", { topic: "damaged", name: "Mona", email: user.email, message: text, ...overrides }, auth);
    const latest = () => MailMessage.findOne({ text }).sort({ createdAt: -1 }).lean();
    try {
      expect((await send({ order: ref.replace("SCNT-", "#").toLowerCase() }, headers)).status).toBe(201);
      const request = await latest();
      expect(request).toMatchObject({ subject: `Damaged or wrong item - ${ref}`, direction: "in", read: false, senderVerified: true });
      expect(emailService.sendEmail.mock.lastCall[0].subject).toContain(ref);
      // The mailbox answers it like any email
      expect((await newDraft({ replyTo: request._id })).threadId).toBe(request.threadId);

      expect((await send({ order: "SCNT-00000000" }, headers)).status).toBe(201);
      expect((await latest()).senderVerified).toBe(false);
      expect((await send({ order: ref })).status).toBe(201);
      expect((await latest()).senderVerified).toBe(false);

      const email = customer;
      expect((await send({ email, topic: "constructor" })).status).toBe(400);
      expect((await send({ email, message: { $ne: "" } })).status).toBe(400);
      expect((await send({ email: "not-an-email" })).status).toBe(400);
      expect(await MailMessage.countDocuments({ text })).toBe(3);
    } finally {
      await MailMessage.deleteMany({ text });
      await Order.deleteOne({ _id: own.insertedId });
    }
  });

  it("finds a customer's account, guest and member orders, and offline sales", async () => {
    const { _id: user, email } = member.user;
    const at = new Date();
    const orders = await Order.collection.insertMany([
      { customerEmail: email.toUpperCase(), user: null, total: 100, status: "PENDING", items: [], createdAt: at },
      { customerEmail: "", user, total: 200, status: "PAID", items: [], createdAt: at },
      { customerEmail: `x${email}`, user: null, total: 300, status: "PAID", items: [], createdAt: at },
    ]);
    const sale = await OfflineSale.collection.insertOne({
      receiptNumber: `MAIL-${run}`, customer: { email }, user: null, total: 400, saleDate: at,
    });
    try {
      const { data } = (await api("GET", `/customer?email=${encodeURIComponent(email.toUpperCase())}`)).body;
      expect(data.user.email).toBe(email);
      expect(data.user.password).toBeUndefined();
      expect(data.orders.map(({ total }) => total).sort()).toEqual([100, 200]);
      expect(data.offlineSales.map(({ total }) => total)).toEqual([400]);
    } finally {
      await Order.deleteMany({ _id: { $in: Object.values(orders.insertedIds) } });
      await OfflineSale.deleteOne({ _id: sale.insertedId });
    }
  });
});
