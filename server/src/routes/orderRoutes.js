const express = require("express");
const orderController = require("../controllers/orderController");
const authMiddleware = require("../middleware/authMiddleware");
const optionalAuthMiddleware = require("../middleware/optionalAuthMiddleware");

const { rateLimit } = require("../middleware/rateLimit");

const router = express.Router();

// Guests send no token. An expired one is still refused, so a member never loses points to a guest order.
const guestOrMember = (req, res, next) => (req.headers.authorization ? authMiddleware(req, res, next) : next());

router.post("/", rateLimit({ max: 30, windowMs: 60 * 60 * 1000 }), guestOrMember, orderController.createOrder);
router.get("/my-orders", authMiddleware, orderController.getMyOrders);
router.post("/:id/cancel", authMiddleware, orderController.cancelOrder);
router.get("/:id", optionalAuthMiddleware, orderController.getOrderById);

module.exports = router;
