const crypto = require("crypto");
const env = require("../config/env");

const sign = (userId) =>
  crypto.createHmac("sha256", env.jwtSecret).update(`unsubscribe:${userId}`).digest("hex");

const buildUnsubscribeUrl = (userId) => {
  const baseUrl = (env.siteBaseUrl || "https://www.scnt-eg.me").replace(/\/+$/, "");
  return `${baseUrl}/api/promotions/unsubscribe?u=${userId}&t=${sign(userId)}`;
};

const isValidUnsubscribeToken = (userId, token) => {
  const expected = Buffer.from(sign(userId));
  const received = Buffer.from(String(token || ""));
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
};

module.exports = { buildUnsubscribeUrl, isValidUnsubscribeToken };
