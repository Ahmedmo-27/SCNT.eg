import { locationLabel } from '../data/egyptLocations'
import type { Locale } from '../i18n/types'
import type { AuthUser } from '../services/authApi'

/** Isolates each part, so an address typed in English keeps its word order inside Arabic text. */
export function joinParts(parts: (string | undefined)[], locale: Locale): string | null {
  const filled = parts.filter((p): p is string => Boolean(p?.trim()))
  return filled.length > 0 ? filled.map((p) => `\u2068${p}\u2069`).join(locale === 'ar' ? '، ' : ', ') : null
}

export function addressParts(addr: NonNullable<AuthUser['address']>, locale: Locale): (string | undefined)[] {
  return [
    addr.addressLine1,
    locationLabel(addr.city?.trim() ?? '', locale),
    locationLabel(addr.addressLine2?.trim() ?? '', locale),
    addr.postalCode,
  ]
}
