const ApiError = require("../utils/ApiError");
const env = require("../config/env");
const { buildUnsubscribeUrl } = require("../utils/unsubscribe");

const BRAND = {
  name: "SCNT.eg",
  tagline: "House of SCNT",
  bg: "#f6f3ef",
  panel: "#ffffff",
  ink: "#171412",
  muted: "#6a615b",
  accent: "#2a2622",
  border: "#e7dfd7",
};

const ORDERS_SENDER = { name: `${BRAND.name} Orders`, email: env.ordersEmail };
const SUPPORT_SENDER = { name: `${BRAND.name} Support`, email: env.supportEmail || env.ordersEmail };
const MARKETING_SENDER = { name: BRAND.tagline, email: env.marketingEmail };

const signOff = (sender) => `Sent by the ${sender.name} team.`;

const currencyFormatter = new Intl.NumberFormat("en-EG", {
  style: "currency",
  currency: "EGP",
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat("en-EG", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const escapeHtml = (value) =>
  String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const getVerificationUrl = (token) => {
  if (!env.clientBaseUrl) return null;
  const baseUrl = env.clientBaseUrl.replace(/\/+$/, "");
  return `${baseUrl}/verify-email?token=${encodeURIComponent(token)}`;
};

const sendEmail = async ({ to, cc, bcc, subject, text, html, sender = ORDERS_SENDER, replyTo, attachments, headers }) => {
  if (!env.brevoApiKey || !sender.email) {
    console.warn("Email not sent: BREVO_API_KEY or the sender address is not set.");
    return { sent: false, reason: "Brevo not configured" };
  }
  if (!to) return { sent: false, reason: "No recipient" };

  const replyAddress = replyTo || env.supportEmail;
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": env.brevoApiKey, "content-type": "application/json" },
    body: JSON.stringify({
      sender,
      to: Array.isArray(to) ? to : [{ email: to }],
      cc,
      bcc,
      replyTo: replyAddress ? { email: replyAddress } : undefined,
      subject,
      textContent: text,
      htmlContent: html,
      attachment: attachments,
      headers,
    }),
    // Under Heroku's 30 second request limit
    signal: AbortSignal.timeout(attachments ? 25000 : 15000),
  });
  if (!response.ok) {
    const error = new Error(`Brevo rejected the email (${response.status}): ${await response.text()}`);
    error.brevoStatus = response.status;
    throw error;
  }

  // The email is already accepted here, so an unreadable body must not look like a failed send.
  const messageId = await Promise.resolve()
    .then(() => response.json())
    .then((body) => body?.messageId)
    .catch(() => undefined);
  return { sent: true, messageId };
};

/** Addresses on the store's own domain that Brevo allows sending from. */
const listSenders = async () => {
  if (!env.brevoApiKey) return [];
  const domain = String(env.supportEmail || env.ordersEmail || "").split("@")[1]?.toLowerCase();
  const response = await fetch("https://api.brevo.com/v3/senders", {
    headers: { "api-key": env.brevoApiKey },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new ApiError(502, `Brevo could not list senders (${response.status})`);
  const { senders = [] } = await response.json();
  return senders
    .filter(({ active, email }) => active && domain && email.toLowerCase().endsWith(`@${domain}`))
    .map(({ name, email }) => ({ name, email: email.toLowerCase() }));
};

const wrapEmailLayout = ({ eyebrow, title, intro, bodyHtml, ctaHtml, footerNote, unsubscribeUrl, sender = ORDERS_SENDER }) => `
  <div style="margin:0;padding:32px 14px;background:${BRAND.bg};color:${BRAND.ink};font-family:'DM Sans',Arial,'Helvetica Neue',Helvetica,sans-serif;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:640px;margin:0 auto;background:${BRAND.panel};border:1px solid ${BRAND.border};border-radius:16px;overflow:hidden;">
      <tr>
        <td style="padding:24px 24px 8px 24px;border-bottom:1px solid ${BRAND.border};">
          <p style="margin:0 0 8px 0;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:${BRAND.muted};font-family:'DM Sans',Arial,sans-serif;">${escapeHtml(
            BRAND.tagline
          )}</p>
          <h1 style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:28px;line-height:1.2;color:${BRAND.ink};font-weight:700;">${escapeHtml(
            BRAND.name
          )}</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:22px 24px 8px 24px;">
          ${eyebrow ? `<p style="margin:0 0 10px 0;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:${BRAND.muted};font-family:'DM Sans',Arial,sans-serif;">${escapeHtml(eyebrow)}</p>` : ""}
          <h2 style="margin:0 0 12px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:24px;line-height:1.25;color:${BRAND.ink};">${escapeHtml(title)}</h2>
          <p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:${BRAND.muted};">${escapeHtml(intro)}</p>
          ${bodyHtml || ""}
          ${ctaHtml || ""}
          ${
            footerNote
              ? `<p style="margin:20px 0 0 0;font-size:12px;line-height:1.6;color:${BRAND.muted};">${escapeHtml(footerNote)}</p>`
              : ""
          }
        </td>
      </tr>
      <tr>
        <td style="padding:16px 24px 22px 24px;border-top:1px solid ${BRAND.border};">
          <p style="margin:0;font-size:12px;line-height:1.6;color:${BRAND.muted};">
            ${escapeHtml(signOff(sender))}
          </p>
          <p style="margin:6px 0 0 0;font-size:12px;line-height:1.6;color:${BRAND.muted};">
            Curated fragrances. Four identities, one house.
          </p>
          ${
            unsubscribeUrl
              ? `<p style="margin:6px 0 0 0;font-size:12px;line-height:1.6;color:${BRAND.muted};"><a href="${escapeHtml(unsubscribeUrl)}" style="color:${BRAND.muted};">Unsubscribe / إلغاء الاشتراك</a></p>`
              : ""
          }
        </td>
      </tr>
    </table>
  </div>
`;

const formatCurrency = (amount) => currencyFormatter.format(Number(amount || 0));

const formatOrderDate = (value) => {
  const date = value instanceof Date ? value : new Date(value || Date.now());
  return dateFormatter.format(date);
};

const formatOrderNumber = (orderId) => {
  const raw = String(orderId || "").trim();
  if (!raw) return "";
  return `SCNT-${raw.slice(-8).toUpperCase()}`;
};

const formatShippingAddress = (address = {}) => {
  const lines = [
    address.fullName,
    address.phone,
    address.addressLine1,
    address.addressLine2,
    [address.city, address.postalCode].filter(Boolean).join(" "),
  ]
    .map((line) => String(line || "").trim())
    .filter(Boolean);

  return lines;
};

const buildOrderItemsHtml = (items = []) => {
  if (!items.length) {
    return `<p style="margin:0;font-size:14px;line-height:1.7;color:${BRAND.muted};">No item details were available for this order.</p>`;
  }

  return `
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;border-spacing:0 10px;">
      ${items
        .map(
          (item) => `
            <tr>
              <td style="padding:14px 16px;background:${BRAND.bg};border:1px solid ${BRAND.border};border-radius:12px;">
                <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
                  <tr>
                    <td style="vertical-align:top;">
                      <p style="margin:0 0 4px 0;font-size:15px;line-height:1.5;color:${BRAND.ink};font-weight:700;">${escapeHtml(
                        item.name
                      )}</p>
                      <p style="margin:0;font-size:13px;line-height:1.6;color:${BRAND.muted};">Qty ${escapeHtml(
                        item.quantity
                      )} ${item.unitPrice != null ? `&middot; ${escapeHtml(formatCurrency(item.unitPrice))} each` : ""}</p>
                    </td>
                    <td style="vertical-align:top;text-align:right;white-space:nowrap;">
                      <p style="margin:0;font-size:14px;line-height:1.6;color:${BRAND.ink};font-weight:700;">${escapeHtml(
                        formatCurrency(item.lineTotal)
                      )}</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          `
        )
        .join("")}
    </table>
  `;
};

const buildAddressHtml = (address = {}) => {
  const lines = formatShippingAddress(address);
  if (!lines.length) {
    return `<p style="margin:0;font-size:14px;line-height:1.7;color:${BRAND.muted};">No shipping address was attached to this order.</p>`;
  }

  return `
    <div style="padding:14px 16px;background:${BRAND.bg};border:1px solid ${BRAND.border};border-radius:12px;">
      ${lines
        .map(
          (line) => `<p style="margin:0 0 4px 0;font-size:14px;line-height:1.6;color:${BRAND.ink};">${escapeHtml(
            line
          )}</p>`
        )
        .join("")}
    </div>
  `;
};

const sendVerificationEmail = async ({ to, fullName, token }) => {
  const verificationUrl = getVerificationUrl(token);
  const fallbackText = `Use this verification token: ${token}`;
  const actionText = verificationUrl || fallbackText;
  const recipient = fullName || "there";

  const subject = "Welcome to SCNT.eg - Verify your email";
  const text = [
    `Hi ${recipient},`,
    "",
    "Welcome to SCNT.eg.",
    "Please verify your email to secure your account and receive tailored offers.",
    actionText,
    "",
    "You can still use your account before verification.",
    "If you did not create this account, you can ignore this message.",
    "",
    signOff(SUPPORT_SENDER),
  ].join("\n");
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:${BRAND.ink};">Hi ${escapeHtml(recipient)},</p>
    <p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:${BRAND.ink};">
      Welcome to SCNT.eg. Verify your email to secure your account and unlock newsletter drops, curated offers, and promo-code updates.
    </p>
    ${
      !verificationUrl
        ? `<p style="margin:0 0 14px 0;padding:12px 14px;background:${BRAND.bg};border:1px solid ${BRAND.border};border-radius:10px;font-size:14px;color:${BRAND.ink};">
             Your verification token: <strong>${escapeHtml(token)}</strong>
           </p>`
        : ""
    }
  `;
  const ctaHtml = verificationUrl
    ? `<p style="margin:18px 0 0 0;">
         <a href="${verificationUrl}" style="display:inline-block;background:${BRAND.accent};color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:10px;font-size:14px;font-weight:700;">
           Verify my email
         </a>
       </p>`
    : "";
  const footerNote = "You can verify now or later. Your account remains active.";
  const html = wrapEmailLayout({
    sender: SUPPORT_SENDER,
    eyebrow: "Account security",
    title: "Verify your email address",
    intro: "A quick verification keeps your profile safe and ensures you never miss exclusive SCNT releases.",
    bodyHtml,
    ctaHtml,
    footerNote,
  });

  return sendEmail({ to, sender: SUPPORT_SENDER, subject, text, html });
};

const sendPasswordResetEmail = async ({ to, fullName, token, expiresInMinutes }) => {
  const baseUrl = (env.clientBaseUrl || "https://www.scnt-eg.me").replace(/\/+$/, "");
  // In the #fragment, which browsers never send, so the token stays out of access logs and visit tracking
  const resetUrl = `${baseUrl}/reset-password#token=${token}`;
  const recipient = fullName || "there";
  const instructions = `Choose a new password with the link below. It works once and expires in ${expiresInMinutes} minutes.`;
  const footerNote =
    "If you did not ask for this, you can ignore this email. Your password stays the same.";

  const html = wrapEmailLayout({
    sender: SUPPORT_SENDER,
    eyebrow: "Account security",
    title: "Reset your password",
    intro: `Hi ${recipient}, we received a request to reset your SCNT.eg password.`,
    bodyHtml: `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:${BRAND.ink};">${instructions}</p>`,
    ctaHtml: `<p style="margin:18px 0 0 0;">
         <a href="${resetUrl}" style="display:inline-block;background:${BRAND.accent};color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:10px;font-size:14px;font-weight:700;">
           Choose a new password
         </a>
       </p>`,
    footerNote,
  });
  const text = [`Hi ${recipient},`, "", instructions, resetUrl, "", footerNote, "", signOff(SUPPORT_SENDER)].join("\n");

  return sendEmail({ to, sender: SUPPORT_SENDER, subject: "Reset your SCNT.eg password", text, html });
};

const sendPastPurchaseCodeEmail = async ({ to, code, expiresInMinutes }) => {
  const intro = "Enter this code on your SCNT.eg profile to add your past purchases and their reward points to your account.";
  const expiry = `The code works once and expires in ${expiresInMinutes} minutes.`;
  const footerNote = "If you did not ask for this, ignore this email and do not share the code. Nothing will change.";
  const html = wrapEmailLayout({
    sender: SUPPORT_SENDER,
    eyebrow: "SCNT Circle",
    title: "Confirm your past purchases",
    intro,
    bodyHtml: `<p style="margin:0 0 14px 0;font-size:30px;font-weight:700;letter-spacing:6px;color:${BRAND.ink};">${code}</p>
      <p style="margin:0;font-size:15px;line-height:1.65;color:${BRAND.ink};">${expiry}</p>`,
    ctaHtml: "",
    footerNote,
  });
  const text = [intro, "", code, "", expiry, "", footerNote, "", signOff(SUPPORT_SENDER)].join("\n");

  return sendEmail({ to, sender: SUPPORT_SENDER, subject: "Your SCNT.eg confirmation code", text, html });
};

const sendPromotionalEmail = async ({ to, userId, subject, preheader, contentHtml }) => {
  const unsubscribeUrl = buildUnsubscribeUrl(userId);
  const safeSubject = String(subject || "").trim() || "New SCNT.eg Offer";
  const safePreheader = String(preheader || "").trim() || "Exclusive updates from House of SCNT.";
  const text = `${safePreheader}\n\n${(contentHtml || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()}\n\n${signOff(MARKETING_SENDER)}\n\nUnsubscribe: ${unsubscribeUrl}`;
  const bodyHtml = `
    <div style="margin:0 0 14px 0;padding:14px;border:1px solid ${BRAND.border};border-radius:12px;background:${BRAND.bg};">
      <p style="margin:0;font-size:14px;line-height:1.6;color:${BRAND.muted};">${escapeHtml(safePreheader)}</p>
    </div>
    <div style="font-size:15px;line-height:1.7;color:${BRAND.ink};">
      ${contentHtml || ""}
    </div>
  `;
  const html = wrapEmailLayout({
    sender: MARKETING_SENDER,
    eyebrow: "Newsletter & offers",
    title: safeSubject,
    intro: "Fresh drops, limited offers, and promo-code moments selected for your SCNT journey.",
    bodyHtml,
    ctaHtml: "",
    footerNote: "If this campaign includes a promo code, apply it at checkout before expiry.",
    unsubscribeUrl,
  });

  return sendEmail({
    to,
    sender: MARKETING_SENDER,
    subject: safeSubject,
    text,
    html,
  });
};

/** Alerts the store owner about a new online order. */
const sendNewOrderNotificationEmail = async ({ order, customerName, customerEmail, items }) => {
  if (!env.orderNotifyEmail) {
    console.warn("ORDER_NOTIFY_EMAIL is not set; new-order alerts are not being sent.");
  }
  const orderNumber = formatOrderNumber(order._id);
  const total = formatCurrency(order.total);
  const details = [
    `Customer: ${customerName}`,
    `Email: ${customerEmail || "-"}`,
    `Phone: ${order.customerPhone}`,
    `Subtotal: ${formatCurrency(order.subtotal)}`,
    `Shipping: ${formatCurrency(order.shipping)}`,
    `Discount: ${formatCurrency(order.discount)}${order.promoCode ? ` (${order.promoCode})` : ""}`,
    `Total: ${total}`,
  ];

  return sendEmail({
    to: env.orderNotifyEmail,
    subject: `New order ${orderNumber} - ${total}`,
    text: [
      ...details,
      "",
      "Items:",
      ...items.map((item) => `- ${item.name} x${item.quantity} (${formatCurrency(item.lineTotal)})`),
      "",
      "Shipping Address:",
      ...formatShippingAddress(order.address),
    ].join("\n"),
    html: wrapEmailLayout({
      eyebrow: "New order",
      title: `${orderNumber} - ${total}`,
      intro: `Placed on ${formatOrderDate(order.createdAt)}.`,
      bodyHtml: `
        <p style="margin:0 0 18px 0;font-size:14px;line-height:1.7;color:${BRAND.ink};">${details
          .map(escapeHtml)
          .join("<br>")}</p>
        ${buildOrderItemsHtml(items)}
        <div style="margin:18px 0 0 0;">${buildAddressHtml(order.address)}</div>
      `,
    }),
  });
};

const sendOrderConfirmationEmail = async ({
  to,
  customerName,
  orderNumber,
  orderDate,
  items,
  subtotal,
  shipping,
  discount,
  total,
  shippingAddress,
  pointsEarned = 0,
}) => {
  const pointsLine =
    pointsEarned > 0
      ? `Once it ships, this order adds ${pointsEarned} points to your SCNT Circle. See your rewards in your profile.`
      : "";
  const safeCustomerName = String(customerName || "there").trim() || "there";
  const safeOrderNumber = formatOrderNumber(orderNumber);
  const safeOrderDate = formatOrderDate(orderDate);
  const itemRows = Array.isArray(items)
    ? items.map((item) => ({
        name: item.name,
        quantity: Number(item.quantity || 0),
        unitPrice: item.unitPrice,
        lineTotal: Number(item.lineTotal || 0),
      }))
    : [];

  const text = [
    `Thank you for your order, ${safeCustomerName}.`,
    "",
    "Your selection has been received and is now being carefully prepared.",
    "",
    `Order Number: ${safeOrderNumber}`,
    `Date: ${safeOrderDate}`,
    "",
    "Items:",
    ...itemRows.map((item) => `- ${item.name} x${item.quantity} (${formatCurrency(item.lineTotal)})`),
    "",
    `Subtotal: ${formatCurrency(subtotal)}`,
    `Shipping: ${formatCurrency(shipping)}`,
    `Discount: ${formatCurrency(discount)}`,
    `Total: ${formatCurrency(total)}`,
    "",
    "Shipping Address:",
    ...formatShippingAddress(shippingAddress),
    "",
    "We will notify you once your order has been dispatched.",
    ...(pointsLine ? [pointsLine] : []),
    "If you have any questions, feel free to reply to this email.",
    "",
    "Not just a scent.",
    "An identity.",
    "",
    signOff(ORDERS_SENDER),
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:15px;line-height:1.7;color:${BRAND.ink};">Thank you for your order, ${escapeHtml(
      safeCustomerName
    )}.</p>
    <p style="margin:0 0 14px 0;font-size:15px;line-height:1.7;color:${BRAND.ink};">Your selection has been received and is now being carefully prepared.</p>
    <p style="margin:0 0 14px 0;font-size:15px;line-height:1.7;color:${BRAND.muted};">At SCNT.eg, every detail matters from composition to delivery. Your fragrance will be handled with precision to ensure it reaches you exactly as intended.</p>
    <div style="margin:18px 0;padding:16px 18px;border:1px solid ${BRAND.border};border-radius:14px;background:linear-gradient(180deg, ${BRAND.bg} 0%, #ffffff 100%);">
      <p style="margin:0 0 12px 0;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:${BRAND.muted};">Order Summary</p>
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;">
        <tr>
          <td style="padding:0 0 10px 0;font-size:13px;line-height:1.6;color:${BRAND.muted};">Order Number</td>
          <td style="padding:0 0 10px 0;font-size:13px;line-height:1.6;color:${BRAND.ink};text-align:right;font-weight:700;">${escapeHtml(
            safeOrderNumber
          )}</td>
        </tr>
        <tr>
          <td style="padding:0 0 10px 0;font-size:13px;line-height:1.6;color:${BRAND.muted};">Date</td>
          <td style="padding:0 0 10px 0;font-size:13px;line-height:1.6;color:${BRAND.ink};text-align:right;font-weight:700;">${escapeHtml(
            safeOrderDate
          )}</td>
        </tr>
      </table>
    </div>
    <div style="margin:0 0 18px 0;">
      <p style="margin:0 0 10px 0;font-size:13px;letter-spacing:0.12em;text-transform:uppercase;color:${BRAND.muted};">Items</p>
      ${buildOrderItemsHtml(itemRows)}
    </div>
    <div style="margin:0 0 18px 0;padding:16px 18px;border:1px solid ${BRAND.border};border-radius:14px;background:${BRAND.panel};">
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;">
        <tr>
          <td style="padding:0 0 8px 0;font-size:13px;line-height:1.6;color:${BRAND.muted};">Subtotal</td>
          <td style="padding:0 0 8px 0;font-size:13px;line-height:1.6;color:${BRAND.ink};text-align:right;">${escapeHtml(
            formatCurrency(subtotal)
          )}</td>
        </tr>
        <tr>
          <td style="padding:0 0 8px 0;font-size:13px;line-height:1.6;color:${BRAND.muted};">Shipping</td>
          <td style="padding:0 0 8px 0;font-size:13px;line-height:1.6;color:${BRAND.ink};text-align:right;">${escapeHtml(
            formatCurrency(shipping)
          )}</td>
        </tr>
        <tr>
          <td style="padding:0 0 8px 0;font-size:13px;line-height:1.6;color:${BRAND.muted};">Discount</td>
          <td style="padding:0 0 8px 0;font-size:13px;line-height:1.6;color:${BRAND.ink};text-align:right;">${escapeHtml(
            formatCurrency(discount)
          )}</td>
        </tr>
        <tr>
          <td style="padding:10px 0 0 0;font-size:15px;line-height:1.6;color:${BRAND.ink};font-weight:700;border-top:1px solid ${BRAND.border};">Total</td>
          <td style="padding:10px 0 0 0;font-size:15px;line-height:1.6;color:${BRAND.ink};text-align:right;font-weight:700;border-top:1px solid ${BRAND.border};">${escapeHtml(
            formatCurrency(total)
          )}</td>
        </tr>
      </table>
    </div>
    <div style="margin:0 0 18px 0;">
      <p style="margin:0 0 10px 0;font-size:13px;letter-spacing:0.12em;text-transform:uppercase;color:${BRAND.muted};">Shipping Address</p>
      ${buildAddressHtml(shippingAddress)}
    </div>
    <p style="margin:0 0 12px 0;font-size:15px;line-height:1.7;color:${BRAND.ink};">We will notify you once your order has been dispatched.</p>
    ${pointsLine ? `<p style="margin:0 0 12px 0;font-size:15px;line-height:1.7;color:${BRAND.ink};">${pointsLine}</p>` : ""}
    <p style="margin:0 0 20px 0;font-size:15px;line-height:1.7;color:${BRAND.muted};">If you have any questions, feel free to reply to this email.</p>
    <div style="padding:16px 18px;border-radius:14px;background:${BRAND.bg};border:1px solid ${BRAND.border};text-align:center;">
      <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:28px;line-height:1.1;color:${BRAND.ink};">Not just a scent.</p>
      <p style="margin:4px 0 0 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:28px;line-height:1.1;color:${BRAND.ink};">An identity.</p>
      <p style="margin:10px 0 0 0;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:${BRAND.muted};">✦ SCNT.eg</p>
    </div>
  `;

  const html = wrapEmailLayout({
    eyebrow: "Order confirmation",
    title: "Your order has been received",
    intro: "We’re preparing your selection with the same attention to detail that shapes every SCNT.eg fragrance.",
    bodyHtml,
    ctaHtml: "",
    footerNote: "Track your account for order updates and dispatch notifications.",
  });

  return sendEmail({ to, subject: `SCNT.eg order confirmation ${safeOrderNumber}`, text, html });
};

/** Tells the customer their order shipped or was delivered. */
const sendOrderStatusEmail = async ({ to, customerName, orderNumber, status, expectedDelivery, note }) => {
  const delivered = status === "DELIVERED";
  const safeOrderNumber = formatOrderNumber(orderNumber);
  const title = delivered ? "Your order has been delivered" : "Your order is on its way";
  const intro = `Hi ${customerName || "there"}, order ${safeOrderNumber} ${
    delivered ? "has been delivered. We hope you enjoy your fragrance." : "has been shipped."
  }`;
  const details = [
    // Stored as a plain calendar day at UTC midnight.
    !delivered && expectedDelivery
      ? `Expected delivery: ${new Date(expectedDelivery).toLocaleDateString("en-EG", { dateStyle: "long", timeZone: "UTC" })}`
      : "",
    note || "",
  ].filter(Boolean);
  const footerNote = "Follow your order any time under My Orders in your SCNT.eg profile.";

  return sendEmail({
    to,
    subject: `${title} - ${safeOrderNumber}`,
    text: [intro, ...details, footerNote, signOff(ORDERS_SENDER)].join("\n\n"),
    html: wrapEmailLayout({
      eyebrow: "Order update",
      title,
      intro,
      bodyHtml: details
        .map(
          (line) =>
            `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:${BRAND.ink};white-space:pre-line;">${escapeHtml(line)}</p>`
        )
        .join(""),
      footerNote,
    }),
  });
};

const sendAbandonedCartRecoveryEmail = async ({
  to,
  customerName,
  items,
  total,
  recoveryUrl,
}) => {
  const safeCustomerName = String(customerName || "there").trim() || "there";
  const itemRows = Array.isArray(items)
    ? items.map((item) => ({
        name: item.name,
        quantity: Number(item.quantity || 1),
        unitPrice: item.unitPrice,
        lineTotal: Number(item.lineTotal || (item.unitPrice ? item.unitPrice * item.quantity : 0)),
      }))
    : [];

  const safeTotal = Number(total || 0);
  const safeRecoveryUrl = String(recoveryUrl || "").trim() || (env.clientBaseUrl ? `${env.clientBaseUrl}/cart` : "https://www.scnt-eg.me/cart");

  const text = [
    `Hi ${safeCustomerName},`,
    "",
    "We noticed you left something exceptional in your cart at SCNT.eg.",
    "Your curated selection is reserved for a short time so you won't miss your preferred fragrance.",
    "",
    "Items in your cart:",
    ...itemRows.map((item) => `- ${item.name} x${item.quantity} (${formatCurrency(item.lineTotal)})`),
    "",
    `Estimated Total: ${formatCurrency(safeTotal)}`,
    "",
    `Complete your order here: ${safeRecoveryUrl}`,
    "",
    "Not just a scent. An identity.",
    "",
    signOff(MARKETING_SENDER),
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:15px;line-height:1.7;color:${BRAND.ink};">Hi ${escapeHtml(
      safeCustomerName
    )},</p>
    <p style="margin:0 0 14px 0;font-size:15px;line-height:1.7;color:${BRAND.ink};">We noticed you left your selection behind in your SCNT.eg bag.</p>
    <p style="margin:0 0 18px 0;font-size:15px;line-height:1.7;color:${BRAND.muted};">Each SCNT.eg fragrance is composed in limited artisanal batches. We’ve saved your bag so you can easily resume whenever you're ready.</p>
    <div style="margin:0 0 18px 0;">
      <p style="margin:0 0 10px 0;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:${BRAND.muted};">Items In Your Bag</p>
      ${buildOrderItemsHtml(itemRows)}
    </div>
    <div style="margin:0 0 20px 0;padding:14px 16px;border:1px solid ${BRAND.border};border-radius:12px;background:${BRAND.bg};">
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
        <tr>
          <td style="font-size:14px;color:${BRAND.muted};">Cart Total</td>
          <td style="font-size:16px;font-weight:700;color:${BRAND.ink};text-align:right;">${escapeHtml(
            formatCurrency(safeTotal)
          )}</td>
        </tr>
      </table>
    </div>
  `;

  const ctaHtml = `
    <p style="margin:24px 0 0 0;text-align:center;">
      <a href="${safeRecoveryUrl}" style="display:inline-block;background:${BRAND.accent};color:#ffffff;text-decoration:none;padding:14px 28px;border-radius:10px;font-size:14px;font-weight:700;letter-spacing:0.04em;">
        Complete Your Order
      </a>
    </p>
  `;

  const footerNote = "Need assistance or have questions about notes? Simply reply to this email.";

  const html = wrapEmailLayout({
    sender: MARKETING_SENDER,
    eyebrow: "Saved selection",
    title: "Your fragrance is waiting for you",
    intro: "Your selection remains in your cart. Return anytime to complete delivery.",
    bodyHtml,
    ctaHtml,
    footerNote,
  });

  return sendEmail({
    to,
    sender: MARKETING_SENDER,
    subject: `Complete your SCNT.eg selection - Your cart is waiting`,
    text,
    html,
  });
};

const sendPromotionDiscountEmail = async ({ to, campaign, promoCode, locale = "en" }) => {
  const isAr = locale === "ar";
  const safeCode = String(promoCode || campaign?.promoCode || "").trim().toUpperCase();

  const title = isAr
    ? campaign?.title?.ar || campaign?.title?.en || "عرض خاص من SCNT"
    : campaign?.title?.en || campaign?.title?.ar || "Special SCNT Offer";

  const intro = isAr
    ? campaign?.subtitle?.ar || campaign?.description?.ar || "إليك كود الخصم الحصري الخاص بك للاستمتاع بتشكيلتنا العطرية."
    : campaign?.subtitle?.en || campaign?.description?.en || "Here is your exclusive discount code to experience our curated fragrance extracts.";

  const discountBadge = isAr
    ? campaign?.discountHighlight?.ar || campaign?.badge?.ar || "كود خصم حصري"
    : campaign?.discountHighlight?.en || campaign?.badge?.en || "Exclusive Access";

  const discountDetail = campaign?.discountType === "PERCENTAGE"
    ? (isAr ? `خصم ${campaign.discountValue}% على طلبك` : `${campaign.discountValue}% off your order`)
    : (isAr ? `خصم بقيمة ${campaign.discountValue} ج.م` : `EGP ${campaign.discountValue} off your order`);

  const minSpendNote = campaign?.minSubtotal && Number(campaign.minSubtotal) > 0
    ? (isAr ? `الحد الأدنى للطلب: ${formatCurrency(campaign.minSubtotal)}` : `Minimum order subtotal: ${formatCurrency(campaign.minSubtotal)}`)
    : "";

  const expiryNote = campaign?.expiresAt
    ? (isAr ? `صالح حتى: ${formatOrderDate(campaign.expiresAt)}` : `Valid until: ${formatOrderDate(campaign.expiresAt)}`)
    : "";

  const customSubject = isAr ? campaign?.emailSubject?.ar : campaign?.emailSubject?.en;
  const subject = customSubject?.trim()
    ? customSubject.trim()
    : isAr
    ? `كود الخصم الخاص بك (${safeCode}) - بيت SCNT للعطور`
    : `Your House of SCNT Discount Code [${safeCode}]`;

  const baseUrl = (env.clientBaseUrl || "https://www.scnt-eg.me").replace(/\/+$/, "");
  const shopUrl = `${baseUrl}/shop?promo=${encodeURIComponent(safeCode)}`;

  const bodyHtml = `
    <div style="text-align:center;margin:18px 0 24px 0;">
      <p style="margin:0 0 8px 0;font-size:15px;line-height:1.7;color:${BRAND.ink};">
        ${escapeHtml(intro)}
      </p>
    </div>
    <div style="margin:20px auto;max-width:440px;padding:24px 20px;border:2px dashed #b59a57;border-radius:14px;background:#171412;color:#f6f3ef;text-align:center;">
      <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#d4af37;">
        ${escapeHtml(discountBadge)}
      </p>
      <div style="font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:700;letter-spacing:0.18em;color:#ffffff;margin:12px 0;padding:12px 18px;background:#2a2622;border-radius:8px;display:inline-block;border:1px solid #3d362f;">
        ${escapeHtml(safeCode)}
      </div>
      <p style="margin:8px 0 0 0;font-size:14px;font-weight:600;color:#c5a962;">
        ${escapeHtml(discountDetail)}
      </p>
      ${
        minSpendNote || expiryNote
          ? `<p style="margin:8px 0 0 0;font-size:12px;color:#a3988e;">
              ${[minSpendNote, expiryNote].filter(Boolean).map(escapeHtml).join(" · ")}
            </p>`
          : ""
      }
    </div>
    <p style="margin:20px 0 0 0;font-size:13px;line-height:1.6;color:${BRAND.muted};text-align:center;">
      ${
        isAr
          ? "أدخل الكود عند إتمام الطلب لتطبيق الخصم فوراً."
          : "Simply enter this code at checkout in the promo code field to apply your savings."
      }
    </p>
  `;

  const ctaHtml = `
    <p style="margin:26px 0 10px 0;text-align:center;">
      <a href="${shopUrl}" style="display:inline-block;background:#171412;color:#ffffff;text-decoration:none;padding:14px 34px;border-radius:10px;font-size:14px;font-weight:700;letter-spacing:0.04em;">
        ${isAr ? "تسوق المجموعات العطرية الآن" : "Explore The Collections & Shop"}
      </a>
    </p>
  `;

  const footerNote = isAr
    ? "إذا كان لديك أي استفسار حول النوتات أو الطلبات، يمكنك الرد على هذه الرسالة مباشرة."
    : "If you have questions about notes, bottle sizes, or artisanal extracts, simply reply to this email.";

  const html = wrapEmailLayout({
    sender: MARKETING_SENDER,
    eyebrow: isAr ? "عرض خاص" : "Private Invitation",
    title,
    intro: "",
    bodyHtml,
    ctaHtml,
    footerNote,
  });

  const text = `${title}\n\n${intro}\n\nPromo Code: ${safeCode}\nOffer: ${discountDetail}\n${minSpendNote ? minSpendNote + "\n" : ""}${expiryNote ? expiryNote + "\n" : ""}\nShop now: ${shopUrl}\n\n${signOff(MARKETING_SENDER)}`;

  return sendEmail({
    to,
    sender: MARKETING_SENDER,
    subject,
    text,
    html,
  });
};

module.exports = {
  escapeHtml,
  listSenders,
  sendEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendPastPurchaseCodeEmail,
  sendPromotionalEmail,
  sendPromotionDiscountEmail,
  sendOrderConfirmationEmail,
  sendNewOrderNotificationEmail,
  sendOrderStatusEmail,
  sendAbandonedCartRecoveryEmail,
};
