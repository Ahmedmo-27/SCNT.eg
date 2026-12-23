const mongoose = require("mongoose");

const addressSchema = new mongoose.Schema(
  { name: { type: String, default: "" }, email: { type: String, default: "", lowercase: true, trim: true } },
  { _id: false }
);

const mailMessageSchema = new mongoose.Schema(
  {
    // Incoming mail uses a hash of the email, so a repeated delivery cannot be stored twice.
    _id: String,
    threadId: { type: String, required: true, index: true },
    direction: { type: String, enum: ["in", "out"], required: true },
    status: { type: String, enum: ["received", "draft", "sending", "sent"], required: true },
    from: { type: addressSchema, default: () => ({}) },
    to: { type: [addressSchema], default: [] },
    cc: { type: [addressSchema], default: [] },
    bcc: { type: [addressSchema], default: [] },
    replyTo: { type: String, default: "" },
    deliveredTo: { type: [String], default: [] },
    subject: { type: String, default: "" },
    baseSubject: { type: String, default: "", index: true },
    text: { type: String, default: "" },
    html: { type: String, default: "" },
    messageId: { type: String, default: "", index: true },
    references: { type: [String], default: [] },
    // _id is the GridFS file id
    attachments: [{ filename: String, contentType: String, size: Number }],
    senderVerified: { type: Boolean, default: false },
    read: { type: Boolean, default: false },
    starred: { type: Boolean, default: false },
    archived: { type: Boolean, default: false },
    trashed: { type: Boolean, default: false },
    date: { type: Date, default: Date.now },
    sendAttemptAt: { type: Date, default: null },
    idempotencyKey: { type: String, default: "" },
  },
  { timestamps: true }
);

mailMessageSchema.index({ date: -1 });

module.exports = mongoose.model("MailMessage", mailMessageSchema);
