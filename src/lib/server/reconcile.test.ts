import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { CartRead } from './contracts'
import { APPLIED_AT, BASELINE_AT, VERIFIED_AT, cartRead } from './fixtures'
import { projectTotal, snapshotProblem, verifyCheckout } from './reconcile'

const baseline = () => cartRead({ phase: 'observe', at: BASELINE_AT })
const fresh = () => cartRead({ phase: 'verify', at: VERIFIED_AT, cover: false })
const verify = (after: CartRead) =>
  verifyCheckout({
    baseline: baseline(),
    approved: { removeIds: ['cover'], projectedTotalMinor: 12800 },
    fresh: after,
    appliedAt: APPLIED_AT,
  })
function assertUnverified(after: CartRead, reason: string) {
  const result = verify(after)
  assert.equal(result.status, 'unverified')
  assert.equal(result.reason, reason)
  assert.equal(result.verifiedSavingsMinor, null)
}

test('projects £128 when the £12 cover is removed', () => {
  assert.deepEqual(projectTotal(baseline().snapshot, ['cover']), { ok: true, projectedTotalMinor: 12800 })
})

for (const [name, ids] of [
  ['nothing', []],
  ['a locked line', ['tax']],
  ['an unknown line', ['nope']],
  ['the same line twice', ['cover', 'cover']],
] as const) {
  test(`refuses to remove ${name}`, () => {
    assert.equal(projectTotal(baseline().snapshot, [...ids]).ok, false)
  })
}

test('refuses to remove a removable line that is not a positive amount', () => {
  const { snapshot } = baseline()
  snapshot.lines[3]!.amountMinor = 0
  assert.equal(projectTotal(snapshot, ['cover']).ok, false)
})

test('accepts the fixture snapshot', () => {
  assert.equal(snapshotProblem(baseline().snapshot), null)
})

for (const [name, corrupt] of [
  ['lines that do not add up', (s) => { s.totalMinor += 1 }],
  ['an unknown currency', (s) => { s.currency = 'ZZZ' }],
  ['duplicate line IDs', (s) => { s.lines[1]!.id = 'delivery' }],
  ['fractional minor units', (s) => { s.lines[0]!.amountMinor += 0.5; s.totalMinor += 0.5 }],
  ['unsafe integers', (s) => { s.lines[0]!.amountMinor = 2 ** 53; s.totalMinor = 2 ** 53 + 4000 }],
  ['a non-UTC capture date', (s) => { s.capturedAt = '28/11/2026' }],
] as [string, (s: CartRead['snapshot']) => void][]) {
  test(`rejects a snapshot with ${name}`, () => {
    const { snapshot } = baseline()
    corrupt(snapshot)
    assert.notEqual(snapshotProblem(snapshot), null)
  })
}

test('verifies £12 savings when the fresh read is £128 without the cover', () => {
  const after = fresh()
  assert.deepEqual(verify(after), { status: 'verified', observed: after.snapshot, verifiedSavingsMinor: 1200 })
})

test('reports a different total and keeps the observed amounts when delivery rises', () => {
  const after = cartRead({ phase: 'verify', at: VERIFIED_AT, cover: false, deliveryMinor: 1300 })
  assertUnverified(after, 'different_total')
  assert.equal(verify(after).observed?.totalMinor, 13300)
})

test('is unverified when the cover is still in the cart', () => {
  assertUnverified(cartRead({ phase: 'verify', at: VERIFIED_AT }), 'option_remains')
})

test('is unverified when the cover reappears under a new ID', () => {
  const after = cartRead({ phase: 'verify', at: VERIFIED_AT })
  after.snapshot.lines[3]!.id = 'cover-2'
  assertUnverified(after, 'option_remains')
})

test('is unverified when the cart identity differs', () => {
  const after = fresh()
  after.cartKey = 'another-cart'
  assertUnverified(after, 'cart_changed')
})

test('is unverified when the required quantity changes', () => {
  const after = fresh()
  after.requiredItems[0]!.quantity = 2
  assertUnverified(after, 'cart_changed')
})

test('is unverified when the currency changes', () => {
  const after = fresh()
  after.snapshot.currency = 'EUR'
  assertUnverified(after, 'currency_changed')
})

test('is unverified when the fresh lines do not add up', () => {
  const after = fresh()
  after.snapshot.totalMinor -= 1
  assertUnverified(after, 'unreconciled_total')
})

test('is unverified when the total has no evidence', () => {
  const after = fresh()
  after.evidence = []
  assertUnverified(after, 'evidence_missing')
})

test('is unverified when the evidence predates the change', () => {
  assertUnverified(cartRead({ phase: 'verify', at: BASELINE_AT, cover: false }), 'evidence_missing')
})

test('is unverified when the evidence comes from the first read', () => {
  assertUnverified(cartRead({ phase: 'observe', at: VERIFIED_AT, cover: false }), 'evidence_missing')
})
