const crypto = require("crypto");
const path = require("path");
const mongoose = require("mongoose");
const PostalMime = require("postal-mime");
const MailMessage = require("../models/MailMessage");
const MailSignature = require("../models/MailSignature");
const OfflineSale = require("../models/OfflineSale");
const Order = require("../models/Order");
const User = require("../models/User");
const emailService = require("./emailService");
const env = require("../config/env");
const ApiError = require("../utils/ApiError");
const { escapeRegex } = require("../utils/searchText");

const PAGE_SIZE = 30;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_RECIPIENTS = 50;
// Longer than a send can take, so a retry never overlaps the first attempt.
const SEND_RETRY_AFTER_MS = 2 * 60 * 1000;
const EMAIL_REGEX = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
// https://developers.brevo.com/reference/send-transac-email
const BREVO_FILE_TYPES = new Set(
  ("xlsx xls ods docx docm doc csv pdf txt gif jpg jpeg png tif tiff rtf bmp cgm css shtml html htm zip xml ppt pptx " +
    "tar ez ics mobi msg pub eps odt mp3 m4a m4v wma ogg flac wav aif aifc aiff mp4 mov avi mkv mpeg mpg wmv pkpass xlsm").split(" ")
);

const FOLDERS = {
  inbox: { direction: "in", archived: false, trashed: false },
  starred: { starred: true, trashed: false },
  sent: { status: { $in: ["sending", "sent"] }, trashed: false },
  drafts: { status: "draft", trashed: false },
  archive: { archived: true, trashed: false },
  trash: { trashed: true },
};

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");
const baseSubject = (subject) =>
  String(subject || "").replace(/^(\s*(re|aw|fwd?|رد)\s*:)+/i, "").trim().toLowerCase();

const htmlToText = (html) =>
  html
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

// ---- Files ----

const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "mailFiles" });

const saveFile = async (filename, contentType, content) => {
  const buffer = Buffer.from(content);
  const upload = bucket().openUploadStream(filename);
  await new Promise((resolve, reject) => {
    upload.on("finish", resolve).on("error", reject);
    upload.end(buffer);
  });
  return { _id: upload.id, filename, contentType, size: buffer.length };
};

const readFile = async (id) => {
  const chunks = [];
  for await (const chunk of bucket().openDownloadStream(id)) chunks.push(chunk);
  return Buffer.concat(chunks);
};

const deleteFiles = (attachments) =>
  Promise.all(
    attachments.map(({ _id }) =>
      bucket()
        .delete(_id)
        .catch((error) => console.error(`Mail file ${_id} was not deleted:`, error.message))
    )
  );

const assertSendableFile = (filename) => {
  const extension = path.extname(filename).slice(1).toLowerCase();
  if (!BREVO_FILE_TYPES.has(extension)) {
    throw new ApiError(400, `Brevo cannot send .${extension || "(no extension)"} files. Convert "${filename}" first, for example to JPG or PDF.`);
  }
};

const totalSize = (attachments) => attachments.reduce((sum, file) => sum + file.size, 0);

// ---- Incoming ----

/** Cloudflare puts its own result first. Any later header may have been written by the sender. */
const passedDmarc = (headers) => {
  const value = headers.find(({ key }) => key === "authentication-results")?.value || "";
  const [server, ...results] = value.replace(/"[^"]*"|\([^)]*\)/g, "").split(";").map((part) => part.trim());
  return server === "mx.cloudflare.net" && results.some((result) => /^dmarc=pass\b/i.test(result));
};

const flattenAddresses = (list = []) =>
  list.flatMap((entry) => entry.group || [entry]).map(({ name, address }) => ({ name, email: address }));

const findThreadId = async ({ references, subject, sender }) => {
  if (references.length) {
    const parent = await MailMessage.findOne({ messageId: { $in: references } }).sort({ date: -1 }).select("threadId");
    if (parent) return parent.threadId;
  }
  const base = baseSubject(subject);
  if (!base || !sender || !/^\s*(re|aw|رد)\s*:/i.test(subject)) return null;
  const previous = await MailMessage.findOne({
    baseSubject: base,
    status: { $ne: "draft" },
    $or: [{ "from.email": sender }, { "to.email": sender }, { "cc.email": sender }],
  })
    .sort({ date: -1 })
    .select("threadId");
  return previous?.threadId || null;
};

const receiveInbound = async (raw, recipient) => {
  const mail = await PostalMime.parse(raw);
  const from = flattenAddresses(mail.from ? [mail.from] : [])[0] || {};
  const _id = mail.messageId
    ? sha256(JSON.stringify([mail.messageId, from.email, mail.date, mail.subject]))
    : sha256(raw);

  // An email to support@ and orders@ is delivered once per address.
  const addRecipient = () => MailMessage.findByIdAndUpdate(_id, { $addToSet: { deliveredTo: recipient } });
  if (await addRecipient()) return _id;

  const references = [
    ...new Set(`${mail.inReplyTo || ""} ${mail.references || ""}`.match(/<[^<>\s]+>/g) || []),
  ].slice(-50);
  const threadId =
    (await findThreadId({ references, subject: mail.subject || "", sender: from.email?.toLowerCase() })) || _id;

  const attachments = [];
  try {
    for (const file of mail.attachments) {
      attachments.push(await saveFile(file.filename || "attachment", file.mimeType, file.content));
    }
    await MailMessage.create({
      _id,
      threadId,
      direction: "in",
      status: "received",
      from,
      to: flattenAddresses(mail.to),
      cc: flattenAddresses(mail.cc),
      replyTo: flattenAddresses(mail.replyTo)[0]?.email || "",
      deliveredTo: [recipient],
      subject: mail.subject || "",
      baseSubject: baseSubject(mail.subject),
      // shortcut: very long bodies are cut to fit MongoDB's 16 MB document, store them as files if that ever matters
      text: (mail.text || htmlToText(mail.html || "")).slice(0, 1_000_000),
      html: (mail.html || "").slice(0, 2_000_000),
      messageId: mail.messageId || "",
      references,
      attachments,
      senderVerified: passedDmarc(mail.headers),
    });
  } catch (error) {
    await deleteFiles(attachments);
    if (error.code !== 11000) throw error;
    await addRecipient();
  }
  return _id;
};

// ---- Contact form ----

const REQUEST_TOPICS = {
  delivery: "Where is my order",
  change: "Change or cancel",
  damaged: "Damaged or wrong item",
  return: "Return",
  points: "Points and rewards",
  scent: "Choosing a scent",
  other: "Question",
};

/** Stores a contact form message like an incoming email, so it is answered from the mailbox. */
const createRequest = async (userId, body = {}) => {
  const clean = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
  const oneLine = (value, max) => clean(value, max).replace(/\s+/g, " ");
  const topic = Object.hasOwn(REQUEST_TOPICS, body.topic) ? REQUEST_TOPICS[body.topic] : null;
  const name = oneLine(body.name, 100);
  const email = clean(body.email, 254).toLowerCase();
  const text = clean(body.message, 5000);
  if (!topic || !name || !text) throw new ApiError(400, "topic, name and message are required");
  if (!EMAIL_REGEX.test(email)) throw new ApiError(400, "A valid email is required");

  const typedOrder = oneLine(body.order, 40);
  const orderTail = typedOrder.match(/^(?:SCNT-|#)?([0-9a-f]{8})$/i)?.[1].toLowerCase();
  const order = orderTail ? `SCNT-${orderTail.toUpperCase()}` : typedOrder;

  // Verified only when the account, its email and the order all belong together.
  const user = userId ? await User.findById(userId).select("email isEmailVerified") : null;
  let senderVerified = Boolean(user?.isEmailVerified && user.email === email);
  if (senderVerified && order) {
    const own = await Order.find({ user: user._id }).select("_id").lean();
    senderVerified = own.some(({ _id }) => String(_id).slice(-8) === orderTail);
  }

  const _id = crypto.randomUUID();
  const support = String(env.supportEmail || env.ordersEmail || "").toLowerCase();
  const subject = order ? `${topic} - ${order}` : topic;
  await MailMessage.create({
    _id,
    threadId: _id,
    direction: "in",
    status: "received",
    from: { name, email },
    to: [{ email: support }],
    deliveredTo: [support],
    subject,
    baseSubject: baseSubject(subject),
    text,
    senderVerified,
  });

  // Real emails are also forwarded to the owner's inbox. This is the same signal for the form.
  emailService
    .sendEmail({
      to: env.orderNotifyEmail,
      subject: `New customer request: ${subject}`,
      text: `${name} (${email}) wrote:\n\n${text}\n\nReply from the Mailbox in the SCNT.eg admin within 24 hours.`,
    })
    .then((result) => {
      if (!result.sent) throw new Error(result.reason);
    })
    .catch((error) => console.error("Failed to send customer request alert:", error.message));
};

// ---- Conversations ----

const listThreads = async ({ folder = "inbox", q = "", page = 1 }) => {
  if (!Object.hasOwn(FOLDERS, folder)) throw new ApiError(400, "Unknown folder");
  const match = { ...FOLDERS[folder] };
  const search = String(q).trim().slice(0, 200);
  if (search) {
    const pattern = { $regex: escapeRegex(search), $options: "i" };
    match.$or = ["subject", "text", "from.name", "from.email", "to.email", "cc.email"].map((field) => ({ [field]: pattern }));
  }
  const skip = (Math.max(1, Number.parseInt(page, 10) || 1) - 1) * PAGE_SIZE;

  const [threads, unreadThreads] = await Promise.all([
    MailMessage.aggregate([
      { $match: match },
      { $sort: { date: -1 } },
      {
        $project: {
          threadId: 1, direction: 1, status: 1, from: 1, to: 1, subject: 1, date: 1, read: 1, starred: 1,
          snippet: { $substrCP: ["$text", 0, 140] },
          hasAttachments: { $gt: [{ $size: "$attachments" }, 0] },
        },
      },
      {
        $group: {
          _id: "$threadId",
          latest: { $first: "$$ROOT" },
          count: { $sum: 1 },
          read: { $min: "$read" },
          starred: { $max: "$starred" },
          hasAttachments: { $max: "$hasAttachments" },
        },
      },
      { $sort: { "latest.date": -1, _id: 1 } },
      { $skip: skip },
      { $limit: PAGE_SIZE + 1 },
    ]),
    MailMessage.distinct("threadId", { ...FOLDERS.inbox, read: false }),
  ]);

  return { threads: threads.slice(0, PAGE_SIZE), hasMore: threads.length > PAGE_SIZE, unreadCount: unreadThreads.length };
};

const getThread = async (threadId) => {
  const messages = await MailMessage.find({ threadId }).sort({ date: 1 }).select("-idempotencyKey -baseSubject").lean();
  if (!messages.length) throw new ApiError(404, "Conversation not found");
  return messages;
};

const updateThread = async (threadId, changes) => {
  const flags = Object.fromEntries(
    ["read", "starred", "archived", "trashed"]
      .filter((flag) => typeof changes?.[flag] === "boolean")
      .map((flag) => [flag, changes[flag]])
  );
  if (!Object.keys(flags).length) throw new ApiError(400, "Nothing to change");
  // Only received mail can be unread
  const filter = flags.read === false ? { threadId, direction: "in" } : { threadId };
  const { matchedCount } = await MailMessage.updateMany(filter, flags);
  if (!matchedCount) throw new ApiError(404, "Conversation not found");
  return flags;
};

/** Only removes what is in the Trash. A reply that arrived since then stays in the Inbox. */
const deleteThread = async (threadId) => {
  const messages = await MailMessage.find({ threadId, trashed: true }).select("attachments");
  if (!messages.length) throw new ApiError(400, "Move the conversation to Trash first");
  await MailMessage.deleteMany({ _id: { $in: messages.map(({ _id }) => _id) } });
  await deleteFiles(messages.flatMap(({ attachments }) => attachments));
  return { deleted: messages.length };
};

// ---- Drafts and sending ----

const toAddresses = (list) =>
  (Array.isArray(list) ? list : []).slice(0, 200).map((email) => ({ email: String(email).trim().slice(0, 320) }));

const draftFields = (body = {}) => {
  const subject = String(body.subject || "").replace(/[\r\n]+/g, " ").slice(0, 500);
  return {
    from: { email: String(body.from || "") },
    to: toAddresses(body.to),
    cc: toAddresses(body.cc),
    bcc: toAddresses(body.bcc),
    subject,
    baseSubject: baseSubject(subject),
    text: String(body.text || "").slice(0, 200_000),
    date: new Date(),
  };
};

const createDraft = async (body) => {
  const _id = crypto.randomUUID();
  const sourceId = body?.replyTo || body?.forwardOf;
  const source = sourceId ? await MailMessage.findById(String(sourceId)) : null;
  if (sourceId && !source) throw new ApiError(404, "The original email was not found");

  const attachments = [];
  const skippedFiles = [];
  if (body?.forwardOf) {
    for (const file of source.attachments) {
      const extension = path.extname(file.filename).slice(1).toLowerCase();
      if (!BREVO_FILE_TYPES.has(extension) || totalSize(attachments) + file.size > MAX_ATTACHMENT_BYTES) {
        skippedFiles.push(file.filename);
      } else {
        attachments.push(await saveFile(file.filename, file.contentType, await readFile(file._id)));
      }
    }
  }

  const draft = await MailMessage.create({
    ...draftFields(body),
    _id,
    threadId: body?.replyTo ? source.threadId : _id,
    references: body?.replyTo ? [...source.references, source.messageId].filter(Boolean).slice(-20) : [],
    direction: "out",
    status: "draft",
    read: true,
    attachments,
    idempotencyKey: crypto.randomUUID(),
  });
  return { draft, skippedFiles };
};

const updateDraft = async (id, body) => {
  const draft = await MailMessage.findOneAndUpdate({ _id: id, status: "draft" }, draftFields(body), { new: true });
  if (!draft) throw new ApiError(409, "This draft was already sent or deleted");
  return draft;
};

const deleteDraft = async (id) => {
  const stuckBefore = new Date(Date.now() - SEND_RETRY_AFTER_MS);
  const draft = await MailMessage.findOneAndDelete({
    _id: id,
    $or: [{ status: "draft" }, { status: "sending", sendAttemptAt: { $lt: stuckBefore } }],
  });
  if (!draft) throw new ApiError(409, "This draft was already sent or deleted");
  await deleteFiles(draft.attachments);
};

const addAttachment = async (id, filename, content) => {
  const name = path.basename(String(filename || "").replace(/[\r\n"]/g, "")).slice(0, 200);
  assertSendableFile(name);
  if (!Buffer.isBuffer(content) || !content.length) throw new ApiError(400, "The file is empty");
  const draft = await MailMessage.findOne({ _id: id, status: "draft" }).select("attachments");
  if (!draft) throw new ApiError(409, "This draft was already sent or deleted");
  if (totalSize(draft.attachments) + content.length > MAX_ATTACHMENT_BYTES) {
    throw new ApiError(400, "Attachments can be 10 MB in total per email");
  }

  const file = await saveFile(name, "application/octet-stream", content);
  const updated = await MailMessage.findOneAndUpdate(
    { _id: id, status: "draft" },
    { $push: { attachments: file } },
    { new: true }
  );
  if (!updated) {
    await deleteFiles([file]);
    throw new ApiError(409, "This draft was already sent or deleted");
  }
  return updated.attachments;
};

const removeAttachment = async (id, fileId) => {
  const draft = await MailMessage.findOne({ _id: id, status: "draft" });
  const file = draft?.attachments.id(fileId);
  if (!file) throw new ApiError(404, "Attachment not found");
  const updated = await MailMessage.findOneAndUpdate(
    { _id: id, status: "draft" },
    { $pull: { attachments: { _id: file._id } } },
    { new: true }
  );
  if (!updated) throw new ApiError(409, "This draft was already sent or deleted");
  await deleteFiles([file]);
  return updated.attachments;
};

const getAttachment = async (fileId) => {
  if (!mongoose.isValidObjectId(fileId)) throw new ApiError(404, "Attachment not found");
  const message = await MailMessage.findOne({ "attachments._id": fileId }).select("attachments");
  if (!message) throw new ApiError(404, "Attachment not found");
  const file = message.attachments.id(fileId);
  return { filename: file.filename, size: file.size, stream: bucket().openDownloadStream(file._id) };
};

const buildOutgoing = async (draft) => {
  const recipients = [...draft.to, ...draft.cc, ...draft.bcc].map(({ email }) => email);
  if (!draft.to.length) throw new ApiError(400, "Add at least one recipient");
  if (recipients.length > MAX_RECIPIENTS) {
    throw new ApiError(400, `An email can go to ${MAX_RECIPIENTS} people at most. Use Campaigns for bulk mail.`);
  }
  const invalid = recipients.find((email) => !EMAIL_REGEX.test(email));
  if (invalid !== undefined) throw new ApiError(400, `"${invalid}" is not a valid email address`);
  if (!draft.text.trim()) throw new ApiError(400, "Write a message first");
  if (totalSize(draft.attachments) > MAX_ATTACHMENT_BYTES) {
    throw new ApiError(400, "Attachments can be 10 MB in total per email");
  }

  const sender = (await emailService.listSenders()).find(({ email }) => email === draft.from.email);
  if (!sender) throw new ApiError(400, "Choose a Send as address that is active in Brevo");

  const emails = (list) => (list.length ? list.map(({ email }) => ({ email })) : undefined);
  const headers = { IdempotencyKey: draft.idempotencyKey };
  if (draft.references.length) {
    headers["In-Reply-To"] = draft.references.at(-1);
    headers.References = draft.references.join(" ");
  }

  return {
    sender,
    replyTo: sender.email,
    to: emails(draft.to),
    cc: emails(draft.cc),
    bcc: emails(draft.bcc),
    subject: draft.subject.trim() || "(no subject)",
    text: draft.text,
    html: `<div dir="auto" style="white-space:pre-wrap;font-family:Arial,sans-serif;font-size:15px;line-height:1.6;">${emailService.escapeHtml(draft.text)}</div>`,
    attachments: draft.attachments.length
      ? await Promise.all(
          draft.attachments.map(async ({ _id, filename }) => ({
            name: filename,
            content: (await readFile(_id)).toString("base64"),
          }))
        )
      : undefined,
    headers,
  };
};

const sendDraft = async (id) => {
  const now = new Date();
  // Only one request can move the draft to "sending", so a double click sends once.
  const draft = await MailMessage.findOneAndUpdate(
    {
      _id: id,
      $or: [
        { status: "draft" },
        { status: "sending", sendAttemptAt: { $lt: new Date(now.getTime() - SEND_RETRY_AFTER_MS) } },
      ],
    },
    { status: "sending", sendAttemptAt: now },
    { new: false }
  );
  if (!draft) throw new ApiError(409, "This email was already sent or is being sent");

  // After an unclear attempt the customer may already have the email, so it never goes back to being an editable draft.
  const backToDraft = () =>
    draft.status === "draft"
      ? MailMessage.updateOne({ _id: id }, { status: "draft", idempotencyKey: crypto.randomUUID() })
      : null;

  let outgoing;
  try {
    outgoing = await buildOutgoing(draft);
  } catch (error) {
    await backToDraft();
    throw error;
  }

  let result;
  try {
    result = await emailService.sendEmail(outgoing);
  } catch (error) {
    if (error.brevoStatus >= 400 && error.brevoStatus < 500) {
      await backToDraft();
      throw new ApiError(502, error.message);
    }
    throw new ApiError(504, "Brevo did not confirm this email, so it may have been sent. Find it in Sent and retry in 2 minutes.");
  }
  if (!result.sent) {
    await backToDraft();
    throw new ApiError(503, `Not sent: ${result.reason}`);
  }

  return MailMessage.findByIdAndUpdate(
    id,
    { status: "sent", messageId: result.messageId || "", from: outgoing.sender, date: new Date() },
    { new: true }
  );
};

// ---- Senders and customers ----

const listSenders = async () => {
  const [senders, signatures] = await Promise.all([emailService.listSenders(), MailSignature.find().lean()]);
  const textByEmail = new Map(signatures.map(({ _id, text }) => [_id, text]));
  return senders.map((sender) => ({ ...sender, signature: textByEmail.get(sender.email) || "" }));
};

const saveSignature = async (email, text) => {
  const _id = String(email).toLowerCase();
  if (!(await emailService.listSenders()).some((sender) => sender.email === _id)) {
    throw new ApiError(400, "Unknown Send as address");
  }
  const signature = String(text || "").slice(0, 2000);
  await MailSignature.updateOne({ _id }, { text: signature }, { upsert: true });
  return { email: _id, signature };
};

const getCustomer = async (rawEmail) => {
  const email = String(rawEmail || "").trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) throw new ApiError(400, "A valid email is required");
  const pattern = new RegExp(`^${escapeRegex(email)}$`, "i");
  const user = await User.findOne({ email }).select("full_name email createdAt address.phone").lean();
  const matching = (field) => ({ $or: [{ [field]: pattern }, ...(user ? [{ user: user._id }] : [])] });
  const [orders, offlineSales] = await Promise.all([
    Order.find(matching("customerEmail")).sort({ createdAt: -1 }).limit(10).select("total status createdAt items").lean(),
    OfflineSale.find(matching("customer.email")).sort({ saleDate: -1 }).limit(10).select("receiptNumber total saleDate").lean(),
  ]);
  return { user, orders, offlineSales };
};

module.exports = {
  receiveInbound,
  createRequest,
  listThreads,
  getThread,
  updateThread,
  deleteThread,
  createDraft,
  updateDraft,
  deleteDraft,
  addAttachment,
  removeAttachment,
  getAttachment,
  sendDraft,
  listSenders,
  saveSignature,
  getCustomer,
};
