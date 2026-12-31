const crypto = require("crypto");
const env = require("../config/env");
const mailboxService = require("../services/mailboxService");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { successResponse } = require("../utils/apiResponse");
const { recordAuditAction } = require("../utils/auditLogger");

const requireWebhookSecret = (req, res, next) => {
  const digest = (value) => crypto.createHash("sha256").update(value).digest();
  const received = req.get("x-mail-secret") || "";
  if (!env.mailWebhookSecret || !crypto.timingSafeEqual(digest(received), digest(env.mailWebhookSecret))) {
    return next(new ApiError(401, "Invalid mail secret"));
  }
  return next();
};

const receiveInbound = asyncHandler(async (req, res) => {
  const recipient = String(req.get("x-mail-to") || "").trim().toLowerCase();
  if (!Buffer.isBuffer(req.body) || !req.body.length || !recipient) {
    throw new ApiError(400, "A raw email and its recipient are required");
  }
  const id = await mailboxService.receiveInbound(req.body, recipient);
  res.status(200).json(successResponse({ id }, "Email stored"));
});

const createRequest = asyncHandler(async (req, res) => {
  await mailboxService.createRequest(req.user?.userId, req.body);
  res.status(201).json(successResponse(null, "Request received"));
});

const listThreads = asyncHandler(async (req, res) => {
  res.json(successResponse(await mailboxService.listThreads(req.query)));
});

const getThread = asyncHandler(async (req, res) => {
  res.json(successResponse(await mailboxService.getThread(req.params.id)));
});

const updateThread = asyncHandler(async (req, res) => {
  res.json(successResponse(await mailboxService.updateThread(req.params.id, req.body)));
});

const deleteThread = asyncHandler(async (req, res) => {
  const result = await mailboxService.deleteThread(req.params.id);
  await recordAuditAction(req, { action: "MAIL_DELETE", targetType: "MailThread", targetId: req.params.id, details: result });
  res.json(successResponse(result, "Deleted forever"));
});

const createDraft = asyncHandler(async (req, res) => {
  res.status(201).json(successResponse(await mailboxService.createDraft(req.body)));
});

const updateDraft = asyncHandler(async (req, res) => {
  res.json(successResponse(await mailboxService.updateDraft(req.params.id, req.body)));
});

const deleteDraft = asyncHandler(async (req, res) => {
  await mailboxService.deleteDraft(req.params.id);
  res.json(successResponse(null, "Draft deleted"));
});

const sendDraft = asyncHandler(async (req, res) => {
  const message = await mailboxService.sendDraft(req.params.id);
  await recordAuditAction(req, {
    action: "MAIL_SEND",
    targetType: "MailMessage",
    targetId: req.params.id,
    details: { from: message.from.email, to: message.to.map(({ email }) => email), subject: message.subject },
  });
  res.json(successResponse(message, "Email sent"));
});

const addAttachment = asyncHandler(async (req, res) => {
  res.status(201).json(successResponse(await mailboxService.addAttachment(req.params.id, req.query.filename, req.body)));
});

const removeAttachment = asyncHandler(async (req, res) => {
  res.json(successResponse(await mailboxService.removeAttachment(req.params.id, req.params.fileId)));
});

/** Always a download, never shown inline: the file comes from a stranger. */
const downloadAttachment = asyncHandler(async (req, res, next) => {
  const { filename, stream } = await mailboxService.getAttachment(req.params.fileId);
  res.attachment(filename);
  res.type("application/octet-stream");
  res.set("X-Content-Type-Options", "nosniff");
  stream.on("error", (error) => (res.headersSent ? res.destroy(error) : next(error))).pipe(res);
});

const listSenders = asyncHandler(async (req, res) => {
  res.json(successResponse(await mailboxService.listSenders()));
});

const saveSignature = asyncHandler(async (req, res) => {
  res.json(successResponse(await mailboxService.saveSignature(req.params.email, req.body?.text)));
});

const getCustomer = asyncHandler(async (req, res) => {
  res.json(successResponse(await mailboxService.getCustomer(req.query.email)));
});

module.exports = {
  requireWebhookSecret,
  receiveInbound,
  createRequest,
  listThreads,
  getThread,
  updateThread,
  deleteThread,
  createDraft,
  updateDraft,
  deleteDraft,
  sendDraft,
  addAttachment,
  removeAttachment,
  downloadAttachment,
  listSenders,
  saveSignature,
  getCustomer,
};
