const express = require("express");
const productController = require("../controllers/productController");
const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");
const { rateLimit } = require("../middleware/rateLimit");

const router = express.Router();

router.get("/", productController.getProducts);
router.get("/search", productController.getProducts);
router.get("/:slug", productController.getProductBySlug);
router.post("/", authMiddleware, adminMiddleware, productController.createProduct);
router.put("/:id", authMiddleware, adminMiddleware, productController.updateProduct);
router.put("/:id/review", rateLimit({ max: 20, windowMs: 60 * 60 * 1000 }), productController.submitReview);
router.delete("/:id", authMiddleware, adminMiddleware, productController.deleteProduct);

module.exports = router;
