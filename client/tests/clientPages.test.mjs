import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { resolveClientPage } = require('../../server/src/utils/clientPages.js')

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
const prerendered = [...read('../../scripts/prerender-meta.mjs').matchAll(/path: '(\/[^']+)'/g)].map((m) => m[1])
const appRoutes = [...read('../src/App.tsx').matchAll(/<Route path="(\/[^":]*)"/g)].map((m) => m[1])

const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'scnt-pages-'))
test.after(() => fs.rmSync(dist, { recursive: true }))
for (const page of ['/index', '/shell', '/product/amber-rush', ...prerendered]) {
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
