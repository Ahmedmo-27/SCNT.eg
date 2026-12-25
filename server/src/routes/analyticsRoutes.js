const express = require("express");
const analyticsController = require("../controllers/analyticsController");
const optionalAuthMiddleware = require("../middleware/optionalAuthMiddleware");
const { rateLimit } = require("../middleware/rateLimit");

const router = express.Router();

// Mobile customers often share one IP address, so this is generous.
router.post("/visit", rateLimit({ max: 600, windowMs: 5 * 60 * 1000 }), optionalAuthMiddleware, analyticsController.trackVisit);

module.exports = router;
