const path = require("path");
const dotenv = require("dotenv");

// Load server/.env regardless of cwd (Vercel monorepo root, `node` from repo root, etc.)
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  brevoApiKey: process.env.BREVO_API_KEY,
  ordersEmail: process.env.ORDERS_EMAIL,
  marketingEmail: process.env.MARKETING_EMAIL || process.env.ORDERS_EMAIL,
  supportEmail: process.env.SUPPORT_EMAIL,
  marketingMaxRecipients: Number(process.env.MARKETING_MAX_RECIPIENTS || 200),
  orderNotifyEmail: process.env.ORDER_NOTIFY_EMAIL,
  mailWebhookSecret: process.env.MAIL_WEBHOOK_SECRET,
  originSecret: process.env.ORIGIN_SECRET,
  clientBaseUrl: process.env.CLIENT_BASE_URL,
  siteBaseUrl: process.env.SITE_BASE_URL || process.env.CLIENT_BASE_URL,
  emailVerificationTokenExpiresInMinutes: Number(process.env.EMAIL_VERIFICATION_TOKEN_EXPIRES_MINUTES || 60),
};

const requiredInAllEnvs = ["mongoUri", "jwtSecret"];

requiredInAllEnvs.forEach((key) => {
  if (!env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
});

module.exports = env;
