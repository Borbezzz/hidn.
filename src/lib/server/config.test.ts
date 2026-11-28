import { test } from 'node:test'
import assert from 'node:assert/strict'
import { positiveNumber } from './config.ts'
import { createMemoryStore, type SessionRecord } from './store.ts'

test('only positive numbers override a timing default', () => {
  assert.equal(positiveNumber('250', 10), 250)
  for (const value of [undefined, '', 'abc', '0', '-5', 'Infinity']) assert.equal(positiveNumber(value, 10), 10)
})

test('the memory store hides records older than 24 hours', async () => {
  let now = Date.parse('2026-11-28T10:00:00.000Z')
  const store = createMemoryStore(() => now)
  await store.insert({ version: 0, createdAt: new Date(now).toISOString(), session: { id: 'a' } } as SessionRecord)
  now += 25 * 60 * 60 * 1000
  assert.equal(await store.get('a'), null)
})
