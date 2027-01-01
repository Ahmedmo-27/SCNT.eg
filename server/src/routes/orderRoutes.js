const express = require("express");
const orderController = require("../controllers/orderController");
const authMiddleware = require("../middleware/authMiddleware");
const guestOrMember = require("../middleware/guestOrMember");

const { rateLimit } = require("../middleware/rateLimit");

const router = express.Router();

router.post("/", rateLimit({ max: 30, windowMs: 60 * 60 * 1000 }), guestOrMember, orderController.createOrder);
router.get("/my-orders", authMiddleware, orderController.getMyOrders);

// Per account, and low, because the phone number on an account is not verified.
const HOUR = 60 * 60 * 1000;
const perMember = (max) => rateLimit({ max, windowMs: HOUR, key: (req) => req.user.userId });
router.get("/past", authMiddleware, perMember(60), orderController.getPastPurchases);
router.post("/past/claim", authMiddleware, perMember(20), orderController.claimPastSales);
router.post("/past/code", authMiddleware, perMember(5), orderController.sendPastPurchaseCode);
router.post("/past/confirm", authMiddleware, perMember(30), orderController.confirmPastPurchases);

router.post("/:id/cancel", authMiddleware, orderController.cancelOrder);
router.get("/:id", guestOrMember, orderController.getOrderById);

module.exports = router;
