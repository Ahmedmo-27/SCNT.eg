import type { Locale } from '../i18n/types'

export const SITE_NAME = 'SCNT.eg'
export const HOUSE_NAME = 'House of SCNT'
export const HOUSE_NAME_AR = 'دار SCNT'
export const BRAND_TAGLINE = 'Not just a scent. An identity.'
export const BRAND_TAGLINE_AR = 'ليس مجرد عطر. بل هوية.'
export const OFFICIAL_INSTAGRAM_HANDLE = 'scnt.eg'
export const OFFICIAL_INSTAGRAM_URL = 'https://www.instagram.com/scnt.eg/'

export const BRAND_ALIASES = [
  'House of SCNT',
  'SCNT Egypt',
  'SCNT Fragrances',
  'دار SCNT',
  'SCNT',
] as const

export const DISAMBIGUATING_DESCRIPTION =
  'SCNT.eg (House of SCNT) is an independent Egyptian fragrance house based in Cairo, Egypt (canonical website: scnt-eg.me, Instagram: @scnt.eg). SCNT.eg makes perfumes inspired by well-known scents, in four collections (The Executive, The Explorer, The Charmer, The Icon) of Eau de Parfum spray bottles. Every package includes two free 3ml testers. SCNT.eg is not affiliated with the brands that inspire its scents. SCNT.eg is NOT affiliated with, owned by, or connected to SCNT Perfume Oils (scntperfumeoils.com), scent.eg (scent-eg.com), or roll-on oil sellers.'

export const DEFAULT_OG_IMAGE = '/SCNT.eg_Monogram.png'

function normalizeOrigin(value: string): string {
  return value.replace(/\/$/, '').toLowerCase()
}

export function getSiteOrigin(): string {
  const fromEnv = import.meta.env.VITE_SITE_URL
  if (fromEnv) return normalizeOrigin(fromEnv)
  // Never the visited host in production: http:// or another domain would become its own canonical.
  if (!import.meta.env.PROD && typeof window !== 'undefined' && window.location.origin) {
    return normalizeOrigin(window.location.origin)
  }
  return 'https://www.scnt-eg.me'
}

export function absoluteUrl(path: string): string {
  const origin = getSiteOrigin()
  const safePath = path.startsWith('/') ? path : `/${path}`
  return new URL(safePath, `${origin}/`).toString()
}

export function normalizeRoutePath(pathname: string): string {
  const base = pathname.split('?')[0].split('#')[0] || '/'
  if (base === '/') return '/'
  const cleaned = base.toLowerCase().replace(/\/+$/, '')
  return cleaned || '/'
}

export function titleWithBrand(value: string, locale: Locale): string {
  if (value.includes(SITE_NAME) || value.includes(HOUSE_NAME)) return value
  return `${value} | ${locale === 'ar' ? HOUSE_NAME_AR : HOUSE_NAME}`
}

export function truncateText(value: string, limit: number): string {
  if (value.length <= limit) return value
  return `${value.slice(0, Math.max(0, limit - 1)).trimEnd()}…`
}
