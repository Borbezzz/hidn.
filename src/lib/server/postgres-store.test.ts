import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPostgresStore, type Query } from './postgres-store.ts'
import type { SessionRecord } from './store.ts'

const NOW = Date.parse('2026-11-28T10:00:00.000Z')
const CUTOFF = '2026-11-27T10:00:00.000Z'
const ID = "id'; drop table checkout_sessions; --"

const sample = (version = 0) => ({
  version, ownerId: 'owner-1', createdAt: '2026-11-28T09:00:00.000Z',
  session: { id: ID }, events: [], seenProgress: [],
}) as unknown as SessionRecord

function setup(rows: Record<string, unknown>[] = []) {
  const calls: { text: string; params: unknown[] }[] = []
  const query: Query = async (text, params) => {
    calls.push({ text, params })
    return { rows }
  }
  return { calls, store: createPostgresStore(query, () => NOW) }
}

/** Values travel only as parameters, in one statement, with every placeholder bound. */
function assertSafe({ text, params }: { text: string; params: unknown[] }) {
  assert.ok(!text.includes(ID) && !text.includes('owner-1'))
  assert.ok(!text.includes(';'))
  const used = new Set([...text.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])))
  assert.deepEqual([...used].sort(), params.map((_, i) => i + 1))
}

test('insert upserts the full record and deletes expired ones in one statement', async () => {
  const { calls, store } = setup()
  const record = sample()
  await store.insert(record)
  assert.equal(calls.length, 1)
  assertSafe(calls[0]!)
  assert.match(calls[0]!.text, /delete from checkout_sessions where created_at < \$4 and id <> \$1/i)
  assert.match(calls[0]!.text, /on conflict \(id\) do update/i)
  assert.deepEqual(calls[0]!.params, [ID, record.createdAt, JSON.stringify(record), CUTOFF])
})

test('get returns the stored record and filters out expired rows', async () => {
  const { calls, store } = setup([{ record: sample(3) }])
  assert.deepEqual(await store.get(ID), sample(3))
  assertSafe(calls[0]!)
  assert.match(calls[0]!.text, /created_at >= \$2/i)
  assert.deepEqual(calls[0]!.params, [ID, CUTOFF])
})

test('get returns null when there is no row', async () => {
  assert.equal(await setup().store.get('missing'), null)
})

test('save is one compare-and-swap that stores the next version', async () => {
  const { calls, store } = setup([{ id: ID }])
  const record = sample(3)
  assert.equal(await store.save(record), true)
  assert.equal(calls.length, 1)
  assertSafe(calls[0]!)
  assert.match(calls[0]!.text, /^update checkout_sessions[\s\S]*where id = \$1 and version = \$2[\s\S]*returning id/i)
  assert.deepEqual(calls[0]!.params, [ID, 3, 4, record.createdAt, JSON.stringify(sample(4))])
  assert.equal(record.version, 3, 'the caller\'s record is not mutated')
})

test('save returns false on conflict', async () => {
  assert.equal(await setup().store.save(sample()), false)
})

test('query failures propagate', async () => {
  const store = createPostgresStore(async () => { throw new Error('db down') })
  await assert.rejects(store.save(sample()), /db down/)
})
