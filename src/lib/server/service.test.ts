import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sessionEnvelopeSchema, type CartRead, type CheckoutAgent } from '../contracts.ts'
import { createLocalMemory, createMerchantHints } from '../memory/merchant-memory.ts'
import { createReplayAgent, type ReplayScenario } from './replay-agent.ts'
import { createSessionService, HttpError } from './service.ts'
import { createMemoryStore } from './store.ts'

const OWNER = 'owner-1'
const checkout = { checkoutUrl: 'https://shop.test/checkout' }
const supportedUrl = (url: string) => url === 'https://shop.test/sandbox' ? 'sandbox' : url === checkout.checkoutUrl

function setup(options: { scenario?: ReplayScenario; delayMs?: number; wrap?: (a: CheckoutAgent) => CheckoutAgent } = {}) {
  let clock = Date.parse('2026-11-28T10:00:00.000Z')
  const now = () => new Date((clock += 1000))
  const replay = createReplayAgent({ scenario: options.scenario, delayMs: options.delayMs, now })
  const agent = options.wrap ? options.wrap(replay) : replay
  const service = createSessionService({
    store: createMemoryStore(() => clock),
    agentFor: (source) => (source === 'live' ? agent : null),
    supportedUrl,
    now,
    deadlineMs: 60_000,
  })
  const advance = (ms: number) => (clock += ms)
  return { service, replay, advance }
}

async function readySession(context = setup()) {
  const created = await context.service.create(OWNER, checkout)
  const ready = await context.service.sync(OWNER, created.session.id)
  return { ...context, id: ready.session.id, ready }
}

const approval = (revision: number) => ({ revision, removeIds: ['cover'], operationId: 'op-1' })

async function runToEnd(context: Awaited<ReturnType<typeof readySession>>) {
  await context.service.apply(OWNER, context.id, approval(context.ready.session.revision))
  await context.service.sync(OWNER, context.id)
  return context.service.sync(OWNER, context.id)
}

const status = (expected: number) => (error: unknown) => error instanceof HttpError && error.status === expected

test('a new session starts observing, then becomes ready at £140', async () => {
  const { service } = setup()
  const created = await service.create(OWNER, checkout)
  assert.equal(created.session.stage, 'observing')
  const ready = await service.sync(OWNER, created.session.id)
  assert.equal(ready.session.stage, 'ready')
  assert.equal(ready.session.baseline?.totalMinor, 14000)
})

test('approval moves to applying, verifying, then verified with £12 savings', async () => {
  const context = await readySession()
  const applying = await context.service.apply(OWNER, context.id, approval(context.ready.session.revision))
  assert.equal(applying.session.stage, 'applying')
  assert.equal(applying.session.approved?.projectedTotalMinor, 12800)
  assert.equal((await context.service.sync(OWNER, context.id)).session.stage, 'verifying')
  const done = await context.service.sync(OWNER, context.id)
  assert.equal(done.session.stage, 'verified')
  assert.equal(done.session.result?.verifiedSavingsMinor, 1200)
})

test('a changed delivery charge ends unverified with no savings', async () => {
  const done = await runToEnd(await readySession(setup({ scenario: 'mismatch' })))
  assert.equal(done.session.stage, 'unverified')
  assert.equal(done.session.result?.observed?.totalMinor, 13300)
  assert.equal(done.session.result?.verifiedSavingsMinor, null)
})

test('the same approval sent twice changes the cart once', async () => {
  const context = await readySession()
  const body = approval(context.ready.session.revision)
  await Promise.all([context.service.apply(OWNER, context.id, body), context.service.apply(OWNER, context.id, body)])
  await context.service.apply(OWNER, context.id, body)
  assert.equal(context.replay.mutationCount(), 1)
})

test('overlapping syncs start one verification', async () => {
  let verifies = 0
  const context = await readySession(
    setup({ wrap: (a) => ({ ...a, startVerify: (input) => (verifies++, a.startVerify(input)) }) }),
  )
  await context.service.apply(OWNER, context.id, approval(context.ready.session.revision))
  await Promise.all([context.service.sync(OWNER, context.id), context.service.sync(OWNER, context.id)])
  assert.equal(verifies, 1)
})

test('reusing an operation ID with a different payload is a conflict', async () => {
  const context = await readySession()
  const body = approval(context.ready.session.revision)
  await context.service.apply(OWNER, context.id, body)
  await assert.rejects(context.service.apply(OWNER, context.id, { ...body, removeIds: ['tax'] }), status(409))
})

test('a second operation on the same session is a conflict', async () => {
  const context = await readySession()
  const body = approval(context.ready.session.revision)
  await context.service.apply(OWNER, context.id, body)
  await assert.rejects(context.service.apply(OWNER, context.id, { ...body, operationId: 'op-2' }), status(409))
})

test('a stale revision is a conflict and changes nothing', async () => {
  const context = await readySession()
  await assert.rejects(context.service.apply(OWNER, context.id, approval(0)), status(409))
  assert.equal(context.replay.mutationCount(), 0)
})

test('removing a locked line is refused', async () => {
  const context = await readySession()
  const body = { ...approval(context.ready.session.revision), removeIds: ['tax'] }
  await assert.rejects(context.service.apply(OWNER, context.id, body), status(422))
  assert.equal(context.replay.mutationCount(), 0)
})

test('a malformed apply request is refused', async () => {
  const context = await readySession()
  await assert.rejects(context.service.apply(OWNER, context.id, { removeIds: 'cover' }), status(422))
})

test('another browser cannot read the session', async () => {
  const { service, id } = await readySession()
  await assert.rejects(service.get('someone-else', id), status(404))
})

test('events are ordered, deduplicated and filtered by cursor', async () => {
  const context = await readySession()
  await context.service.sync(OWNER, context.id)
  const all = await context.service.get(OWNER, context.id)
  assert.deepEqual(all.events.map((e) => e.seq), all.events.map((_, i) => i + 1))
  assert.equal(all.cursor, all.events.length)
  assert.deepEqual((await context.service.get(OWNER, context.id, all.cursor)).events, [])
})

test('an unsupported link is explained', async () => {
  const { service } = setup()
  await assert.rejects(
    service.create(OWNER, { checkoutUrl: 'https://example.com/cart' }),
    (e: unknown) => e instanceof HttpError && e.error.code === 'unsupported_checkout',
  )
})

test('the sandbox reports unavailable until a live agent is connected', async () => {
  await assert.rejects(setup().service.create(OWNER, { checkoutUrl: 'https://shop.test/sandbox' }), status(503))
})

test('a failed first read ends failed and retryable', async () => {
  const { service } = setup({
    wrap: (a) => ({ ...a, read: async () => ({ status: 'failed', progress: [], error: { code: 'x', message: 'x', retryable: true } }) }),
  })
  const created = await service.create(OWNER, checkout)
  const result = await service.sync(OWNER, created.session.id)
  assert.equal(result.session.stage, 'failed')
  assert.equal(result.session.error?.retryable, true)
})

test('an uncertain apply submission ends unverified and is not resent', async () => {
  let submissions = 0
  const context = await readySession(
    setup({ wrap: (a) => ({ ...a, startApply: async () => { submissions++; throw new Error('timeout') } }) }),
  )
  const body = approval(context.ready.session.revision)
  const first = await context.service.apply(OWNER, context.id, body)
  await context.service.apply(OWNER, context.id, body)
  assert.equal(first.session.stage, 'unverified')
  assert.equal(first.session.result?.reason, 'provider_error')
  assert.equal(submissions, 1)
})

test('a run that passes its deadline is closed', async () => {
  const context = setup({ delayMs: 10 * 60_000 })
  const created = await context.service.create(OWNER, checkout)
  context.advance(61_000)
  assert.equal((await context.service.sync(OWNER, created.session.id)).session.stage, 'failed')
})

test('a repeat visit passes the remembered hint to the agent and still reads fresh', async () => {
  const seen: string[][] = []
  // A ticking clock: the contract requires the fresh read to be later than the baseline.
  let clock = Date.parse('2026-11-28T10:00:00.000Z')
  const now = () => new Date((clock += 1000))
  const memory = createMerchantHints({ memory: createLocalMemory(), environment: 'test', locale: 'en-GB', now })
  const replay = createReplayAgent({ now })
  const service = createSessionService({
    store: createMemoryStore(() => clock),
    agentFor: () => ({ ...replay, startObserve: (input) => (seen.push(input.hints), replay.startObserve(input)) }),
    supportedUrl,
    hints: memory,
    now,
  })
  for (let visit = 0; visit < 2; visit++) {
    const { session } = await service.create(OWNER, checkout)
    const ready = await service.sync(OWNER, session.id)
    assert.equal(ready.session.baseline?.totalMinor, 14000)
    await service.apply(OWNER, session.id, approval(ready.session.revision))
    await service.sync(OWNER, session.id)
    await service.sync(OWNER, session.id)
  }
  assert.deepEqual(seen[0], [])
  assert.match(seen[1]![0]!, /Protection cover/)
})

function setupWith(wrap: (a: CheckoutAgent) => CheckoutAgent) {
  return setup({ wrap })
}
const hang = () => new Promise<never>(() => {})
const valid = (value: unknown) => {
  const parsed = sessionEnvelopeSchema.safeParse(value)
  assert.equal(parsed.success, true, parsed.error?.message)
}

for (const scenario of ['match', 'mismatch'] as const) {
  test(`every ${scenario} envelope satisfies the shared contract`, async () => {
    const context = await readySession(setup({ scenario }))
    valid(context.ready)
    valid(await context.service.apply(OWNER, context.id, approval(context.ready.session.revision)))
    valid(await context.service.sync(OWNER, context.id))
    valid(await context.service.sync(OWNER, context.id))
  })
}

/** Rewrites the verifier's result, as a misbehaving provider would. */
const tamperVerify = (change: (cart: CartRead) => void) => (agent: CheckoutAgent): CheckoutAgent => ({
  ...agent,
  read: async (handle) => {
    const update = await agent.read(handle)
    if (update.status === 'completed' && update.result.phase === 'verify') change(update.result.cart)
    return update
  },
})

for (const [name, change, reason] of [
  ['missing evidence', (c: CartRead) => (c.evidence = []), 'evidence_missing'],
  ['a total that does not add up', (c: CartRead) => (c.snapshot.totalMinor += 1), 'unreconciled_total'],
] as const) {
  test(`a fresh read with ${name} stays within the contract`, async () => {
    const done = await runToEnd(await readySession(setupWith(tamperVerify(change))))
    assert.equal(done.session.result?.reason, reason)
    valid(done)
  })
}

test('reused evidence IDs are not appended twice', async () => {
  const done = await runToEnd(
    await readySession(setupWith(tamperVerify((c) => c.evidence.push({ ...c.evidence[0] })))),
  )
  const ids = done.session.evidence.map((e) => e.id)
  assert.equal(new Set(ids).size, ids.length)
  valid(done)
})

test('a malformed first read ends failed', async () => {
  const { service } = setupWith((a) => ({
    ...a,
    read: async (handle) => {
      const update = await a.read(handle)
      if (update.status === 'completed' && update.result.phase === 'observe') update.result.cart.evidence = []
      return update
    },
  }))
  const created = await service.create(OWNER, checkout)
  const result = await service.sync(OWNER, created.session.id)
  assert.equal(result.session.stage, 'failed')
  valid(result)
})

const hanging = (wrap: (a: CheckoutAgent) => CheckoutAgent) => {
  let clock = Date.parse('2026-11-28T10:00:00.000Z')
  const now = () => new Date((clock += 1000))
  let available = true
  const agent = wrap(createReplayAgent({ now }))
  const service = createSessionService({
    store: createMemoryStore(() => clock), agentFor: () => (available ? agent : null),
    supportedUrl, now, deadlineMs: 60_000, providerTimeoutMs: 20,
  })
  return { service, advance: (ms: number) => (clock += ms), remove: () => (available = false) }
}

test('a hung status check returns a retryable error, then closes after the deadline', { timeout: 2000 }, async () => {
  const context = hanging((a) => ({ ...a, read: hang }))
  const { session } = await context.service.create(OWNER, checkout)
  await assert.rejects(context.service.sync(OWNER, session.id), status(503))
  context.advance(61_000)
  assert.equal((await context.service.sync(OWNER, session.id)).session.stage, 'failed')
})

test('a hung submission is treated as uncertain', { timeout: 2000 }, async () => {
  const context = hanging((a) => ({ ...a, startObserve: hang }))
  assert.equal((await context.service.create(OWNER, checkout)).session.stage, 'failed')
})

test('a run whose adapter disappeared closes after the deadline', async () => {
  const context = hanging((a) => a)
  const { session } = await context.service.create(OWNER, checkout)
  context.remove()
  context.advance(61_000)
  assert.equal((await context.service.sync(OWNER, session.id)).session.stage, 'failed')
})

for (const [name, change] of [
  ['no cart', (r: Record<string, unknown>) => delete r.cart],
  ['no evidence list', (r: Record<string, unknown>) => delete (r.cart as Record<string, unknown>).evidence],
  ['no order summary', (r: Record<string, unknown>) => delete (r.cart as Record<string, unknown>).snapshot],
] as const) {
  test(`a verification with ${name} ends unverified instead of sticking`, async () => {
    const done = await runToEnd(
      await readySession(setupWith((a) => ({
        ...a,
        read: async (handle) => {
          const update = await a.read(handle)
          if (update.status === 'completed' && update.result.phase === 'verify') {
            change(update.result as unknown as Record<string, unknown>)
          }
          return update
        },
      }))),
    )
    assert.equal(done.session.stage, 'unverified')
    assert.equal(done.session.result?.verifiedSavingsMinor, null)
    valid(done)
  })
}
