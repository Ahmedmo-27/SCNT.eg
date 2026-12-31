const authMiddleware = require("./authMiddleware");

// Guests send no token. An expired one is still refused, so a member never loses points to a guest order.
module.exports = (req, res, next) => (req.headers.authorization ? authMiddleware(req, res, next) : next());
