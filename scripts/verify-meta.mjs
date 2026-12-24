import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const dist = path.resolve(__dirname, '../client/dist')
const routesToCheck = [
  'find-your-scnt',
  'shop',
  'collections',
  'about',
  'contact',
  'faqs',
  'terms-of-service',
  'product/azure-code',
  'collections/executive',
]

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

if (!failed) {
  console.log('\n[PASS] ALL ROUTE METADATA & CARDS VERIFIED SUCCESSFULLY!')
  process.exit(0)
} else {
  console.error('\n[FAIL] Some route checks failed.')
  process.exit(1)
}
