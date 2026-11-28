import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLocalMemory, createMerchantHints, type MerchantMemory, type MerchantObservation } from './merchant-memory.ts'

const NOW = new Date('2026-11-28T12:00:00.000Z')
const observation = (over: Partial<MerchantObservation> = {}): MerchantObservation => ({
  environment: 'test', host: 'shop.test', flow: 'guest-checkout', locale: 'en-GB',
  label: 'Protection cover', observedAt: '2026-11-27T12:00:00.000Z', ...over,
})
const hintsFrom = (memory: MerchantMemory) =>
  createMerchantHints({ memory, environment: 'test', locale: 'en-GB', now: () => NOW, timeoutMs: 20 })

test('a remembered control comes back as a dated hint', async () => {
  const memory = createLocalMemory()
  await memory.remember(observation())
  assert.deepEqual(await hintsFrom(memory).lookup('shop.test'), [
    'Seen before on 2026-11-27: optional "Protection cover"',
  ])
})

for (const [name, other] of [
  ['another merchant', { host: 'other.test' }],
  ['another environment', { environment: 'production' }],
  ['another locale', { locale: 'fr-FR' }],
  ['an observation older than 30 days', { observedAt: '2026-09-01T00:00:00.000Z' }],
  ['an undated record', { observedAt: '' }],
] as const) {
  test(`ignores ${name}`, async () => {
    const memory = createLocalMemory()
    await memory.remember(observation(other))
    assert.deepEqual(await hintsFrom(memory).lookup('shop.test'), [])
  })
}

test('the same control on the same day is stored once', async () => {
  const memory = createLocalMemory()
  await memory.remember(observation())
  await memory.remember(observation({ observedAt: '2026-11-27T18:00:00.000Z' }))
  assert.equal((await memory.recall('shop.test')).length, 1)
})

test('labels are stripped of emails and long numbers', async () => {
  const memory = createLocalMemory()
  const hints = hintsFrom(memory)
  await hints.record('shop.test', ['Cover for a.person@example.com ref 4111111111111111'], NOW.toISOString())
  assert.equal((await memory.recall('shop.test'))[0]?.label, 'Cover for [removed] ref [removed]')
})

test('a failing or slow memory never blocks the checkout', async () => {
  const broken: MerchantMemory = {
    recall: () => new Promise(() => {}),
    remember: async () => { throw new Error('down') },
  }
  assert.deepEqual(await hintsFrom(broken).lookup('shop.test'), [])
  await hintsFrom(broken).record('shop.test', ['Cover'], NOW.toISOString())
})
