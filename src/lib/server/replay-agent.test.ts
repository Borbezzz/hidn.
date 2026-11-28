import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createReplayAgent } from './replay-agent.ts'

test('another server instance can read a replay run', async () => {
  const handle = await createReplayAgent({}).startObserve({ url: '', hints: [] })
  assert.equal((await createReplayAgent({}).read(handle)).status, 'completed')
})

test('replay IDs do not collide across instances', async () => {
  const first = await createReplayAgent({}).startObserve({ url: '', hints: [] })
  const second = await createReplayAgent({}).startObserve({ url: '', hints: [] })
  assert.notEqual(first.id, second.id)
})
