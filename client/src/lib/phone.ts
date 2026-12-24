/** The server decides: keep in step with server/src/utils/phone.js. */
export function isEgyptMobile(value: string): boolean {
  const digits = value
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf))
    .replace(/\D/g, '')
    .replace(/^(00)?20(?=0?1)/, '')
    .replace(/^0?1/, '01')
  return /^01[0125]\d{8}$/.test(digits)
}
