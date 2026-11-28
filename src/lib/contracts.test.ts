import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  agentUpdateSchema, applyRequestSchema, createSessionRequestSchema, sessionEnvelopeSchema, snapshotSchema,
} from './contracts.ts'
import { checkoutFixtures, checkoutRequestFixtures } from './fixtures.ts'

const { ready, verified, mismatch } = checkoutFixtures
const baseline = ready.session.baseline
assert.ok(baseline)

test('the replay preserves stable IDs and only reports savings on a match', () => {
  assert.equal(baseline.totalMinor, 14_000)
  assert.deepEqual(baseline.lines.filter(({ removable }) => removable).map(({ id }) => id), ['cover'])
  assert.equal(verified.session.result?.observed?.totalMinor, 12_800)
  assert.equal(verified.session.result?.verifiedSavingsMinor, 1_200)
  assert.equal(mismatch.session.approved?.projectedTotalMinor, 12_800)
  assert.equal(mismatch.session.result?.observed?.totalMinor, 13_300)
  assert.equal(mismatch.session.result?.verifiedSavingsMinor, null)
})

test('snapshot validation rejects wrong totals, unknown currencies, duplicate lines, and unsafe money', () => {
  const invalid = [
    { ...baseline, totalMinor: 13_999 },
    { ...baseline, currency: 'XYZ' },
    { ...baseline, lines: [baseline.lines[0], baseline.lines[0]], totalMinor: 20_000 },
    { ...baseline, lines: [{ ...baseline.lines[0], amountMinor: 10_000.5 }] },
    { ...baseline, lines: [{ ...baseline.lines[0], amountMinor: Number.MAX_SAFE_INTEGER + 1 }] },
    { ...baseline, lines: baseline.lines.map((line) => ({ ...line, evidenceIds: [] })) },
  ]
  for (const value of invalid) assert.equal(snapshotSchema.safeParse(value).success, false)
  assert.equal(snapshotSchema.safeParse({ ...baseline, lines: [], totalMinor: 0 }).success, true)
})

test('request validation rejects duplicate or empty removals and non-HTTPS checkout links', () => {
  const { apply } = checkoutRequestFixtures
  assert.equal(applyRequestSchema.safeParse(apply).success, true)
  assert.equal(applyRequestSchema.safeParse({ ...apply, removeIds: [] }).success, false)
  assert.equal(applyRequestSchema.safeParse({ ...apply, removeIds: ['cover', 'cover'] }).success, false)
  assert.equal(createSessionRequestSchema.safeParse({ checkoutUrl: 'file:///etc/hosts' }).success, false)
})

test('verification requires matching evidence and a reconciled, approved result', () => {
  const observed = verified.session.result?.observed
  assert.ok(observed)
  const progress: unknown[] = []
  const result = {
    phase: 'verify',
    cart: {
      cartKey: 'demo-cart', requiredItems: [{ itemKey: 'item-headphones', quantity: 1 }], snapshot: observed,
      evidence: verified.session.evidence.filter(({ phase }) => phase === 'verify'),
    },
  }
  assert.equal(agentUpdateSchema.safeParse({ status: 'completed', progress, result }).success, true)
  assert.equal(agentUpdateSchema.safeParse({
    status: 'completed', progress, result: { ...result, cart: { ...result.cart, evidence: [] } },
  }).success, false)

  const wrongSavings = structuredClone(verified)
  assert.ok(wrongSavings.session.result)
  wrongSavings.session.result.verifiedSavingsMinor = 5
  assert.equal(sessionEnvelopeSchema.safeParse(wrongSavings).success, false)

  const lockedRemoval = structuredClone(verified)
  assert.ok(lockedRemoval.session.approved)
  lockedRemoval.session.approved.removeIds = ['tax']
  assert.equal(sessionEnvelopeSchema.safeParse(lockedRemoval).success, false)

  const wrongSessionImage = structuredClone(verified)
  const evidence = wrongSessionImage.session.evidence[0]
  evidence.imagePath = `/api/sessions/another-session/evidence/${evidence.id}`
  assert.equal(sessionEnvelopeSchema.safeParse(wrongSessionImage).success, false)
})
