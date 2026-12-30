const express = require("express");
const asyncHandler = require("../utils/asyncHandler");
const { successResponse } = require("../utils/apiResponse");
const authMiddleware = require("../middleware/authMiddleware");
const { rateLimit } = require("../middleware/rateLimit");
const loyaltyService = require("../services/loyaltyService");

const router = express.Router();

router.get(
  "/me",
  authMiddleware,
  asyncHandler(async (req, res) => {
    res.status(200).json(successResponse(await loyaltyService.getSummary(req.user.userId)));
  })
);

/** Tells checkout whether a code works. The first-order check waits for the order, so nobody can look up phone numbers here. */
router.post(
  "/referral",
  rateLimit({ max: 30, windowMs: 60 * 60 * 1000 }),
  asyncHandler(async (req, res) => {
    await loyaltyService.findReferrer(req.body?.code);
    res.status(200).json(successResponse({ valid: true }));
  })
);

module.exports = router;
