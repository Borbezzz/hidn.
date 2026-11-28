import assert from 'node:assert/strict'
import test from 'node:test'
import type { AgentUpdate } from '../contracts.ts'
import { createHCheckoutAgent } from './h-checkout-agent.ts'
import { HClientError } from './h-client.ts'

type Phase = 'observe' | 'apply' | 'verify'

type FakeSession = {
  id: string
  phase: Phase
  turn: string
  status: string
  polls: number
  answer: unknown
  nextAnswer?: unknown
  messages: string[]
  canceled: boolean
}

type FakeOptions = {
  observeAnswer?: unknown
  applyAnswer?: (turn: string) => unknown
  verifyAnswer?: (turn: string) => unknown
  failStatus?: 'failed' | 'timed_out' | 'interrupted'
  missingSession?: boolean
}

function cartAnswer(turn: string, total: string, includeCover: boolean) {
  const lines = [
    { id: 'item-headphones', label: 'Headphones', kind: 'item', amount: '£100.00', removable: false, evidence: 'Headphones £100.00' },
    { id: 'tax', label: 'Tax', kind: 'tax', amount: '£20.00', removable: false, evidence: 'Tax £20.00' },
    { id: 'delivery', label: 'Delivery', kind: 'delivery', amount: '£8.00', removable: false, evidence: 'Delivery £8.00' },
    ...(includeCover
      ? [{ id: 'cover', label: 'Protection cover', kind: 'add_on', amount: '£12.00', removable: true, evidence: 'Protection cover £12.00' }]
      : []),
  ]
  return {
    turn,
    cartKey: 'cart_test',
    currency: 'GBP',
    total,
    lines,
    totalEvidence: `Order total ${total}`,
    requiredItems: [{ itemKey: 'item-headphones', quantity: 1 }],
    pageUrl: 'https://sandbox.example/sandbox?cart=cart_test',
  }
}

function turnFrom(message: string) {
  return /turn set to exactly "([^"]+)"/.exec(message)?.[1] ?? 'missing-turn'
}

function phaseFrom(message: string): Phase {
  if (message.includes('TASK: OBSERVE')) return 'observe'
  if (message.includes('TASK: APPLY')) return 'apply'
  return 'verify'
}

function fakeH(options: FakeOptions = {}) {
  const sessions = new Map<string, FakeSession>()
  let seq = 0

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(String(input))
    const method = init?.method ?? 'GET'
    const parts = url.pathname.split('/').filter(Boolean)
    const index = parts.lastIndexOf('sessions')
    const rest = parts.slice(index + 1)

    if (method === 'POST' && rest.length === 0) {
      const body = JSON.parse(String(init?.body ?? '{}')) as { messages?: string }
      const message = typeof body.messages === 'string' ? body.messages : JSON.stringify(body.messages)
      const phase = phaseFrom(message)
      const turn = turnFrom(message)
      const id = `h-${++seq}`
      const answer = phase === 'observe'
        ? options.observeAnswer ?? cartAnswer(turn, '£140.00', true)
        : phase === 'verify'
          ? options.verifyAnswer?.(turn) ?? cartAnswer(turn, '£128.00', false)
          : cartAnswer(turn, '£128.00', false)
      sessions.set(id, { id, phase, turn, status: 'running', polls: 0, answer, messages: [message], canceled: false })
      return Response.json({ id, status: { status: 'running' } }, { status: 201 })
    }

    if (rest.length === 1 && method === 'GET') {
      const session = sessions.get(rest[0])
      if (!session || options.missingSession) {
        return Response.json({ error: 'not found' }, { status: 404 })
      }
      session.polls += 1
      if (options.failStatus) {
        return Response.json({
          id: session.id,
          status: { status: options.failStatus, error: 'browser failed', error_code: 'environment_error' },
          latest_answer: null,
        })
      }
      if (session.phase === 'observe' || session.phase === 'verify') {
        session.status = 'idle'
        return Response.json({
          id: session.id,
          status: { status: 'idle', outcome: 'success' },
          latest_answer: session.answer,
        })
      }
      if (session.polls === 1) {
        // The interactive session still holds the observe answer before the apply turn lands.
        return Response.json({ id: session.id, status: { status: 'idle' }, latest_answer: session.answer })
      }
      session.status = 'idle'
      session.answer = session.nextAnswer ?? session.answer
      return Response.json({ id: session.id, status: { status: 'idle' }, latest_answer: session.answer })
    }

    if (rest.length === 2 && rest[1] === 'messages' && method === 'POST') {
      const session = sessions.get(rest[0])
      if (!session) return Response.json({ error: 'not found' }, { status: 404 })
      const body = JSON.parse(String(init?.body ?? '{}')) as { message: string }
      session.messages.push(body.message)
      session.phase = 'apply'
      session.turn = turnFrom(body.message)
      session.nextAnswer = options.applyAnswer?.(session.turn) ?? cartAnswer(session.turn, '£128.00', false)
      session.polls = 0
      session.status = 'running'
      return Response.json({ status: 'pending' }, { status: 202 })
    }

    if (rest.length === 1 && method === 'DELETE') {
      const session = sessions.get(rest[0])
      if (session) session.canceled = true
      return new Response(null, { status: 204 })
    }

    return Response.json({ error: 'unhandled' }, { status: 500 })
  }

  return { fetchImpl, sessions }
}

function agentFor(fetchImpl: typeof fetch) {
  return createHCheckoutAgent({
    apiKey: 'test-key',
    baseUrl: 'https://h.example/api/v2',
    fetch: fetchImpl,
    sandboxUrl: 'https://sandbox.example',
    now: () => new Date('2026-11-28T10:00:00Z'),
    cancelOnFinish: false,
  })
}

function completed(update: AgentUpdate): Extract<AgentUpdate, { status: 'completed' }> {
  if (update.status === 'failed') throw new Error(update.error.message)
  if (update.status !== 'completed') throw new Error(`Expected a completed run, received ${update.status}.`)
  return update
}

test('observes £140.00, removes only cover, and reads £128.00 in a fresh session', async () => {
  const { fetchImpl, sessions } = fakeH()
  const agent = agentFor(fetchImpl)

  const observed = completed(await agent.read(await agent.startObserve({ url: '', hints: ['Cover has a visible Remove control.'] })))
  assert.equal(observed.result.phase, 'observe')
  if (observed.result.phase !== 'observe') return
  assert.equal(observed.result.cart.snapshot.totalMinor, 14_000)
  assert.equal(observed.result.cart.snapshot.lines.find(({ id }) => id === 'cover')?.removable, true)
  assert.ok(observed.result.cartRef.startsWith('cartref.'))
  assert.ok(observed.progress.some(({ type }) => type === 'summary_read'))

  const applyHandle = await agent.startApply({
    cartRef: observed.result.cartRef,
    baselineRef: observed.result.baselineRef,
    removeIds: ['cover'],
    operationId: 'op-1',
  })
  const stale = await agent.read(applyHandle)
  assert.equal(stale.status, 'pending')

  const applied = completed(await agent.read(applyHandle))
  assert.equal(applied.result.phase, 'apply')
  if (applied.result.phase !== 'apply') return
  assert.ok(applied.result.appliedAt)

  const verified = completed(await agent.read(await agent.startVerify({ cartRef: observed.result.cartRef })))
  assert.equal(verified.result.phase, 'verify')
  if (verified.result.phase !== 'verify') return
  assert.equal(verified.result.cart.snapshot.totalMinor, 12_800)
  assert.equal(verified.result.cart.snapshot.lines.some(({ id }) => id === 'cover'), false)

  const allSessions = [...sessions.values()]
  const observeSession = allSessions[0]
  const verifySession = allSessions.find(({ messages }) => messages[0].includes('TASK: VERIFY'))
  assert.ok(observeSession?.messages.some((message) => message.includes('"cover"')))
  assert.ok(verifySession?.messages[0].includes('readonly=1'))
  assert.ok(verifySession?.messages[0].includes('cart_test'))
  assert.equal(verifySession?.messages[0].includes('128'), false)
  assert.equal(verifySession?.messages[0].toLowerCase().includes('projected'), false)
})

test('fails when the approved line is still in the cart after apply', async () => {
  const { fetchImpl } = fakeH({ applyAnswer: (turn) => cartAnswer(turn, '£140.00', true) })
  const agent = agentFor(fetchImpl)
  const observed = completed(await agent.read(await agent.startObserve({ url: '', hints: [] })))
  if (observed.result.phase !== 'observe') return

  const handle = await agent.startApply({
    cartRef: observed.result.cartRef,
    baselineRef: observed.result.baselineRef,
    removeIds: ['cover'],
    operationId: 'op-2',
  })
  assert.equal((await agent.read(handle)).status, 'pending')
  const failed = await agent.read(handle)
  assert.equal(failed.status, 'failed')
  if (failed.status !== 'failed') return
  assert.equal(failed.error.code, 'removal_not_applied')
})

test('fails on an unreadable answer', async () => {
  const { fetchImpl } = fakeH({ observeAnswer: 'not a cart' })
  const agent = agentFor(fetchImpl)
  const update = await agent.read(await agent.startObserve({ url: '', hints: [] }))
  assert.equal(update.status, 'failed')
  if (update.status !== 'failed') return
  assert.equal(update.error.code, 'answer_invalid')
})

test('rejects an answer for a different turn', async () => {
  const { fetchImpl } = fakeH({ observeAnswer: cartAnswer('other-turn', '£140.00', true) })
  const agent = agentFor(fetchImpl)
  const update = await agent.read(await agent.startObserve({ url: '', hints: [] }))
  assert.equal(update.status, 'failed')
  if (update.status !== 'failed') return
  assert.equal(update.error.code, 'stale_answer')
})

test('maps a failed browser session to a typed error', async () => {
  const { fetchImpl } = fakeH({ failStatus: 'failed' })
  const agent = agentFor(fetchImpl)
  const update = await agent.read(await agent.startObserve({ url: '', hints: [] }))
  assert.equal(update.status, 'failed')
  if (update.status !== 'failed') return
  assert.equal(update.error.code, 'h_environment_error')
  assert.equal(update.error.retryable, true)
})

test('reports a missing browser session', async () => {
  const { fetchImpl } = fakeH({ missingSession: true })
  const agent = agentFor(fetchImpl)
  const update = await agent.read(await agent.startObserve({ url: '', hints: [] }))
  assert.equal(update.status, 'failed')
  if (update.status !== 'failed') return
  assert.equal(update.error.code, 'run_not_found')
})

test('requires an API key and a readable cart reference', async () => {
  const agent = createHCheckoutAgent({ apiKey: '', sandboxUrl: 'https://sandbox.example' })
  await assert.rejects(
    () => agent.startObserve({ url: '', hints: [] }),
    (error: unknown) => error instanceof HClientError && error.code === 'missing_api_key',
  )
  await assert.rejects(
    () => agent.startApply({ cartRef: 'not-a-cart', baselineRef: 'x', removeIds: ['cover'], operationId: 'op-3' }),
    (error: unknown) => error instanceof HClientError && error.code === 'cart_session_missing',
  )
})
