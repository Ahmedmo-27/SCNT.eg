const express = require("express");
const promotionController = require("../controllers/promotionController");

const { rateLimit, bodyEmail } = require("../middleware/rateLimit");

const router = express.Router();
const HOUR = 60 * 60 * 1000;

router.get("/active", promotionController.getActivePromotion);
router.post(
  "/claim",
  rateLimit({ max: 30, windowMs: HOUR }),
  rateLimit({ max: 5, windowMs: HOUR, key: bodyEmail }),
  promotionController.claimPromotion
);
router.get("/unsubscribe", promotionController.showUnsubscribePage);
router.post("/unsubscribe", promotionController.unsubscribe);

module.exports = router;
