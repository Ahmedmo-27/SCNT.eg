describe("new order notification email", () => {
  it("goes to the store inbox with escaped order details", async () => {
    const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue({ ok: true });
    const sentMail = (index) => JSON.parse(fetchMock.mock.calls[index][1].body);
    const env = require("../../src/config/env");
    Object.assign(env, {
      brevoApiKey: "x",
      ordersEmail: "store@example.com",
      marketingEmail: "hello@example.com",
      supportEmail: "support@example.com",
      siteBaseUrl: "https://shop.example.com",
      orderNotifyEmail: "owner@example.com",
    });

    let service;
    jest.isolateModules(() => {
      jest.doMock("../../src/config/env", () => env);
      service = require("../../src/services/emailService");
    });

    await service.sendNewOrderNotificationEmail({
      order: {
        _id: "665f00000000000012345678",
        customerPhone: "01012345678",
        subtotal: 500,
        shipping: 80,
        discount: 50,
        promoCode: "SAVE50",
        total: 530,
        createdAt: new Date(),
        address: { fullName: "A", phone: "01012345678", addressLine1: "1 Test Street", city: "Cairo" },
      },
      customerName: "<b>Mallory</b>",
      customerEmail: "buyer@example.com",
      items: [{ name: "Oud (100ml)", quantity: 1, unitPrice: 500, lineTotal: 500 }],
    });

    const mail = sentMail(0);
    expect(fetchMock.mock.calls[0][1].headers["api-key"]).toBe("x");
    expect(mail.to).toEqual([{ email: "owner@example.com" }]);
    expect(mail.sender).toEqual({ name: "SCNT.eg Orders", email: "store@example.com" });
    expect(mail.replyTo).toEqual({ email: "support@example.com" });
    expect(mail.subject).toMatch(/SCNT-12345678.*530/);
    expect(mail.textContent).toContain("Oud (100ml) x1");
    expect(mail.textContent).toContain("SAVE50");
    expect(mail.textContent).toContain("1 Test Street");
    expect(mail.htmlContent).toContain("&lt;b&gt;Mallory&lt;/b&gt;");
    expect(mail.htmlContent).not.toContain("<b>Mallory</b>");

    await service.sendPromotionalEmail({ to: "buyer@example.com", userId: "u1", subject: "Offer", contentHtml: "Hi" });
    const promo = sentMail(1);
    const url = promo.textContent.split("Unsubscribe: ")[1];
    expect(promo.sender).toEqual({ name: "House of SCNT", email: "hello@example.com" });
    expect(url).toMatch(/^https:\/\/shop\.example\.com\/api\/promotions\/unsubscribe\?u=u1&t=[0-9a-f]{64}$/);
    expect(promo.htmlContent).toContain(url.replace("&", "&amp;"));

    env.orderNotifyEmail = "";
    const result = await service.sendNewOrderNotificationEmail({ order: { _id: "1", address: {} }, items: [] });
    expect(result.sent).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockResolvedValueOnce({ ok: false, status: 401, text: async () => "Key not found" });
    await expect(service.sendEmail({ to: "a@example.com", subject: "s", text: "t", html: "h" })).rejects.toThrow(
      "401"
    );
  });
});
