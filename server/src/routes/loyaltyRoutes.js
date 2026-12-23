const express = require("express");
const asyncHandler = require("../utils/asyncHandler");
const { successResponse } = require("../utils/apiResponse");
const authMiddleware = require("../middleware/authMiddleware");
const loyaltyService = require("../services/loyaltyService");

const router = express.Router();

router.get(
  "/me",
  authMiddleware,
  asyncHandler(async (req, res) => {
    res.status(200).json(successResponse(await loyaltyService.getSummary(req.user.userId)));
  })
);

module.exports = router;
