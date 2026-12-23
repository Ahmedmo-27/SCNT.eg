const mongoose = require("mongoose");

const mailSignatureSchema = new mongoose.Schema({
  _id: String, // sender address
  text: { type: String, default: "", maxlength: 2000 },
});

module.exports = mongoose.model("MailSignature", mailSignatureSchema);
