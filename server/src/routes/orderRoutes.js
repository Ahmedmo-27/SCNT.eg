const express = require("express");
const orderController = require("../controllers/orderController");
const authMiddleware = require("../middleware/authMiddleware");
const guestOrMember = require("../middleware/guestOrMember");

const { rateLimit } = require("../middleware/rateLimit");

const router = express.Router();

router.post("/", rateLimit({ max: 30, windowMs: 60 * 60 * 1000 }), guestOrMember, orderController.createOrder);
router.get("/my-orders", authMiddleware, orderController.getMyOrders);
router.post("/:id/cancel", authMiddleware, orderController.cancelOrder);
router.get("/:id", guestOrMember, orderController.getOrderById);

module.exports = router;
