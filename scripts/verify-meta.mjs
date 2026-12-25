import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const dist = path.resolve(__dirname, '../client/dist')
const routesToCheck = [
  'find-your-scnt',
  'shop',
  'shop/women',
  'shop/men',
  'collections',
  'about',
  'contact',
  'faqs',
  'terms-of-service',
  'product/azure-code',
  'collections/executive',
]
// '' is the home page, whose files are index.html and ar.html.
const pairsToCheck = ['', ...routesToCheck, 'refund-policy', 'privacy-policy']

let failed = false
const h1s = new Set()

// App-only pages and 404s fall back to this file, so it must not carry another page's text.
if (!fs.readFileSync(path.join(dist, 'shell.html'), 'utf8').includes('<div id="root"></div>')) {
  console.error('FAIL: shell.html is not empty')
  failed = true
}

for (const r of routesToCheck) {
  const file1 = path.join(dist, r, 'index.html')
  const file2 = path.join(dist, `${r}.html`)

  if (!fs.existsSync(file1)) {
    console.error(`Missing directory index: ${file1}`)
    failed = true
  }
  if (!fs.existsSync(file2)) {
    console.error(`Missing clean html: ${file2}`)
    failed = true
  }

  const content = fs.readFileSync(file1, 'utf8')
  const ogTitleMatch = content.match(/<meta property="og:title" content="([^"]+)"/)
  const ogImgMatch = content.match(/<meta property="og:image" content="([^"]+)"/)
  const ogUrlMatch = content.match(/<meta property="og:url" content="([^"]+)"/)
  const titleMatch = content.match(/<title>([^<]+)<\/title>/)
  const twImgMatch = content.match(/<meta name="twitter:image" content="([^"]+)"/)

  // What a crawler without JavaScript gets: one unique heading, and the right schema.
  const headings = content.match(/<h1>[^<]+<\/h1>/g) ?? []
  const types = [...content.matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/g)].map((m) => JSON.parse(m[1])['@type'])
  const wanted = ['Organization', 'WebSite']
  if (r === 'faqs' || r.startsWith('product/')) wanted.push('FAQPage')
  if (r.startsWith('product/')) wanted.push('Product')
  if (headings.length !== 1 || h1s.has(headings[0]) || wanted.some((w) => types.filter((x) => x === w).length !== 1)) {
    console.error(`FAIL: Crawler content for /${r}: ${headings.length} h1, schema ${types.join(', ')}`)
    failed = true
  }
  h1s.add(headings[0])

  console.log(`--- Route: /${r} ---`)
  console.log('Title:   ', titleMatch ? titleMatch[1] : 'NONE')
  console.log('OG Title:', ogTitleMatch ? ogTitleMatch[1] : 'NONE')
  console.log('OG Image:', ogImgMatch ? ogImgMatch[1] : 'NONE')
  console.log('TW Image:', twImgMatch ? twImgMatch[1] : 'NONE')
  console.log('OG URL:  ', ogUrlMatch ? ogUrlMatch[1] : 'NONE')

  if (!ogTitleMatch || !ogImgMatch || !ogImgMatch[1].startsWith('https://')) {
    console.error(`FAIL: Missing or invalid tags for route /${r}`)
    failed = true
  }
}

// Each English page and its Arabic twin.
const BASE_URL = 'https://www.scnt-eg.me'
const ARABIC = /[\u0600-\u06FF]/
const sitemap = fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8')
const attr = (html, pattern) => html.match(pattern)?.[1] ?? ''
const alternates = (html) =>
  [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => `${m[1]} ${m[2]}`).join('\n')

for (const r of pairsToCheck) {
  const enUrl = `${BASE_URL}${r && `/${r}`}`
  const arUrl = `${BASE_URL}/ar${r && `/${r}`}`
  const en = fs.readFileSync(path.join(dist, r ? `${r}.html` : 'index.html'), 'utf8')
  const ar = fs.readFileSync(path.join(dist, r ? `ar/${r}.html` : 'ar.html'), 'utf8')
  const expected = `en ${enUrl}\nar ${arUrl}\nx-default ${enUrl}`
  const schemas = [...ar.matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]))
  const translated = schemas.filter((s) => ['Product', 'FAQPage', 'BreadcrumbList'].includes(s['@type']))
  const checks = {
    'English lang': en.includes('<html lang="en">'),
    'Arabic lang and dir': ar.includes('<html lang="ar" dir="rtl">'),
    'English canonical': attr(en, /<link rel="canonical" href="([^"]+)"/) === enUrl,
    'Arabic canonical': attr(ar, /<link rel="canonical" href="([^"]+)"/) === arUrl,
    'Arabic og:url': attr(ar, /<meta property="og:url" content="([^"]+)"/) === arUrl,
    'English hreflang': alternates(en) === expected,
    'Arabic hreflang': alternates(ar) === expected,
    'Arabic title': ARABIC.test(attr(ar, /<title>([^<]+)</)),
    'Arabic description': ARABIC.test(attr(ar, /<meta name="description" content="([^"]+)"/)),
    'Arabic heading': ARABIC.test(attr(ar, /<h1>([^<]+)</)),
    // Links from Arabic text must stay in Arabic.
    'Arabic links': [...ar.matchAll(/<a href="(\/[^"]*)"/g)].every((m) => /^\/ar(\/|$)/.test(m[1])),
    'Arabic schema': translated.every((s) => ARABIC.test(s.name ?? s.mainEntity?.[0].name ?? s.itemListElement?.[0].name)),
    'Arabic schema count':
      translated.length === (r.startsWith('product/') ? 3 : r.startsWith('collections/') || r === 'faqs' ? 1 : 0),
    sitemap: [r ? enUrl : `${enUrl}/`, arUrl].every((url) => sitemap.includes(`<loc>${url}</loc>`)),
  }
  for (const [name, ok] of Object.entries(checks)) {
    if (ok) continue
    console.error(`FAIL: ${name} for /${r}`)
    failed = true
  }
}

// Pages with one address for both languages must not claim an Arabic version.
for (const r of ['cart', 'wishlist', 'review']) {
  if (fs.existsSync(path.join(dist, `ar/${r}.html`)) || alternates(fs.readFileSync(path.join(dist, `${r}.html`), 'utf8'))) {
    console.error(`FAIL: /${r} should not have an Arabic version`)
    failed = true
  }
}

if (!failed) {
  console.log('\n[PASS] ALL ROUTE METADATA & CARDS VERIFIED SUCCESSFULLY!')
  process.exit(0)
} else {
  console.error('\n[FAIL] Some route checks failed.')
  process.exit(1)
}
