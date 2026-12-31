const express = require("express");
const authController = require("../controllers/authController");
const authMiddleware = require("../middleware/authMiddleware");
const { rateLimit, bodyEmail } = require("../middleware/rateLimit");

const router = express.Router();

const MINUTE = 60 * 1000;
// Mobile customers often share one IP address, so the per-address limits are generous.

router.post("/register", rateLimit({ max: 30, windowMs: 60 * MINUTE }), authController.register);
router.post(
  "/login",
  rateLimit({ max: 100, windowMs: 15 * MINUTE }),
  rateLimit({ max: 20, windowMs: 15 * MINUTE, key: bodyEmail }),
  authController.login
);
router.post("/forgot-password", rateLimit({ max: 30, windowMs: 60 * MINUTE }), authController.forgotPassword);
router.post("/reset-password", rateLimit({ max: 30, windowMs: 60 * MINUTE }), authController.resetPassword);
router.post(
  "/change-password",
  authMiddleware,
  rateLimit({ max: 10, windowMs: 15 * MINUTE, key: (req) => req.user.userId }),
  authController.changePassword
);
router.post("/verify-email", authController.verifyEmail);
router.post(
  "/resend-verification-email",
  authMiddleware,
  rateLimit({ max: 5, windowMs: 60 * MINUTE, key: (req) => req.user.userId }),
  authController.resendVerificationEmail
);
router.get("/me", authMiddleware, authController.me);
router.patch("/me", authMiddleware, authController.updateMe);

module.exports = router;
