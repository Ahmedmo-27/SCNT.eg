// Run from client/:  npm test
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, beforeEach, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' })
const { useCartStore } = await vite.ssrLoadModule('/src/store/cartStore.ts')
const { webpSrc } = await vite.ssrLoadModule('/src/lib/webpSrc.ts')
const { shippingFee } = await vite.ssrLoadModule('/src/lib/shipping.ts')
after(() => vite.close())

const line = { productId: 'p1', name: 'Azure Code', size: '50ml', price: 500, quantity: 2, image: '' }
let saves
let others
let failSaves

beforeEach(() => {
  saves = []
  others = []
  failSaves = false
  useCartStore.setState({ items: [line], promo: null, summary: null })
  globalThis.fetch = async (_url, init) => {
    const { lines, ...body } = JSON.parse(init.body)
    if (!lines) others.push(body)
    await new Promise((resolve) => setTimeout(resolve, 5))
    if (failSaves) return new Response('{"success":false,"message":"down"}', { status: 500 })
    if (!lines) return new Response(JSON.stringify({ success: true, data: { lines: [], appliedPromo: null } }))
    saves.push(lines)
    const subtotal = lines.reduce((sum, l) => sum + l.quantity * 500, 0)
    const summary = { subtotal, shipping: 80, discount: 0, total: subtotal + 80 }
    return new Response(JSON.stringify({ success: true, data: { appliedPromo: null, summary } }))
  }
})

const quantity = () => useCartStore.getState().items[0].quantity

test('rapid taps end on the last quantity, locally and on the server', async () => {
  const { setQuantity } = useCartStore.getState()
  await Promise.all([3, 4, 5].map((n) => setQuantity(line, n)))
  assert.equal(quantity(), 5)
  assert.equal(saves.at(-1)[0].quantity, 5)
  assert.equal(useCartStore.getState().summary.total, 2580)
})

test('a failed save restores the last saved quantity', async () => {
  const { setQuantity } = useCartStore.getState()
  await setQuantity(line, 3)
  failSaves = true
  await assert.rejects(setQuantity(line, 4))
  assert.equal(quantity(), 3)
})

test('adding during a save goes out with that save, not twice', async () => {
  const { setQuantity, addItem } = useCartStore.getState()
  const saving = setQuantity(line, 3)
  addItem({ ...line, quantity: 1 })
  await saving
  assert.equal(quantity(), 4)
  assert.equal(saves.at(-1)[0].quantity, 4)
  assert.equal(others.filter((b) => b.productId).length, 0)
})

test('a slow removal response does not undo a newer quantity', async () => {
  const other = { ...line, productId: 'p2' }
  useCartStore.setState({ items: [line, other] })
  const { removeItem, setQuantity } = useCartStore.getState()
  const removing = removeItem('p2', '50ml')
  await new Promise((resolve) => setTimeout(resolve, 2))
  await Promise.all([removing, setQuantity(line, 7)])
  assert.equal(quantity(), 7)
  assert.equal(saves.at(-1)[0].quantity, 7)
})

test('quantity never drops below one', async () => {
  await useCartStore.getState().setQuantity(line, 0)
  assert.equal(quantity(), 1)
})

test('lines that differ only by metadata are summed for the server', async () => {
  useCartStore.setState({ items: [line, { ...line, metadata: { matched_outing: 'Gym' } }] })
  await useCartStore.getState().setQuantity(line, 3)
  assert.deepEqual(saves.at(-1), [{ productId: 'p1', size: '50ml', quantity: 5 }])
})

test('checkout quotes the shipping the server charges', () => {
  const { getShippingFee } = createRequire(import.meta.url)('../../server/src/utils/shipping.js')
  for (const [subtotal, governorate, fee] of [[1500, 'Cairo', 0], [1499, 'Cairo', 80], [3000, 'Giza', 80], [3000, '', 80]]) {
    assert.equal(shippingFee(subtotal, governorate), fee)
    assert.equal(getShippingFee(subtotal, governorate), fee)
  }
})

test('webpSrc only rewrites local catalogue images', () => {
  assert.equal(webpSrc('/Products/Azure Code (Front).png'), '/Products/Azure%20Code%20(Front).webp')
  assert.equal(webpSrc('/collections/covers/The%20Icon.png'), '/collections/covers/The%20Icon.webp')
  assert.equal(webpSrc('https://cdn.example.com/a.png'), undefined)
  assert.equal(webpSrc(undefined), undefined)
})
