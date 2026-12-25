// Run from client/:  npm test
import assert from 'node:assert/strict'
import test from 'node:test'

const { changedProductFields, toProductForm } = await import('../src/lib/productForm.ts')

const item = {
  _id: 'p1',
  name: 'Azure Code',
  slug: 'azure-code',
  inspired_from: 'X',
  gender: 'male',
  collection: { _id: 'c1' },
  price: 750,
  stock: 9,
  sizes: [{ size: '50ml', price: 550 }, { size: '100ml', price: 750 }],
  images: ['/a.png', '/w_1,h_2/b.png'],
  topNotes: ['Bergamot'],
}

test('editing a product sends only what changed', () => {
  const form = toProductForm(item)
  assert.deepEqual(changedProductFields(form, item), {})
  assert.deepEqual(changedProductFields({ ...form, price: '800' }, item), {
    price: 800,
    sizes: [{ size: '50ml', price: 550 }, { size: '100ml', price: 800 }],
  })
  assert.deepEqual(changedProductFields({ ...form, topNotes: 'Bergamot, Iris', stock: '4' }, item), {
    topNotes: ['Bergamot', 'Iris'],
    stock: 4,
  })
})
