const User = require("../models/User");

const createUser = (payload) => User.create(payload);
const findByEmail = (email) => User.findOne({ email });
const findById = (id) => User.findById(id);
const findByVerificationToken = (tokenHash) =>
  User.findOne({
    emailVerificationToken: tokenHash,
    emailVerificationExpiresAt: { $gt: new Date() },
  });
const findUsersForPromotion = ({ onlyVerified = false } = {}) => {
  const query = { marketingOptOut: { $ne: true }, ...(onlyVerified && { isEmailVerified: true }) };
  return User.find(query).select("email full_name isEmailVerified");
};
/** Atomic, so parallel requests cannot send several emails. Null when unknown email or still cooling down. */
const startPasswordReset = (email, { tokenHash, expiresAt, cooldownMs }) =>
  User.findOneAndUpdate(
    {
      email,
      $or: [
        { passwordResetExpiresAt: null },
        { passwordResetExpiresAt: { $lt: new Date(expiresAt.getTime() - cooldownMs) } },
      ],
    },
    { $set: { passwordResetToken: tokenHash, passwordResetExpiresAt: expiresAt } },
    { new: true }
  );
/** Atomic, so a reset link works only once. */
const finishPasswordReset = (tokenHash, payload) =>
  User.findOneAndUpdate(
    { passwordResetToken: tokenHash, passwordResetExpiresAt: { $gt: new Date() } },
    { $set: { ...payload, passwordResetToken: null, passwordResetExpiresAt: null } },
    { new: true }
  );
const updateById = (id, payload) =>
  User.findByIdAndUpdate(id, { $set: payload }, { new: true, runValidators: true });

module.exports = {
  createUser,
  findByEmail,
  findById,
  findByVerificationToken,
  findUsersForPromotion,
  startPasswordReset,
  finishPasswordReset,
  updateById,
};
