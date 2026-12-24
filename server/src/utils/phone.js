const toWesternDigits = (value) =>
  String(value || "").replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf));

/** Egyptian mobile as 01xxxxxxxxx, or "" if it is not one. Accepts +20, spaces and Arabic digits. */
const normalizeEgyptMobile = (value) => {
  const digits = toWesternDigits(value).replace(/\D/g, "").replace(/^(00)?20(?=0?1)/, "").replace(/^0?1/, "01");
  return /^01[0125]\d{8}$/.test(digits) ? digits : "";
};

/** Matches a stored number whatever spacing and prefix it was typed with; null when too short to identify anyone. */
const phonePattern = (value) => {
  const digits = toWesternDigits(value).replace(/\D/g, "").slice(-10);
  return digits.length === 10 ? new RegExp(`${digits.split("").join("\\D*")}\\D*$`) : null;
};

module.exports = { normalizeEgyptMobile, phonePattern };
