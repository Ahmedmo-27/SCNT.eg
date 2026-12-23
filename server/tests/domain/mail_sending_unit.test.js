describe("mailbox options on sendEmail", () => {
  let fetchMock;
  let service;

  beforeAll(() => {
    fetchMock = jest.spyOn(global, "fetch");
    const env = {
      ...require("../../src/config/env"),
      brevoApiKey: "x",
      ordersEmail: "orders@shop.com",
      supportEmail: "support@shop.com",
    };
    jest.isolateModules(() => {
      jest.doMock("../../src/config/env", () => env);
      service = require("../../src/services/emailService");
    });
  });

  it("passes recipients, reply address, files and headers to Brevo and returns the message id", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ messageId: "<1@relay>" }) });
    const options = { cc: [{ email: "c@x.com" }], bcc: [{ email: "d@x.com" }], headers: { References: "<0@x>" } };
    const result = await service.sendEmail({
      ...options,
      to: [{ email: "a@x.com" }, { email: "b@x.com" }],
      replyTo: "orders@shop.com",
      attachments: [{ name: "a.pdf", content: "eA==" }],
      subject: "s",
      text: "t",
      html: "h",
    });
    expect(result).toEqual({ sent: true, messageId: "<1@relay>" });
    expect(JSON.parse(fetchMock.mock.lastCall[1].body)).toMatchObject({
      ...options,
      to: [{ email: "a@x.com" }, { email: "b@x.com" }],
      replyTo: { email: "orders@shop.com" },
      attachment: [{ name: "a.pdf", content: "eA==" }],
    });
  });

  it("counts an accepted email as sent even when the answer cannot be read", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => JSON.parse("oops") });
    expect((await service.sendEmail({ to: "a@x.com" })).sent).toBe(true);
  });

  it("lists only active senders on the store's domain", async () => {
    const senders = [
      { name: "Support", email: "Support@shop.com", active: true },
      { name: "Old", email: "old@shop.com", active: false },
      { name: "Other", email: "me@notshop.com", active: true },
    ];
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ senders }) });
    expect(await service.listSenders()).toEqual([{ name: "Support", email: "support@shop.com" }]);
  });
});
