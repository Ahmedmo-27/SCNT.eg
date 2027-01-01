const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const userRepository = require("../repositories/userRepository");
const cartRepository = require("../repositories/cartRepository");
const Visit = require("../models/Visit");
const ApiError = require("../utils/ApiError");
const { signToken } = require("../utils/jwt");
const env = require("../config/env");
const { sendVerificationEmail, sendPasswordResetEmail } = require("./emailService");
const logger = require("../utils/logger");

const PASSWORD_RESET_TTL_MINUTES = 60;
const PASSWORD_RESET_COOLDOWN_MS = 5 * 60 * 1000;
const MIN_PASSWORD_LENGTH = 8;

const requireValidPassword = (password) => {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw new ApiError(400, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
};

/** Signs out every session opened before now. */
const newPasswordFields = async (password) => ({
  password: await bcrypt.hash(password, 10),
  // Whole seconds, to match the JWT "iat" it is compared with
  passwordChangedAt: new Date(Math.floor(Date.now() / 1000) * 1000),
});

const sanitizeUser = (user) => ({
  id: user._id,
  full_name: user.full_name,
  email: user.email,
  role: user.role,
  isEmailVerified: Boolean(user.isEmailVerified),
  address: user.address,
  createdAt: user.createdAt,
});

const createEmailVerificationData = () => {
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(
    Date.now() + env.emailVerificationTokenExpiresInMinutes * 60 * 1000
  );

  return {
    token,
    tokenHash,
    expiresAt,
  };
};

const normalizeAddress = (addressInput, full_name) => {
  if (!addressInput || typeof addressInput !== "object") return undefined;
  const t = (v) => (typeof v === "string" ? v.trim() : "");
  const fullName = t(addressInput.fullName) || full_name;
  const phone = t(addressInput.phone);
  const city = t(addressInput.city);
  const addressLine1 = t(addressInput.addressLine1);
  const addressLine2 = t(addressInput.addressLine2);
  const postalCode = t(addressInput.postalCode);
  if (!city && !addressLine1 && !addressLine2 && !postalCode && !phone) return undefined;
  return {
    fullName,
    phone,
    city,
    addressLine1,
    addressLine2,
    postalCode,
  };
};

const register = async ({ full_name, email, password, address: addressInput, visitorId }) => {
  if (!full_name || !email || !password) {
    throw new ApiError(400, "full_name, email and password are required");
  }
  requireValidPassword(password);

  const existingUser = await userRepository.findByEmail(email.toLowerCase());
  if (existingUser) {
    throw new ApiError(409, "Email already registered");
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const verificationData = createEmailVerificationData();
  const payload = {
    full_name,
    email: email.toLowerCase(),
    password: hashedPassword,
    isEmailVerified: false,
    emailVerificationToken: verificationData.tokenHash,
    emailVerificationExpiresAt: verificationData.expiresAt,
  };
  const address = normalizeAddress(addressInput, full_name);
  if (address) payload.address = address;

  const user = await userRepository.createUser(payload);

  if (visitorId) {
    try {
      await cartRepository.mergeGuestCartIntoUserCart(visitorId, user._id);
      Visit.updateMany({ visitorId: String(visitorId).trim(), userId: null }, { $set: { userId: user._id } }).catch(() => {});
    } catch {
      // non-blocking merge failure
    }
  }

  sendVerificationEmail({
    to: user.email,
    fullName: user.full_name,
    token: verificationData.token,
  }).catch((error) => {
    console.error("Failed to send verification email:", error.message);
  });

  const token = signToken({ userId: user._id, role: user.role });
  return {
    user: sanitizeUser(user),
    token,
    emailVerification: {
      required: true,
      queued: true,
      message: "Verification email queued. You can verify later.",
    },
  };
};

const login = async ({ email, password, visitorId }) => {
  if (!email || !password) {
    throw new ApiError(400, "email and password are required");
  }

  const user = await userRepository.findByEmail(email.toLowerCase());
  if (!user) {
    throw new ApiError(401, "Invalid credentials");
  }

  const passwordMatches = await bcrypt.compare(password, user.password);
  if (!passwordMatches) {
    throw new ApiError(401, "Invalid credentials");
  }

  if (visitorId) {
    try {
      await cartRepository.mergeGuestCartIntoUserCart(visitorId, user._id);
      Visit.updateMany({ visitorId: String(visitorId).trim(), userId: null }, { $set: { userId: user._id } }).catch(() => {});
    } catch {
      // non-blocking merge failure
    }
  }

  const token = signToken({ userId: user._id, role: user.role });
  return { user: sanitizeUser(user), token };
};

const getMe = async (userId) => {
  const user = await userRepository.findById(userId);
  if (!user) throw new ApiError(404, "User not found");
  return sanitizeUser(user);
};

const updateMe = async (userId, body) => {
  const user = await userRepository.findById(userId);
  if (!user) throw new ApiError(404, "User not found");

  const update = {};

  if (body.full_name !== undefined) {
    const t = typeof body.full_name === "string" ? body.full_name.trim() : "";
    if (!t) throw new ApiError(400, "full_name cannot be empty");
    update.full_name = t;
  }

  if (body.email !== undefined) {
    const next = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!next) throw new ApiError(400, "email cannot be empty");
    const currentEmail = user.email.toLowerCase();
    if (next !== currentEmail) {
      const taken = await userRepository.findByEmail(next);
      if (taken && taken._id.toString() !== userId.toString()) {
        throw new ApiError(409, "Email already in use");
      }
      update.email = next;
      update.isEmailVerified = false;
    }
  }

  if (body.address !== undefined) {
    if (body.address === null || typeof body.address !== "object") {
      throw new ApiError(400, "address must be an object");
    }
    const cur = user.address?.toObject?.() ?? user.address ?? {};
    const t = (v) => (typeof v === "string" ? v.trim() : "");
    const a = body.address;
    const resolvedName = update.full_name !== undefined ? update.full_name : user.full_name;
    update.address = {
      fullName: a.fullName !== undefined ? t(a.fullName) : (cur.fullName || resolvedName),
      phone: a.phone !== undefined ? t(a.phone) : (cur.phone || ""),
      city: a.city !== undefined ? t(a.city) : (cur.city || ""),
      addressLine1: a.addressLine1 !== undefined ? t(a.addressLine1) : (cur.addressLine1 || ""),
      addressLine2: a.addressLine2 !== undefined ? t(a.addressLine2) : (cur.addressLine2 || ""),
      postalCode: a.postalCode !== undefined ? t(a.postalCode) : (cur.postalCode || ""),
    };
  }

  if (Object.keys(update).length === 0) {
    return sanitizeUser(user);
  }

  const updated = await userRepository.updateById(userId, update);
  if (update.email) await resendVerificationEmail(userId);
  return sanitizeUser(updated);
};

const verifyEmail = async ({ token }) => {
  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!cleanToken) throw new ApiError(400, "Verification token is required");

  const tokenHash = crypto.createHash("sha256").update(cleanToken).digest("hex");
  const user = await userRepository.findByVerificationToken(tokenHash);

  if (!user) {
    throw new ApiError(400, "Invalid or expired verification token");
  }

  const updatedUser = await userRepository.updateById(user._id, {
    isEmailVerified: true,
    emailVerificationToken: null,
    emailVerificationExpiresAt: null,
  });

  return sanitizeUser(updatedUser);
};

const resendVerificationEmail = async (userId) => {
  const user = await userRepository.findById(userId);
  if (!user) throw new ApiError(404, "User not found");

  if (user.isEmailVerified) {
    return {
      alreadyVerified: true,
      message: "Email is already verified",
    };
  }

  const verificationData = createEmailVerificationData();
  await userRepository.updateById(userId, {
    emailVerificationToken: verificationData.tokenHash,
    emailVerificationExpiresAt: verificationData.expiresAt,
  });

  sendVerificationEmail({
    to: user.email,
    fullName: user.full_name,
    token: verificationData.token,
  }).catch((error) => {
    console.error("Failed to resend verification email:", error.message);
  });

  return {
    sent: true,
    message: "Verification email queued",
  };
};

/** Never reveals whether the email has an account. */
const forgotPassword = async ({ email }) => {
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!cleanEmail) throw new ApiError(400, "email is required");

  const token = crypto.randomBytes(32).toString("hex");
  const user = await userRepository.startPasswordReset(cleanEmail, {
    tokenHash: crypto.createHash("sha256").update(token).digest("hex"),
    expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000),
    cooldownMs: PASSWORD_RESET_COOLDOWN_MS,
  });

  if (user) {
    sendPasswordResetEmail({
      to: user.email,
      fullName: user.full_name,
      token,
      expiresInMinutes: PASSWORD_RESET_TTL_MINUTES,
    })
      .then((result) => {
        if (!result.sent) throw new Error(result.reason);
      })
      .catch((error) => {
        logger.error(`Failed to send password reset email: ${error.message}`, {
          context: "auth",
          userId: user._id,
        });
        // Nothing arrived, so let the customer retry without waiting out the cooldown
        return userRepository.updateById(user._id, {
          passwordResetToken: null,
          passwordResetExpiresAt: null,
        });
      })
      .catch(() => {});
  }

  return { queued: true };
};

const resetPassword = async ({ token, password }) => {
  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!cleanToken) throw new ApiError(400, "Reset token is required");
  requireValidPassword(password);

  const user = await userRepository.finishPasswordReset(
    crypto.createHash("sha256").update(cleanToken).digest("hex"),
    await newPasswordFields(password)
  );
  if (!user) throw new ApiError(400, "Invalid or expired reset link");

  return { reset: true };
};

const changePassword = async (userId, { currentPassword, newPassword } = {}) => {
  requireValidPassword(newPassword);
  const user = await userRepository.findById(userId);
  if (!user) throw new ApiError(404, "User not found");
  // 400, because the website signs the customer out on a 401
  if (typeof currentPassword !== "string" || !(await bcrypt.compare(currentPassword, user.password))) {
    throw new ApiError(400, "Current password is incorrect");
  }

  await userRepository.updateById(userId, {
    ...(await newPasswordFields(newPassword)),
    // An emailed reset link must not undo this change
    passwordResetToken: null,
    passwordResetExpiresAt: null,
  });
  return { token: signToken({ userId: user._id, role: user.role }) };
};

module.exports = {
  register,
  login,
  getMe,
  updateMe,
  verifyEmail,
  resendVerificationEmail,
  forgotPassword,
  resetPassword,
  changePassword,
};
