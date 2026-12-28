import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { circlePoints, DISCOVERY_SET, FREE_BOTTLE, POINTS_PER_EGP } from '../src/lib/circle.ts'

const server = createRequire(import.meta.url)('../../server/src/services/loyaltyService.js')

test('the rewards we advertise are the rewards the server gives', () => {
  assert.equal(POINTS_PER_EGP, server.POINTS_PER_EGP)
  assert.deepEqual([DISCOVERY_SET, FREE_BOTTLE], server.REWARDS)
})

test('advertised points match the server, including after a discount', () => {
  for (const [subtotal, discount] of [[399.9, 0], [400, 0], [500, 125], [500, 600]]) {
    assert.equal(circlePoints(subtotal - discount), server.calculatePoints({ subtotal, discount }))
  }
  assert.ok(circlePoints(399.9) < DISCOVERY_SET.points && circlePoints(400) >= DISCOVERY_SET.points)
})
