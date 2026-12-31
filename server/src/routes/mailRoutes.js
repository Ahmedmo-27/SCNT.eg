const express = require("express");
const mailboxController = require("../controllers/mailboxController");
const guestOrMember = require("../middleware/guestOrMember");
const { rateLimit, bodyEmail } = require("../middleware/rateLimit");

const router = express.Router();

// The secret is checked before the body, so strangers cannot make the server read 25 MB.
router.post(
  "/inbound",
  mailboxController.requireWebhookSecret,
  express.raw({ type: "message/rfc822", limit: "26mb" }),
  mailboxController.receiveInbound
);

const HOUR = 60 * 60 * 1000;
// Mobile customers often share one IP address, so the per-address limit is generous.
router.post(
  "/requests",
  rateLimit({ max: 30, windowMs: HOUR }),
  rateLimit({ max: 5, windowMs: HOUR, key: bodyEmail }),
  guestOrMember,
  mailboxController.createRequest
);

module.exports = router;
