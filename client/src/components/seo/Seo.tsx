import { useEffect } from 'react'
import {
  DEFAULT_OG_IMAGE,
  absoluteUrl,
  normalizeRoutePath,
  titleWithBrand,
  truncateText,
  HOUSE_NAME,
  SITE_NAME,
} from '../../seo/site'
import { useI18n } from '../../i18n/I18nContext'
import { hasArabicUrl, localizePath } from '../../i18n/localePath'

type SeoProps = {
  title: string
  description: string
  path: string
  image?: string
  type?: 'website' | 'product' | 'article'
  noindex?: boolean
  jsonLd?: Array<Record<string, unknown>>
}

function upsertMeta(attrName: 'name' | 'property', attrVal: string, content: string): HTMLMetaElement {
  const selector = `meta[${attrName}="${attrVal}"]`
  const existing = Array.from(document.head.querySelectorAll(selector))
  let el = existing[0] as HTMLMetaElement | undefined
  for (let i = 1; i < existing.length; i++) {
    existing[i].remove()
  }
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attrName, attrVal)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
  el.setAttribute('data-scnt-seo', 'true')
  return el
}

function upsertLink(rel: string, href: string, attrs?: Record<string, string>): HTMLLinkElement {
  const existing = Array.from(document.head.querySelectorAll(`link[rel="${rel}"]`))
  let el = existing[0] as HTMLLinkElement | undefined
  for (let i = 1; i < existing.length; i++) {
    existing[i].remove()
  }
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', rel)
    document.head.appendChild(el)
  }
  el.setAttribute('href', href)
  if (attrs) {
    Object.entries(attrs).forEach(([k, v]) => el!.setAttribute(k, v))
  }
  el.setAttribute('data-scnt-seo', 'true')
  return el
}

/** `upsertLink` keeps one link per rel, and these are three. */
function setAlternates(path: string | null) {
  document.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((el) => el.remove())
  if (!path) return
  for (const [lang, href] of [['en', path], ['ar', localizePath(path, 'ar')], ['x-default', path]]) {
    const el = document.createElement('link')
    el.rel = 'alternate'
    el.hreflang = lang
    el.href = absoluteUrl(href)
    document.head.appendChild(el)
  }
}

export function Seo({
  title,
  description,
  path,
  image,
  type = 'website',
  noindex = false,
  jsonLd = [],
}: SeoProps) {
  const { locale } = useI18n()

  useEffect(() => {
    const normalizedPath = normalizeRoutePath(path)
    const canonical = absoluteUrl(localizePath(normalizedPath, locale))
    const ogImage = image ? absoluteUrl(image) : absoluteUrl(DEFAULT_OG_IMAGE)
    const cleanTitle = truncateText(titleWithBrand(title, locale), 65)
    const ogImageAlt = image ? cleanTitle : `${HOUSE_NAME} Monogram`
    const cleanDescription = truncateText(description, 160)
    const robots = noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large'
    const localeOg = locale === 'ar' ? 'ar_EG' : 'en_US'
    const localeAlt = locale === 'ar' ? 'en_US' : 'ar_EG'

    document.title = cleanTitle

    upsertMeta('name', 'description', cleanDescription)
    upsertMeta('name', 'robots', robots)
    upsertMeta('name', 'googlebot', robots)
    upsertLink('canonical', canonical)
    setAlternates(!noindex && hasArabicUrl(normalizedPath) ? normalizedPath : null)
    upsertMeta('property', 'og:locale', localeOg)
    upsertMeta('property', 'og:locale:alternate', localeAlt)
    upsertMeta('property', 'og:type', type)
    upsertMeta('property', 'og:site_name', `${HOUSE_NAME} (${SITE_NAME})`)
    upsertMeta('property', 'og:title', cleanTitle)
    upsertMeta('property', 'og:description', cleanDescription)
    upsertMeta('property', 'og:url', canonical)
    upsertMeta('property', 'og:image', ogImage)
    upsertMeta('property', 'og:image:secure_url', ogImage)
    if (image) {
      // These describe the default monogram only.
      document.head
        .querySelectorAll('meta[property="og:image:type"], meta[property="og:image:width"], meta[property="og:image:height"]')
        .forEach((el) => el.remove())
    } else {
      upsertMeta('property', 'og:image:type', 'image/png')
      upsertMeta('property', 'og:image:width', '858')
      upsertMeta('property', 'og:image:height', '684')
    }
    upsertMeta('property', 'og:image:alt', ogImageAlt)
    upsertMeta('name', 'twitter:card', 'summary_large_image')
    upsertMeta('name', 'twitter:title', cleanTitle)
    upsertMeta('name', 'twitter:description', cleanDescription)
    upsertMeta('name', 'twitter:image', ogImage)
    upsertMeta('name', 'twitter:image:alt', ogImageAlt)
    upsertLink('icon', absoluteUrl('/favicon-96.png'))
    upsertLink('apple-touch-icon', absoluteUrl('/apple-touch-icon.png'))

    if (import.meta.env.VITE_GSC_VERIFICATION) {
      upsertMeta('name', 'google-site-verification', import.meta.env.VITE_GSC_VERIFICATION)
    }

    // Clean up old LD+JSON scripts created by SCNT SEO
    const oldScripts = Array.from(document.head.querySelectorAll('script[data-scnt-seo-jsonld="true"]'))
    oldScripts.forEach((s) => s.remove())

    jsonLd.forEach((entry) => {
      const script = document.createElement('script')
      script.type = 'application/ld+json'
      script.setAttribute('data-scnt-seo', 'true')
      script.setAttribute('data-scnt-seo-jsonld', 'true')
      script.textContent = JSON.stringify(entry)
      document.head.appendChild(script)
    })
  }, [title, description, path, image, type, noindex, jsonLd, locale])

  return null
}
