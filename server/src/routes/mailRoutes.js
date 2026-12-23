const express = require("express");
const mailboxController = require("../controllers/mailboxController");

const router = express.Router();

// The secret is checked before the body, so strangers cannot make the server read 25 MB.
router.post(
  "/inbound",
  mailboxController.requireWebhookSecret,
  express.raw({ type: "message/rfc822", limit: "26mb" }),
  mailboxController.receiveInbound
);

module.exports = router;
