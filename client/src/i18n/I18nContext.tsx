import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { LANG_STORAGE_KEY } from './constants'
import { hasArabicUrl, isArabicPath, localizePath, stripLocale } from './localePath'
import { translations } from './translations'
import type { Locale } from './types'

function readStoredLocale(): Locale {
  try {
    return localStorage.getItem(LANG_STORAGE_KEY) === 'ar' ? 'ar' : 'en'
  } catch {
    return 'en'
  }
}

/** The address decides the language. Pages with one address for both use the saved choice. */
function readLocale(): Locale {
  const { pathname } = window.location
  if (isArabicPath(pathname)) return 'ar'
  return hasArabicUrl(pathname) ? 'en' : readStoredLocale()
}

function addressIn(locale: Locale): string {
  const { pathname, search, hash } = window.location
  return `${localizePath(stripLocale(pathname), locale)}${search}${hash}`
}

function readInitialLocale(): Locale {
  // Visitors who chose Arabic before keep it when they open an English address.
  if (readStoredLocale() === 'ar') window.history.replaceState(window.history.state, '', addressIn('ar'))
  return readLocale()
}

function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template
  let s = template
  for (const [k, v] of Object.entries(vars)) {
    s = s.split(`{{${k}}}`).join(String(v))
  }
  return s
}

export type I18nContextValue = {
  locale: Locale
  setLocale: (l: Locale) => void
  t: (key: string, vars?: Record<string, string | number>) => string
}

const I18nContext = createContext<I18nContextValue | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readInitialLocale)

  useEffect(() => {
    document.documentElement.lang = locale === 'ar' ? 'ar' : 'en'
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr'
    try {
      localStorage.setItem(LANG_STORAGE_KEY, locale)
    } catch {
      /* ignore */
    }
  }, [locale])

  useEffect(() => {
    // Back and Forward can cross from one language to the other.
    const onPopState = () => setLocaleState(readLocale())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const setLocale = useCallback((l: Locale) => {
    const to = addressIn(l)
    if (to !== addressIn(readLocale())) window.history.pushState(null, '', to)
    setLocaleState(l)
  }, [])

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      const raw = translations[locale][key] ?? translations.en[key] ?? key
      return interpolate(raw, vars)
    },
    [locale],
  )

  const value = useMemo<I18nContextValue>(
    () => ({ locale, setLocale, t }),
    [locale, setLocale, t],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used within I18nProvider')
  return ctx
}
