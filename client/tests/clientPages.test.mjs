import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { resolveClientPage } = require('../../server/src/utils/clientPages.js')
const { hasArabicUrl, localizePath, stripLocale } = await import('../src/i18n/localePath.ts')

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
const prerendered = [...read('../../scripts/prerender-meta.mjs').matchAll(/path: '(\/[^']+)'/g)].map((m) => m[1])
const appRoutes = [...read('../src/App.tsx').matchAll(/<Route path="(\/[^":]*)"/g)].map((m) => m[1])

const noindex = new Set(['/cart', '/wishlist', '/review'])
const arabic = ['/ar', '/ar/product/amber-rush', ...prerendered.filter((p) => !noindex.has(p)).map((p) => `/ar${p}`)]

const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'scnt-pages-'))
test.after(() => fs.rmSync(dist, { recursive: true }))
for (const page of ['/index', '/shell', '/product/amber-rush', ...prerendered, ...arabic]) {
  fs.mkdirSync(path.dirname(path.join(dist, page)), { recursive: true })
  fs.writeFileSync(path.join(dist, `${page}.html`), page)
}

const status = async (url, exists = async () => false) => (await resolveClientPage(dist, url, exists)).status

test('every static route in the app answers 200', async () => {
  assert.ok(appRoutes.length > 15)
  for (const route of appRoutes) assert.equal(await status(route), 200, route)
})

test('a prerendered page is served from its own file', async () => {
  const { file } = await resolveClientPage(dist, '/shop', async () => false)
  assert.equal(file, path.join(dist, 'shop.html'))
})

test('only the home page gets the home page text', async () => {
  const file = async (url) => path.basename((await resolveClientPage(dist, url, async () => true)).file)
  assert.equal(await file('/'), 'index.html')
  for (const url of ['/checkout', '/nope', '/product/new-scent']) assert.equal(await file(url), 'shell.html', url)
})

test('unknown and unsafe paths answer 404', async () => {
  for (const url of ['/nope', '/product/nope', '/collections/nope', '/../package', '/%2e%2e/x', '/assets/old.js', '/product/%', '/product/%2e%2e%2findex']) {
    assert.equal(await status(url), 404, url)
  }
})

test('products added after the build answer 200, and so does a database outage', async () => {
  assert.equal(await status('/product/new-scent', async (slug) => slug === 'new-scent'), 200)
  assert.equal(await status('/product/Oud%20No.5', async (slug) => slug === 'Oud No.5'), 200)
  assert.equal(await status('/product/amber', async () => { throw new Error('down') }), 200)
})

test('Arabic pages answer 200 from their own file, and only public pages have one', async () => {
  const page = (url, exists = async () => false) => resolveClientPage(dist, url, exists)
  for (const url of arabic) {
    assert.deepEqual(await page(url), { status: 200, file: path.join(dist, `${url}.html`) }, url)
  }
  assert.equal((await page('/ar/')).file, path.join(dist, 'ar.html'))
  assert.deepEqual(await page('/ar/product/new-scent', async (slug) => slug === 'new-scent'), {
    status: 200,
    file: path.join(dist, 'shell.html'),
  })
  for (const url of ['/ar/cart', '/ar/checkout', '/ar/profile', '/ar/admin', '/ar/nope', '/ar/product/nope', '/arabic', '/ar/ar']) {
    assert.equal(await status(url), 404, url)
  }
})

test('the app gives an Arabic address to exactly the prerendered public pages', () => {
  for (const page of ['/', '/product/amber-rush', '/collections/icon', ...prerendered]) {
    assert.equal(hasArabicUrl(page), !noindex.has(page), page)
  }
  for (const route of appRoutes) {
    assert.equal(hasArabicUrl(route), route === '/' || (prerendered.includes(route) && !noindex.has(route)), route)
  }
})

test('language prefixes are added and removed without touching other pages', () => {
  assert.equal(localizePath('/', 'ar'), '/ar')
  assert.equal(localizePath('/shop', 'ar'), '/ar/shop')
  assert.equal(localizePath('/shop', 'en'), '/shop')
  assert.equal(localizePath('/cart', 'ar'), '/cart')
  assert.equal(stripLocale('/ar'), '/')
  assert.equal(stripLocale('/ar/'), '/')
  assert.equal(stripLocale('/ar/product/azure-code'), '/product/azure-code')
  assert.equal(stripLocale('/ar/cart'), '/ar/cart')
  assert.equal(stripLocale('/arabic'), '/arabic')
})

test('the live sitemap lists the English and Arabic address of every page', async () => {
  const stub = (file, items) => {
    const id = require.resolve(file)
    require.cache[id] = { id, filename: id, loaded: true, exports: { find: () => ({ lean: async () => items }) } }
  }
  stub('../../server/src/models/Collection.js', [{ slug: 'icon' }])
  stub('../../server/src/models/Product.js', [{ slug: 'amber-rush' }])
  const { buildSitemapXml } = require('../../server/src/utils/seoDocuments.js')
  const urls = [...(await buildSitemapXml('https://x.test')).matchAll(/<loc>https:\/\/x\.test([^<]*)<\/loc>/g)].map((m) => m[1])
  const english = ['/', '/collections/icon', '/product/amber-rush', ...prerendered.filter((p) => !noindex.has(p))]
  assert.deepEqual(urls.sort(), english.flatMap((p) => [p, localizePath(p, 'ar')]).sort())
})
