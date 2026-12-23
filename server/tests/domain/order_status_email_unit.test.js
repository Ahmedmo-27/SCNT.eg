describe("order status email", () => {
  let fetchMock;
  let sendOrderStatusEmail;

  beforeAll(() => {
    fetchMock = jest.spyOn(global, "fetch").mockResolvedValue({ ok: true });
    const env = { ...require("../../src/config/env"), brevoApiKey: "x", ordersEmail: "a@b.c" };
    jest.isolateModules(() => {
      jest.doMock("../../src/config/env", () => env);
      ({ sendOrderStatusEmail } = require("../../src/services/emailService"));
    });
  });

  const send = async (status) => {
    await sendOrderStatusEmail({
      to: "buyer@example.com",
      customerName: "Mona",
      orderNumber: "665f00000000000012345678",
      status,
      expectedDelivery: new Date("2030-01-15"),
      note: "<b>Call first</b>",
    });
    return JSON.parse(fetchMock.mock.lastCall[1].body);
  };

  it("includes the delivery date and the escaped note when shipped", async () => {
    const mail = await send("SHIPPED");
    expect(mail.to).toEqual([{ email: "buyer@example.com" }]);
    expect(mail.subject).toBe("Your order is on its way - SCNT-12345678");
    expect(mail.textContent).toMatch(/Expected delivery: .*15.*2030/);
    expect(mail.htmlContent).toContain("&lt;b&gt;Call first&lt;/b&gt;");
    expect(mail.htmlContent).not.toContain("<b>Call first</b>");
  });

  it("drops the expected date once delivered", async () => {
    const mail = await send("DELIVERED");
    expect(mail.subject).toMatch(/has been delivered/);
    expect(mail.textContent).not.toContain("Expected delivery");
  });
});
