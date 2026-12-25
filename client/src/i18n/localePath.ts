import type { Locale } from './types'

/** Pages with an Arabic URL. Cart, checkout, account, admin and other noindex pages keep one URL for both languages. */
const PUBLIC_PAGE =
  /^\/(?:(?:shop(?:\/(?:women|men))?|collections(?:\/[^/]+)?|product\/[^/]+|find-your-scnt|about|contact|faqs|terms-of-service|refund-policy|privacy-policy)\/?)?$/i

export function hasArabicUrl(path: string): boolean {
  return PUBLIC_PAGE.test(path)
}

export function isArabicPath(pathname: string): boolean {
  return /^\/ar(?:\/|$)/i.test(pathname)
}

/** `/ar/shop` becomes `/shop`. `/ar/cart` is not a page, so it is left as it is and shows the 404 page. */
export function stripLocale(pathname: string): string {
  if (!isArabicPath(pathname)) return pathname
  const rest = pathname.slice(3) || '/'
  return hasArabicUrl(rest) ? rest : pathname
}

/** `/shop` becomes `/ar/shop` in Arabic. Query strings and hashes are not accepted. */
export function localizePath(path: string, locale: Locale): string {
  if (locale !== 'ar' || !hasArabicUrl(path)) return path
  return path === '/' ? '/ar' : `/ar${path}`
}
