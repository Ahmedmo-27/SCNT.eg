const express = require("express");
const promotionController = require("../controllers/promotionController");

const router = express.Router();

router.get("/active", promotionController.getActivePromotion);
router.post("/claim", promotionController.claimPromotion);
router.get("/unsubscribe", promotionController.showUnsubscribePage);
router.post("/unsubscribe", promotionController.unsubscribe);

module.exports = router;
