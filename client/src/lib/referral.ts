const REFERRAL_KEY = 'scnt-referral'

/** Remembers the code from a friend's link (?ref=CODE) until checkout. Same shape as the codes the server makes. */
export function captureReferral(): void {
  try {
    const code = new URLSearchParams(window.location.search).get('ref') ?? ''
    if (/^[2-9A-HJKMNP-Z]{6}$/.test(code)) localStorage.setItem(REFERRAL_KEY, code)
  } catch {
    /* ignore */
  }
}

export function getStoredReferral(): string {
  try {
    return localStorage.getItem(REFERRAL_KEY) ?? ''
  } catch {
    return ''
  }
}

export function clearStoredReferral(): void {
  try {
    localStorage.removeItem(REFERRAL_KEY)
  } catch {
    /* ignore */
  }
}
