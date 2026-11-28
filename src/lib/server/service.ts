// Session state machine: observing → ready → applying → verifying → verified | unverified.
import { randomUUID } from 'node:crypto'
import {
  agentUpdateSchema, applyRequestSchema, createSessionRequestSchema, evidenceSchema, sessionEnvelopeSchema,
} from '../contracts.ts'
import type {
  AgentUpdate, CheckoutAgent, CheckoutSession, SessionEnvelope, SessionError, Source,
} from '../contracts.ts'
import type { MerchantHints } from '../memory/merchant-memory.ts'
import { projectTotal, verifyCheckout } from './reconcile.ts'
import type { SessionRecord, SessionStore } from './store.ts'

export class HttpError extends Error {
  status: number
  error: SessionError
  constructor(status: number, code: string, message: string, retryable = false) {
    super(message)
    this.status = status
    this.error = { code, message, retryable }
  }
}

type Dependencies = {
  store: SessionStore
  agentFor: (source: Source) => CheckoutAgent | null
  supportedUrl: (url: string) => boolean | 'sandbox'
  hints?: MerchantHints
  now?: () => Date
  deadlineMs?: number
  providerTimeoutMs?: number
}

const ACTIVE = new Set<CheckoutSession['stage']>(['observing', 'applying', 'verifying'])

/** Replay and sandbox observations stay apart from live merchant records. */
const memoryHost = (source: Source, merchant: string) => (source === 'live' ? merchant : `${source}:${merchant}`)

function parseCreate(body: unknown, supportedUrl: Dependencies['supportedUrl']): { source: Source; url: string } {
  const parsed = createSessionRequestSchema.safeParse(body)
  if (!parsed.success) {
    throw new HttpError(422, 'invalid_request', 'Send an HTTPS checkout link or choose a demo.')
  }
  if ('demo' in parsed.data) return { source: parsed.data.demo, url: '' }
  const approvedTarget = supportedUrl(parsed.data.checkoutUrl)
  if (!approvedTarget) {
    throw new HttpError(422, 'unsupported_checkout', 'That checkout is not supported yet. Try the demo checkout.')
  }
  return { source: approvedTarget === 'sandbox' ? approvedTarget : 'live', url: parsed.data.checkoutUrl }
}

function parseApply(body: unknown) {
  // Duplicate or empty removals are rejected by the shared schema.
  const parsed = applyRequestSchema.safeParse(body)
  if (!parsed.success) {
    throw new HttpError(422, 'invalid_request', 'Send a revision, distinct removeIds and an operationId.')
  }
  return parsed.data
}

/** Gives up on a provider call that does not answer; the work behind it is not cancelled. */
function bounded<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('provider timeout')), ms)
    work.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}

export function createSessionService({
  store, agentFor, supportedUrl, hints, now = () => new Date(), deadlineMs = 180_000,
  providerTimeoutMs = 8_000,
}: Dependencies) {
  const timestamp = () => now().toISOString()

  const envelope = ({ session, events }: SessionRecord, after = 0): SessionEnvelope => ({
    session,
    events: events.filter((e) => e.seq > after),
    cursor: events.at(-1)?.seq ?? 0,
  })

  async function load(ownerId: string, id: string) {
    const record = await store.get(id)
    if (!record || record.ownerId !== ownerId) {
      throw new HttpError(404, 'session_not_found', 'Session not found. Start a new checkout.')
    }
    return record
  }

  function requireAgent(source: Source) {
    const agent = agentFor(source)
    if (!agent) throw new HttpError(503, 'provider_unavailable', 'The live browser agent is not available.', true)
    return agent
  }

  /** Ends an active session: a failed first read is `failed`; anything after approval is `unverified`. */
  function fail(record: SessionRecord, error: SessionError) {
    const { session } = record
    if (session.stage === 'observing') session.stage = 'failed'
    else {
      session.stage = 'unverified'
      session.result = { status: 'unverified', observed: null, verifiedSavingsMinor: null,
        reason: error.code === 'cart_changed' ? 'cart_changed' : 'provider_error' }
    }
    session.error = error
    record.run = null
    record.events.push({ seq: record.events.length + 1, at: timestamp(), type: 'run_failed', message: error.message })
  }

  const providerError = (message: string): SessionError => ({ code: 'provider_error', message, retryable: true })

  /** Saves, or returns whatever a concurrent request saved first. */
  async function commit(record: SessionRecord, after: number) {
    if (await store.save(record)) return envelope(record, after)
    return envelope((await store.get(record.session.id))!, after)
  }

  /** Starts a provider task for an already-claimed stage and stores its handle. */
  async function launch(id: string, start: () => Promise<SessionRecord['run']>, after = 0) {
    let run: SessionRecord['run'] = null
    let failure: SessionError | null = null
    try {
      run = await bounded(start(), providerTimeoutMs)
    } catch (cause) {
      const code = cause instanceof Error && 'code' in cause ? cause.code : null
      failure = code === 'cart_changed'
        ? { code: 'cart_changed', message: 'The cart changed after it was read. Start a fresh checkout.', retryable: false }
        : code === 'sandbox_unreachable'
          ? { code, message: 'The browser sandbox could not be reached. Try the sample checkout.', retryable: true }
          : providerError('The browser task could not be confirmed. Check the cart before trying again.')
    }
    const record = (await store.get(id))!
    if (!ACTIVE.has(record.session.stage)) return envelope(record, after)
    if (failure) fail(record, failure)
    else record.run = run
    return commit(record, after)
  }

  function addProgress(record: SessionRecord, runId: string, progress: AgentUpdate['progress']) {
    for (const { key, ...event } of progress) {
      const seen = `${runId}:${key}`
      if (record.seenProgress.includes(seen)) continue
      record.seenProgress.push(seen)
      record.events.push({ ...event, seq: record.events.length + 1 })
    }
  }

  return {
    async create(ownerId: string, body: unknown) {
      const { source, url } = parseCreate(body, supportedUrl)
      const agent = requireAgent(source)
      const id = randomUUID()
      const merchant = source === 'live' ? new URL(url).hostname : 'Demo Shop'
      const remembered = (await hints?.lookup(memoryHost(source, merchant))) ?? []
      const at = timestamp()
      await store.insert({
        version: 0, ownerId, createdAt: at, seenProgress: [],
        events: remembered.map((message, i) => ({ seq: i + 1, at, type: 'merchant_hint', message })),
        run: null, runStartedAt: at, cart: null, cartRef: null, baselineRef: null,
        appliedAt: null, operation: null,
        session: {
          id, revision: 0, source, merchant,
          stage: 'observing', baseline: null, approved: null, result: null, evidence: [], error: null,
        },
      })
      return launch(id, () => agent.startObserve({ url, hints: remembered }))
    },

    async get(ownerId: string, id: string, after = 0) {
      return envelope(await load(ownerId, id), after)
    },

    async apply(ownerId: string, id: string, body: unknown): Promise<SessionEnvelope> {
      const request = parseApply(body)
      const fingerprint = JSON.stringify([request.revision, [...request.removeIds].sort()])
      const record = await load(ownerId, id)
      const { session } = record

      if (record.operation) {
        if (record.operation.id === request.operationId && record.operation.fingerprint === fingerprint) {
          return envelope(record)
        }
        throw new HttpError(409, 'operation_conflict', 'This checkout already has an approved change.')
      }
      if (session.stage !== 'ready' || !session.baseline) {
        throw new HttpError(409, 'not_ready', 'The checkout is not ready for changes.', true)
      }
      if (request.revision !== session.revision) {
        throw new HttpError(409, 'stale_revision', 'The checkout changed. Review it again.', true)
      }
      const projection = projectTotal(session.baseline, request.removeIds)
      if (!projection.ok) throw new HttpError(422, 'invalid_removal', projection.message)
      const agent = requireAgent(session.source)

      session.stage = 'applying'
      session.revision += 1
      session.approved = { removeIds: request.removeIds, projectedTotalMinor: projection.projectedTotalMinor }
      record.operation = { id: request.operationId, fingerprint }
      record.runStartedAt = timestamp()
      // Persist the intent before touching the cart. Losing this race means someone else claimed it.
      if (!(await store.save(record))) return this.apply(ownerId, id, body)

      return launch(id, () => agent.startApply({
        cartRef: record.cartRef!, baselineRef: record.baselineRef!,
        removeIds: request.removeIds, operationId: request.operationId,
      }))
    },

    async sync(ownerId: string, id: string, after = 0): Promise<SessionEnvelope> {
      const record = await load(ownerId, id)
      const { session, run } = record
      if (!ACTIVE.has(session.stage)) return envelope(record, after)
      const overdue = now().getTime() - Date.parse(record.runStartedAt) > deadlineMs
      const timeout = providerError('The browser task took too long.')

      if (!run) {
        if (!overdue) return envelope(record, after)
        fail(record, timeout)
        return commit(record, after)
      }

      if (overdue && !agentFor(session.source)) {
        fail(record, timeout)
        return commit(record, after)
      }
      const agent = requireAgent(session.source)
      let update: AgentUpdate
      try {
        update = await bounded(agent.read(run), providerTimeoutMs)
      } catch {
        if (!overdue) {
          throw new HttpError(503, 'provider_unreachable', 'Could not reach the browser agent. Retrying.', true)
        }
        fail(record, timeout)
        return commit(record, after)
      }
      // A completed verification is classified by reconciliation, so a bad read gets a specific reason.
      const verification = update.status === 'completed' && update.result.phase === 'verify'
      const checked = agentUpdateSchema.safeParse(
        verification ? { status: 'pending', progress: update.progress } : update,
      )
      if (!checked.success) {
        fail(record, providerError('The browser agent returned an unreadable result. Try again.'))
        return commit(record, after)
      }
      addProgress(record, run.id, update.progress)

      if (update.status === 'failed') fail(record, update.error)
      else if (update.status === 'pending') {
        if (overdue) fail(record, timeout)
      } else if (update.result.phase !== run.phase) {
        fail(record, providerError('The browser agent returned an unexpected result.'))
      } else if (update.result.phase === 'observe') {
        const { cart, cartRef, baselineRef } = update.result
        Object.assign(record, { cart, cartRef, baselineRef, run: null })
        Object.assign(session, { stage: 'ready', revision: 1, baseline: cart.snapshot, evidence: cart.evidence })
      } else if (update.result.phase === 'apply') {
        record.appliedAt = update.result.appliedAt
        record.run = null
        record.runStartedAt = timestamp()
        session.stage = 'verifying'
        // Claim verification first, so overlapping syncs start it only once.
        if (!(await store.save(record))) return envelope((await store.get(id))!, after)
        // The verifier receives the cart only, never the projected price.
        return launch(id, () => agent.startVerify({ cartRef: record.cartRef! }), after)
      } else {
        const { cart } = update.result
        try {
          session.result = verifyCheckout({
            baseline: record.cart!, approved: session.approved!, fresh: cart, appliedAt: record.appliedAt!,
          })
        } catch {
          // A read too malformed to compare must still end the session.
          fail(record, providerError('The fresh read could not be understood. Check the cart.'))
          return commit(record, after)
        }
        session.stage = session.result.status
        const known = new Set(session.evidence.map((e) => e.id))
        for (const entry of cart.evidence) {
          if (entry.phase !== 'verify' || known.has(entry.id) || !evidenceSchema.safeParse(entry).success) continue
          known.add(entry.id)
          session.evidence.push(entry)
        }
        record.run = null
        // Last guard: never publish a result the shared contract rejects.
        if (!sessionEnvelopeSchema.safeParse(envelope(record)).success) {
          session.evidence = session.evidence.filter((e) => e.phase === 'observe')
          fail(record, providerError('The fresh read could not be confirmed. Check the cart.'))
          return commit(record, after)
        }
        // Only a reconciled read teaches the merchant memory. Not awaited: it must not slow checkout.
        if (session.result.status === 'verified' || session.result.reason === 'different_total') {
          const labels = record.cart!.snapshot.lines.filter((l) => l.removable).map((l) => l.label)
          void hints?.record(memoryHost(session.source, session.merchant), labels, timestamp())
        }
      }
      return commit(record, after)
    },
  }
}

export type SessionService = ReturnType<typeof createSessionService>
