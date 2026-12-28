const { parseDevice } = require("../../src/utils/userAgentParser");

describe("parseDevice", () => {
  test.each([
    [
      "Android phone in Instagram's browser, which names Android twice",
      "Mozilla/5.0 (Linux; Android 16; motorola edge 50 fusion; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/159.0.8154.111 Mobile Safari/537.36 Instagram 460.0.0.45.74 Android (36/16; 400dpi; 1080x2400; motorola)",
      "mobile",
    ],
    [
      "Android phone in Chrome",
      "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
      "mobile",
    ],
    [
      "Android tablet in Chrome",
      "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
      "tablet",
    ],
  ])("%s", (_name, userAgent, expected) => {
    expect(parseDevice(userAgent)).toBe(expected);
  });
});
