describe("email senders", () => {
  it("sends each email from the team it belongs to", async () => {
    const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue({ ok: true });
    const env = {
      ...require("../../src/config/env"),
      brevoApiKey: "x",
      ordersEmail: "orders@example.com",
      supportEmail: "support@example.com",
      marketingEmail: "hello@example.com",
    };
    let service;
    jest.isolateModules(() => {
      jest.doMock("../../src/config/env", () => env);
      service = require("../../src/services/emailService");
    });

    const to = "buyer@example.com";
    const support = { name: "SCNT.eg Support", email: "support@example.com" };
    const orders = { name: "SCNT.eg Orders", email: "orders@example.com" };
    const marketing = { name: "House of SCNT", email: "hello@example.com" };
    const cases = [
      ["sendVerificationEmail", { to, token: "t" }, support],
      ["sendPasswordResetEmail", { to, token: "t", expiresInMinutes: 60 }, support],
      ["sendOrderConfirmationEmail", { to, orderNumber: "1", items: [] }, orders],
      ["sendOrderStatusEmail", { to, orderNumber: "1", status: "SHIPPED" }, orders],
      ["sendAbandonedCartRecoveryEmail", { to, items: [] }, marketing],
      ["sendPromotionDiscountEmail", { to, promoCode: "SAVE", campaign: { discountType: "PERCENTAGE", discountValue: 10 } }, marketing],
      ["sendPromotionalEmail", { to, userId: "u1", contentHtml: "Hi" }, marketing],
    ];

    for (const [name, payload, sender] of cases) {
      await service[name](payload);
      const mail = JSON.parse(fetchMock.mock.lastCall[1].body);
      expect([name, mail.sender]).toEqual([name, sender]);
      expect(mail.htmlContent).toContain(`Sent by the ${sender.name} team.`);
      expect(mail.textContent).toContain(`Sent by the ${sender.name} team.`);
    }
  });
});
