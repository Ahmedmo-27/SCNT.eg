// Run from client/:  npm test
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' })
const { CITIES_BY_GOVERNORATE, locationOptions } = await vite.ssrLoadModule('/src/data/egyptLocations.ts')
const { isEgyptMobile } = await vite.ssrLoadModule('/src/lib/phone.ts')
after(() => vite.close())

test('every governorate and city has an Arabic label, and keeps its English value', () => {
  const names = Object.entries(CITIES_BY_GOVERNORATE).flatMap(([g, cities]) => [g, ...cities])
  const options = locationOptions(names, 'ar')
  assert.deepEqual(options.filter((o) => /[a-z]/i.test(o.label)), [])
  assert.deepEqual(options.map((o) => o.value).sort(), [...names].sort())
  assert.equal(locationOptions(['Cairo'], 'en')[0].label, 'Cairo')
})

test('accepts Egyptian mobiles however they are typed', () => {
  for (const ok of ['01012345678', '+20 101 234 5678', '1012345678', '٠١٠١٢٣٤٥٦٧٨']) assert.ok(isEgyptMobile(ok), ok)
  for (const bad of ['', '12345', '0223456789']) assert.ok(!isEgyptMobile(bad), bad)
})
