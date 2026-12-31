import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activeOrders } from '../src/lib/activeOrders.ts'

const order = (_id, status, expectedDelivery = null) => ({ _id, status, expectedDelivery })

test('every order on its way is listed, soonest arrival first, then furthest along', () => {
  const newestFirst = [
    order('placed', 'PENDING'),
    order('later', 'CONFIRMED', '2027-01-05T00:00:00.000Z'),
    order('shipped', 'SHIPPED'),
    order('sooner', 'SHIPPED', '2027-01-02T00:00:00.000Z'),
    order('done', 'DELIVERED', '2026-12-01T00:00:00.000Z'),
    order('off', 'CANCELLED'),
    order('older', 'PENDING'),
  ]
  assert.deepEqual(activeOrders(newestFirst).map((o) => o._id), ['sooner', 'later', 'shipped', 'placed', 'older'])
})
