const { rateLimit, bodyEmail } = require("../../src/middleware/rateLimit");
const { normalizeEgyptMobile } = require("../../src/utils/phone");

describe("Rate limits and phone numbers", () => {
  const call = (limiter, req) => {
    let error = null;
    limiter({ headers: {}, body: {}, ...req }, {}, (e) => (error = e || null));
    return error?.statusCode || 200;
  };

  it("blocks only the address that goes over, and lets it back in after the window", () => {
    const now = jest.spyOn(Date, "now").mockReturnValue(1000);
    const limiter = rateLimit({ max: 2, windowMs: 100 });
    const from = (ip) => call(limiter, { headers: { "cf-connecting-ip": ip } });
    expect([from("a"), from("a"), from("a"), from("b")]).toEqual([200, 200, 429, 200]);
    now.mockReturnValue(1100);
    expect(from("a")).toBe(200);
    now.mockRestore();
  });

  it("counts one email across addresses, whatever its capitals", () => {
    const limiter = rateLimit({ max: 1, windowMs: 100000, key: bodyEmail });
    expect(call(limiter, { body: { email: "A@x.com" } })).toBe(200);
    expect(call(limiter, { body: { email: " a@X.com" } })).toBe(429);
    expect(call(limiter, {})).toBe(200);
  });

  it.each([
    ["01012345678", "01012345678"],
    ["+20 101 234 5678", "01012345678"],
    ["00201012345678", "01012345678"],
    ["1012345678", "01012345678"],
    ["۰۱۰۱۲۳۴۵۶۷۸", "01012345678"],
    ["0223456789", ""],
    ["0101234567", ""],
    ["", ""],
  ])("reads %s as %s", (typed, expected) => expect(normalizeEgyptMobile(typed)).toBe(expected));
});
