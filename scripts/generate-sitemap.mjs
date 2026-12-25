import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const require = createRequire(import.meta.url)

const BASE_URL = 'https://www.scnt-eg.me'
const today = new Date().toISOString().split('T')[0]

// Load seed collections and products
const collectionsData = require('../server/seed/collections.data.js')
const productsData = require('../server/seed/products.data.js')

const collections = collectionsData.collections || []
const products = productsData.products || []

const staticRoutes = [
  { path: '', changefreq: 'daily', priority: '1.0' },
  { path: '/shop', changefreq: 'daily', priority: '0.9' },
  { path: '/shop/women', changefreq: 'daily', priority: '0.9' },
  { path: '/shop/men', changefreq: 'daily', priority: '0.9' },
  { path: '/collections', changefreq: 'daily', priority: '0.9' },
  { path: '/find-your-scnt', changefreq: 'weekly', priority: '0.8' },
  { path: '/about', changefreq: 'monthly', priority: '0.7' },
  { path: '/contact', changefreq: 'monthly', priority: '0.7' },
  { path: '/faqs', changefreq: 'monthly', priority: '0.6' },
]

const legalRoutes = [
  { path: '/terms-of-service', changefreq: 'monthly', priority: '0.4' },
  { path: '/refund-policy', changefreq: 'monthly', priority: '0.4' },
  { path: '/privacy-policy', changefreq: 'monthly', priority: '0.4' },
]

let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`

xml += `  <!-- Core Pages -->\n`
for (const r of staticRoutes) {
  xml += `  <url>\n    <loc>${BASE_URL}${r.path ? r.path : '/'}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>\n`
}

xml += `\n  <!-- Collection Detail Pages -->\n`
for (const c of collections) {
  const slug = c.slug || c.id
  xml += `  <url>\n    <loc>${BASE_URL}/collections/${slug}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`
}

xml += `\n  <!-- Product Pages -->\n`
for (const p of products) {
  const slug = p.slug || p._id
  xml += `  <url>\n    <loc>${BASE_URL}/product/${slug}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`
}

xml += `\n  <!-- Legal & Policy Pages -->\n`
for (const r of legalRoutes) {
  xml += `  <url>\n    <loc>${BASE_URL}${r.path}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>\n`
}

// Every page listed above also has an Arabic address.
const urlBlocks = xml.match(/  <url>[\s\S]*?<\/url>\n/g)
xml += `\n  <!-- Arabic Pages -->\n`
for (const block of urlBlocks) xml += block.replace(BASE_URL, `${BASE_URL}/ar`).replace('/ar/</loc>', '/ar</loc>')

xml += `</urlset>\n`

const list = (notes) => notes.join(', ')
const catalog = collections.map((c) => {
  const items = products.filter((p) => p.collectionSlug === c.slug).map((p) => {
    const { ar } = p.translations
    return `#### ${p.name} (${ar.name})

- Page: ${BASE_URL}/product/${p.slug}
- For: ${p.gender === 'female' ? 'Women' : 'Men'}
- Inspired by: ${p.inspired_from} (${ar.inspired_from})
- Character: ${p.description}
- الوصف: ${ar.description}
- Top notes: ${list(p.topNotes)}
- Heart notes: ${list(p.heartNotes)}
- Base notes: ${list(p.baseNotes)}
- Price: ${p.sizes.map((s) => `${s.size}: ${s.price} EGP`).join(' | ')}
`
  })
  return `### ${c.name} Collection\n\n${c.tagline} ${c.description}\n\n${items.join('\n')}`
}).join('\n')

const llmsPath = path.resolve(__dirname, '../client/public/llms-full.txt')
const llms = fs.readFileSync(llmsPath, 'utf8')
const catalogBlock = /(<!-- catalog:start[^\n]*-->\r?\n)[\s\S]*(<!-- catalog:end -->)/
if (!catalogBlock.test(llms)) throw new Error('llms-full.txt has lost its catalog markers')
fs.writeFileSync(
  llmsPath,
  llms.replace(catalogBlock, (_all, start, end) => `${start}## 2. Collections & Fragrances\n\n${catalog}\n${end}`),
  'utf8',
)

const targetPath = path.resolve(__dirname, '../client/public/sitemap.xml')
fs.writeFileSync(targetPath, xml, 'utf8')
console.log(`Successfully generated sitemap.xml with ${urlBlocks.length * 2} URLs at ${targetPath}`)
