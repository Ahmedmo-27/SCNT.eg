const ApiError = require("../utils/ApiError");

// Cloudflare sets this header itself, unlike X-Forwarded-For, which a visitor can fill in.
const clientIp = (req) => req.headers["cf-connecting-ip"] || req.ip || "unknown";
const bodyEmail = (req) => String(req.body?.email || "").trim().toLowerCase();

/** shortcut: counts live in this process, move them to Redis when running more than one web dyno. */
const rateLimit = ({ max, windowMs, key = clientIp }) => {
  const hits = new Map();
  return (req, _res, next) => {
    const id = key(req);
    if (!id) return next();
    const now = Date.now();
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }
    let entry = hits.get(id);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(id, entry);
    }
    entry.count += 1;
    next(entry.count > max ? new ApiError(429, "Too many attempts. Please wait a few minutes and try again.") : undefined);
  };
};

module.exports = { rateLimit, bodyEmail };
