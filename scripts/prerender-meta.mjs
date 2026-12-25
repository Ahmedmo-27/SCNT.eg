import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { loadPageContent } from './prerender-content.mjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const require = createRequire(import.meta.url)

const BASE_URL = 'https://www.scnt-eg.me'
const DEFAULT_IMAGE = `${BASE_URL}/SCNT.eg_Monogram.png`
const DEFAULT_IMAGE_WIDTH = 858
const DEFAULT_IMAGE_HEIGHT = 684
const DEFAULT_IMAGE_ALT = 'House of SCNT Monogram'

const distDir = path.resolve(__dirname, '../client/dist')
const templatePath = path.join(distDir, 'index.html')

if (!fs.existsSync(templatePath)) {
  console.error(`[prerender-meta] Template file not found: ${templatePath}. Please run vite build first.`)
  process.exit(1)
}

// npm run build runs this twice, so keep the untouched template for the second run and for app-only pages.
const shellPath = path.join(distDir, 'shell.html')
if (!fs.existsSync(shellPath)) fs.copyFileSync(templatePath, shellPath)
const templateHtml = fs.readFileSync(shellPath, 'utf8')

// Load collections and products
const collectionsData = require('../server/seed/collections.data.js')
const productsData = require('../server/seed/products.data.js')

const collections = collectionsData.collections || []
const products = productsData.products || []

function escapeHtml(str) {
  if (!str) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Same cut as truncateText in client/src/seo/site.ts, so crawlers see one description.
function truncate(value, limit) {
  return value.length <= limit ? value : `${value.slice(0, limit - 1).trimEnd()}…`
}

function ensureAbsolute(urlPath) {
  if (!urlPath) return DEFAULT_IMAGE
  if (/^https?:\/\//i.test(urlPath)) return encodeURI(urlPath)
  const clean = urlPath.startsWith('/') ? urlPath : `/${urlPath}`
  return encodeURI(`${BASE_URL}${clean}`)
}

function replaceOrInsertMeta(html, {
  title,
  description,
  canonicalUrl,
  image = DEFAULT_IMAGE,
  imageWidth = DEFAULT_IMAGE_WIDTH,
  imageHeight = DEFAULT_IMAGE_HEIGHT,
  imageAlt = DEFAULT_IMAGE_ALT,
  type = 'website',
  noindex = false,
}) {
  let updated = html

  // 1. Title
  updated = updated.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`)

  // 2. Canonical
  updated = updated.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`
  )

  // 3. Description
  updated = updated.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtml(description)}" />`
  )

  if (noindex) {
    updated = updated.replace(
      /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
      '<meta name="robots" content="noindex, nofollow" />'
    )
  }

  // 4. og:type
  updated = updated.replace(
    /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:type" content="${escapeHtml(type)}" />`
  )

  // 5. og:title
  updated = updated.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${escapeHtml(title)}" />`
  )

  // 6. og:description
  updated = updated.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${escapeHtml(description)}" />`
  )

  // 7. og:url
  updated = updated.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`
  )

  // 8. og:image
  updated = updated.replace(
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image" content="${escapeHtml(image)}" />`
  )

  // 9. og:image:secure_url
  updated = updated.replace(
    /<meta\s+property="og:image:secure_url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image:secure_url" content="${escapeHtml(image)}" />`
  )

  // 10. og:image:type
  const imgType = image.endsWith('.jpg') || image.endsWith('.jpeg') ? 'image/jpeg' : 'image/png'
  updated = updated.replace(
    /<meta\s+property="og:image:type"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image:type" content="${imgType}" />`
  )

  // 11. og:image:width & og:image:height
  if (updated.includes('property="og:image:width"')) {
    updated = updated.replace(
      /<meta\s+property="og:image:width"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:image:width" content="${imageWidth}" />`
    )
  } else {
    updated = updated.replace(
      /(<meta\s+property="og:image:type"[^>]*>)/i,
      `$1\n    <meta property="og:image:width" content="${imageWidth}" />`
    )
  }

  if (updated.includes('property="og:image:height"')) {
    updated = updated.replace(
      /<meta\s+property="og:image:height"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:image:height" content="${imageHeight}" />`
    )
  } else {
    updated = updated.replace(
      /(<meta\s+property="og:image:width"[^>]*>)/i,
      `$1\n    <meta property="og:image:height" content="${imageHeight}" />`
    )
  }

  // The known size is the monogram's; a wrong size is worse than none.
  if (image !== DEFAULT_IMAGE) {
    updated = updated.replace(/\s*<meta\s+property="og:image:(?:width|height)"[^>]*>/gi, '')
  }

  // 12. og:image:alt
  if (updated.includes('property="og:image:alt"')) {
    updated = updated.replace(
      /<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />`
    )
  } else {
    updated = updated.replace(
      /(<meta\s+property="og:image:height"[^>]*>)/i,
      `$1\n    <meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />`
    )
  }

  // 13. twitter:title
  updated = updated.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`
  )

  // 14. twitter:description
  updated = updated.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`
  )

  // 15. twitter:image
  updated = updated.replace(
    /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`
  )

  // 16. twitter:image:alt
  updated = updated.replace(
    /<meta\s+name="twitter:image:alt"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image:alt" content="${escapeHtml(imageAlt)}" />`
  )

  return updated
}

const routes = [
  // Core pages
  {
    path: '/',
    title: 'House of SCNT | SCNT.eg Fragrances',
    description: 'Perfumes inspired by scents you already love, from House of SCNT (SCNT.eg) in Cairo. Two free 3ml testers in every package.',
  },
  {
    path: '/find-your-scnt',
    title: 'Find Your SCNT | House of SCNT',
    description: 'Discover your signature fragrance with SCNT.eg Matcher. Match your persona, occasion, and scent notes in Egypt.',
  },
  {
    path: '/shop',
    title: 'Shop Perfumes Online Egypt | House of SCNT',
    description: 'Explore SCNT.eg perfumes by collection, notes, and style. Find long-lasting fragrances crafted for modern Egyptian lifestyles.',
  },
  {
    path: '/shop/women',
    title: "Women's Perfumes in Egypt | House of SCNT",
    description: "Women's perfumes by SCNT.eg, inspired by scents you already love. Bright florals and warm ambers, delivered across Egypt with two free testers.",
  },
  {
    path: '/shop/men',
    title: "Men's Perfumes in Egypt | House of SCNT",
    description: "Men's perfumes by SCNT.eg, inspired by scents you already love. Crisp woods and clean musks, delivered across Egypt with two free testers.",
  },
  {
    path: '/collections',
    title: 'Fragrance Collections | House of SCNT',
    description: 'Discover the SCNT.eg fragrance collections and explore scent families designed around mood, identity, and everyday rituals.',
  },
  {
    path: '/about',
    title: 'About SCNT.eg | House of SCNT',
    description: 'The story behind SCNT.eg: perfumes made in Egypt, inspired by well-known scents, with free testers so you can be sure.',
  },
  {
    path: '/contact',
    title: 'Contact SCNT.eg | House of SCNT',
    description: 'Get in touch with SCNT.eg for fragrance support, order help, and product recommendations tailored to your scent preferences.',
  },
  {
    path: '/faqs',
    title: 'Frequently asked questions | House of SCNT',
    description: 'Frequently asked questions about House of SCNT (SCNT.eg) fragrances, shipping in Egypt, return policy, and what inspires each scent.',
  },

  // Legal & policy pages
  {
    path: '/terms-of-service',
    title: 'Terms of Service | House of SCNT',
    description: 'Read the SCNT.eg terms of service covering orders, payments, account use, and the rights and responsibilities of customers.',
  },
  {
    path: '/refund-policy',
    title: 'Refund Policy | House of SCNT',
    description: 'Learn SCNT.eg refund terms, return conditions, and how eligible products are reviewed and credited.',
  },
  {
    path: '/privacy-policy',
    title: 'Privacy Policy | House of SCNT',
    description: 'Understand how SCNT.eg collects, uses, and protects personal information when you visit and shop on our website.',
  },

  // Utility pages
  {
    path: '/cart',
    title: 'Shopping Cart | House of SCNT',
    description: 'Review your selected SCNT.eg fragrances before checkout.',
    noindex: true,
  },
  {
    path: '/wishlist',
    title: 'Your Wishlist | House of SCNT',
    description: 'Save your favorite SCNT.eg fragrances for later.',
    noindex: true,
  },
  {
    path: '/review',
    title: 'Customer Reviews | House of SCNT',
    description: 'Share your thoughts about SCNT.eg fragrances and rate the products you love.',
    noindex: true,
  },
]

// Add Collection detail pages
for (const c of collections) {
  const slug = c.slug || c.id
  const cover = c.coverImage || c.mainImage || '/SCNT.eg_Monogram.png'
  routes.push({
    path: `/collections/${slug}`,
    title: `${c.name} Fragrance Collection | House of SCNT`,
    description: `${c.name} by SCNT.eg. ${c.tagline} Explore signature perfumes, scent notes, and identity-led fragrance stories in Egypt.`,
    image: ensureAbsolute(cover),
    imageAlt: `${c.name} - House of SCNT`,
  })
}

// Add Product detail pages
for (const p of products) {
  const slug = p.slug || p._id
  const mainImage = (p.images && p.images[0]) || '/SCNT.eg_Monogram.png'
  routes.push({
    path: `/product/${slug}`,
    title: `${p.name} Perfume in Egypt | House of SCNT`,
    description: `${p.name} by SCNT.eg. Inspired by ${p.inspired_from}. Top notes: ${p.topNotes.join(', ')}. Heart notes: ${p.heartNotes.join(', ')}. Base notes: ${p.baseNotes.join(', ')}.`,
    image: ensureAbsolute(mainImage),
    imageAlt: `${p.name} - House of SCNT Fragrances`,
    type: 'product',
  })
}

const pageContent = await loadPageContent({ collections, products })

let generatedCount = 0

const arabicPath = (urlPath) => (urlPath === '/' ? '/ar' : `/ar${urlPath}`)
const pageUrl = (urlPath) => `${BASE_URL}${urlPath === '/' ? '' : urlPath}`

function alternateLinks(urlPath) {
  return [['en', urlPath], ['ar', arabicPath(urlPath)], ['x-default', urlPath]]
    .map(([lang, href]) => `<link rel="alternate" hreflang="${lang}" href="${escapeHtml(pageUrl(href))}" />\n`)
    .join('')
}

const pages = routes.flatMap((route) => {
  const english = { ...pageContent(route, 'en'), locale: 'en' }
  if (route.noindex) return [english]
  english.head += alternateLinks(route.path)
  const arabic = pageContent(route, 'ar')
  return [
    english,
    {
      ...arabic,
      locale: 'ar',
      head: arabic.head + alternateLinks(route.path),
      path: arabicPath(route.path),
      imageAlt: route.image && arabic.title,
    },
  ]
})

for (const route of pages) {
  const canonicalUrl = pageUrl(route.path)
  const { head, body } = route
  const template =
    route.locale === 'ar'
      ? templateHtml.replace('<html lang="en">', '<html lang="ar" dir="rtl">').replace('content="en_US"', 'content="ar_EG"')
      : templateHtml
  const renderedHtml = replaceOrInsertMeta(template, {
    title: route.title,
    description: truncate(route.description, 160),
    canonicalUrl,
    image: route.image || DEFAULT_IMAGE,
    imageWidth: route.imageWidth || DEFAULT_IMAGE_WIDTH,
    imageHeight: route.imageHeight || DEFAULT_IMAGE_HEIGHT,
    imageAlt: route.imageAlt || DEFAULT_IMAGE_ALT,
    type: route.type || 'website',
    noindex: route.noindex,
  })
    .replace('</head>', () => `${head}</head>`)
    .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`)

  if (route.path === '/') {
    // Update the root index.html with the enriched meta
    fs.writeFileSync(templatePath, renderedHtml, 'utf8')
    generatedCount++
    continue
  }

  const cleanPath = route.path.replace(/^\//, '')

  // 1. Directory style: client/dist/<route>/index.html
  const routeDir = path.join(distDir, cleanPath)
  if (!fs.existsSync(routeDir)) {
    fs.mkdirSync(routeDir, { recursive: true })
  }
  fs.writeFileSync(path.join(routeDir, 'index.html'), renderedHtml, 'utf8')

  // 2. Clean HTML file: client/dist/<route>.html
  const singleHtmlPath = path.join(distDir, `${cleanPath}.html`)
  const singleHtmlDir = path.dirname(singleHtmlPath)
  if (!fs.existsSync(singleHtmlDir)) {
    fs.mkdirSync(singleHtmlDir, { recursive: true })
  }
  fs.writeFileSync(singleHtmlPath, renderedHtml, 'utf8')

  generatedCount++
}

console.log(`[prerender-meta] Successfully generated social card & SEO entry points for ${generatedCount} routes in ${distDir}`)
