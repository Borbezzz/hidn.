import { createHash, randomUUID } from 'node:crypto'
import type {
  AgentProgress, AgentUpdate, CheckoutAgent, RunHandle, SessionError,
} from '../contracts.ts'
import { HClientError, createHClient, type HSession } from './h-client.ts'
import { formatMoney } from './money.ts'
import {
  baselineRefFor, cartReadFromAnswer, decodeCartRef, decodeHandle, encodeCartRef, encodeHandle,
  rawCartAnswerSchema,
} from './parse.ts'
import { RULES, applyPrompt, observePrompt, verifyPrompt } from './prompt.ts'

export type HCheckoutAgentOptions = {
  apiKey?: string
  baseUrl?: string
  fetch?: typeof fetch
  /** Public sandbox URL. Falls back to SANDBOX_URL, then VERCEL_URL + /sandbox. */
  sandboxUrl?: string
  timeoutMs?: number
  idleTimeoutS?: number
  maxTimeS?: number
  maxSteps?: number
  now?: () => Date
  cancelOnFinish?: boolean
  checkBaseline?: (input: { cartKey: string; baselineRef: string; removeIds: string[] }) => Promise<boolean>
}

const AGENT = 'h/web-surfer-flash'
const TIMEZONE = 'Europe/London'

export function isHConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.HAI_API_KEY)
}

function sandboxBase(explicit?: string): string {
  const raw = explicit?.trim() || process.env.SANDBOX_URL?.trim()
    || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}/sandbox` : '')
  if (!raw) return ''
  return /\/sandbox(?:[?#].*)?$/.test(raw) ? raw : `${raw.replace(/\/+$/, '')}/sandbox`
}

function withCart(url: string, cartKey: string, readOnly: boolean): string | undefined {
  try {
    const parsed = new URL(url)
    parsed.searchParams.set('cart', cartKey)
    if (readOnly) parsed.searchParams.set('readonly', '1')
    else parsed.searchParams.delete('readonly')
    return parsed.toString()
  } catch {
    return undefined
  }
}

function hashAnswer(answer: unknown): string {
  return createHash('sha256').update(JSON.stringify(answer ?? null)).digest('hex').slice(0, 24)
}

function isDone(status: string) {
  return status === 'idle' || status === 'completed'
}

function isFailure(status: string) {
  return status === 'failed' || status === 'timed_out' || status === 'interrupted'
}

/**
 * H Company adapter for the shared CheckoutAgent contract.
 *
 * Observe and apply share one interactive browser session. Verify starts a fresh
 * read-only session against the same cart URL and never receives the projection.
 */
export function createHCheckoutAgent(options: HCheckoutAgentOptions = {}): CheckoutAgent {
  const apiKey = options.apiKey ?? process.env.HAI_API_KEY ?? ''
  const client = apiKey
    ? createHClient({
        apiKey,
        baseUrl: options.baseUrl ?? process.env.HAI_API_BASE_URL,
        fetch: options.fetch,
        timeoutMs: options.timeoutMs,
      })
    : null
  const sandbox = sandboxBase(options.sandboxUrl)
  const now = options.now ?? (() => new Date())
  const idleTimeoutS = options.idleTimeoutS ?? 900
  const maxTimeS = options.maxTimeS ?? 130
  const maxSteps = options.maxSteps
  const cancelOnFinish = options.cancelOnFinish ?? true

  function requireClient() {
    if (!client) throw new HClientError(0, 'missing_api_key', 'HAI_API_KEY is not configured.', false)
    return client
  }

  async function cancel(sessionId: string) {
    if (!cancelOnFinish) return
    try {
      await client?.cancelSession(sessionId)
    } catch {
      // The answer is already read. A failed cleanup must not turn a result into a failure.
    }
  }

  function failed(
    message: string,
    progress: AgentProgress[],
    retryable = false,
    code = 'agent_failed',
  ): AgentUpdate {
    return { status: 'failed', progress, error: { code, message, retryable } }
  }

  function hError(session: HSession): SessionError {
    const code = session.status.error_code ?? 'provider_error'
    const message = session.status.error
      ?? (session.status.status === 'timed_out'
        ? 'The browser task timed out.'
        : 'The browser agent could not finish the checkout task.')
    return {
      code: `h_${code}`,
      message,
      retryable: code === 'timeout' || code === 'environment_error' || code === 'internal',
    }
  }

  function baseProgress(state: { phase: RunHandle['phase']; startedAt: string }): AgentProgress[] {
    if (state.phase === 'observe') {
      return [{ key: 'cart_opened', type: 'cart_opened', message: 'Opening the checkout in the browser', at: state.startedAt }]
    }
    if (state.phase === 'apply') {
      return [{ key: 'change_started', type: 'change_started', message: 'Removing the approved optional extra', at: state.startedAt }]
    }
    return [{
      key: 'verification_started', type: 'verification_started',
      message: 'Reading the checkout again in a fresh browser', at: state.startedAt,
    }]
  }

  return {
    async startObserve({ url, hints }) {
      const target = url.trim() || sandbox
      if (!target) {
        throw new HClientError(0, 'missing_checkout_url', 'Set SANDBOX_URL or send an HTTPS checkout URL.', false)
      }
      const startedAt = now().toISOString()
      const turn = randomUUID()
      const session = await requireClient().createSession({
        agent: AGENT,
        messages: observePrompt(target, hints, turn),
        idle_timeout_s: idleTimeoutS,
        max_time_s: maxTimeS,
        ...(maxSteps ? { max_steps: maxSteps } : {}),
        timezone: TIMEZONE,
        overrides: {
          'agent.instructions': RULES,
          'agent.environments[kind=web].start_url': target,
          'agent.environments[kind=web].mode': { type: 'text', chunk_size: 12000 },
        },
      }, `observe-${turn}`)
      return {
        id: encodeHandle({ phase: 'observe', sessionId: session.id, startedAt, turn }),
        phase: 'observe',
      }
    },

    async startApply({ cartRef, baselineRef, removeIds }) {
      const decoded = decodeCartRef(cartRef)
      if (!decoded?.sessionId) {
        throw new HClientError(0, 'cart_session_missing', 'The observed browser session is no longer available.', false)
      }
      if (options.checkBaseline && !await options.checkBaseline({ cartKey: decoded.cartKey, baselineRef, removeIds })) {
        await cancel(decoded.sessionId)
        throw new HClientError(0, 'cart_changed', 'The cart changed after it was read. Start a fresh checkout.', false)
      }
      const startedAt = now().toISOString()
      const turn = randomUUID()
      const labels = removeIds.map((id) => decoded.removable?.find((entry) => entry.id === id)?.label ?? '')
      await requireClient().sendMessage(decoded.sessionId, applyPrompt(removeIds, decoded.cartKey, turn, labels))
      return {
        id: encodeHandle({
          phase: 'apply', sessionId: decoded.sessionId, cartRef, baselineRef, removeIds, startedAt, turn,
          previousAnswerHash: decoded.answerHash, removeLabels: labels.filter(Boolean),
        }),
        phase: 'apply',
      }
    },

    async startVerify({ cartRef }) {
      const decoded = decodeCartRef(cartRef)
      if (!decoded) throw new HClientError(0, 'cart_reference_invalid', 'The cart reference could not be read.', false)
      const verifyUrl = decoded.verifyUrl ?? (sandbox ? withCart(sandbox, decoded.cartKey, true) : undefined)
      if (!verifyUrl) {
        throw new HClientError(0, 'verify_url_missing', 'A fresh read-only cart URL is not available.', false)
      }
      const startedAt = now().toISOString()
      const turn = randomUUID()
      const session = await requireClient().createSession({
        agent: AGENT,
        messages: verifyPrompt(verifyUrl, turn),
        idle_timeout_s: idleTimeoutS,
        max_time_s: maxTimeS,
        ...(maxSteps ? { max_steps: maxSteps } : {}),
        timezone: TIMEZONE,
        overrides: {
          'agent.instructions': RULES,
          'agent.environments[kind=web].start_url': verifyUrl,
          'agent.environments[kind=web].mode': { type: 'text', chunk_size: 20000 },
        },
      }, `verify-${turn}`)
      return {
        id: encodeHandle({ phase: 'verify', sessionId: session.id, cartRef, startedAt, turn }),
        phase: 'verify',
      }
    },

    async read(handle) {
      const state = decodeHandle(handle.id)
      if (!state || state.phase !== handle.phase) {
        return failed('The browser run is not available.', [], true, 'run_not_found')
      }

      let session: HSession
      try {
        session = await requireClient().getSession(state.sessionId)
      } catch (cause) {
        if (cause instanceof HClientError && cause.status === 404) {
          return failed('The browser session is no longer available.', baseProgress(state), true, 'run_not_found')
        }
        throw cause
      }

      const status = session.status.status
      const at = now().toISOString()
      const progress = baseProgress(state)

      if (isFailure(status)) {
        await cancel(state.sessionId)
        return { status: 'failed', progress, error: hError(session) }
      }
      if (!isDone(status)) return { status: 'pending', progress }

      const answer = session.latest_answer
      if (answer === null || answer === undefined) {
        await cancel(state.sessionId)
        return failed('The browser agent finished without an order summary.', progress, true, 'no_answer')
      }

      // An interactive session keeps its previous answer until the follow-up turn starts.
      if (state.phase === 'apply' && state.previousAnswerHash && hashAnswer(answer) === state.previousAnswerHash) {
        return { status: 'pending', progress }
      }

      let payload: unknown = answer
      if (typeof answer === 'string') {
        try { payload = JSON.parse(answer.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, '')) }
        catch { payload = null }
      }
      const raw = rawCartAnswerSchema.safeParse(payload)
      if (!raw.success) {
        await cancel(state.sessionId)
        return failed('The browser agent returned an unreadable order summary.', progress, true, 'answer_invalid')
      }
      if (raw.data.turn !== state.turn) {
        await cancel(state.sessionId)
        return failed('The browser agent returned an answer for a different task.', progress, true, 'stale_answer')
      }

      const capturedAt = session.finished_at && !Number.isNaN(Date.parse(session.finished_at))
        ? session.finished_at
        : at
      const parsed = cartReadFromAnswer(
        raw.data,
        state.phase === 'observe' ? 'observe' : 'verify',
        capturedAt,
      )
      if (!parsed.ok) {
        await cancel(state.sessionId)
        return failed(parsed.message, progress, true, 'answer_invalid')
      }

      if (state.phase === 'observe') {
        const { cart } = parsed
        const verifyUrl = sandbox ? withCart(sandbox, cart.cartKey, true) : raw.data.pageUrl
        const cartRef = encodeCartRef({
          cartKey: cart.cartKey,
          verifyUrl,
          sessionId: state.sessionId,
          answerHash: hashAnswer(answer),
          removable: cart.snapshot.lines
            .filter(({ removable }) => removable)
            .map(({ id, label, amountMinor }) => ({ id, label, amountMinor })),
        })
        const summary = formatMoney(cart.snapshot.totalMinor, cart.snapshot.currency)
        return {
          status: 'completed',
          progress: [...progress, {
            key: 'summary_read', type: 'summary_read',
            message: `Read the ${summary} order summary`, at,
            evidenceIds: [cart.snapshot.totalEvidenceId],
          }],
          result: { phase: 'observe', cart, cartRef, baselineRef: baselineRefFor(cart) },
        }
      }

      if (state.phase === 'apply') {
        const removedLabels = state.removeLabels ?? []
        const remaining = parsed.cart.snapshot.lines.filter((line) => (
          state.removeIds.includes(line.id)
          || removedLabels.some((label) => label.toLowerCase() === line.label.toLowerCase())
        ))
        if (remaining.length > 0) {
          await cancel(state.sessionId)
          return failed(
            `The approved expense is still in the cart: ${remaining.map(({ label }) => label).join(', ')}.`,
            progress,
            true,
            'removal_not_applied',
          )
        }
        await cancel(state.sessionId)
        const summary = formatMoney(parsed.cart.snapshot.totalMinor, parsed.cart.snapshot.currency)
        return {
          status: 'completed',
          progress: [...progress, {
            key: 'change_applied', type: 'change_applied',
            message: `Removed the approved extra; the cart now reads ${summary}`, at,
            evidenceIds: [parsed.cart.snapshot.totalEvidenceId],
          }],
          result: { phase: 'apply', appliedAt: capturedAt },
        }
      }

      await cancel(state.sessionId)
      const summary = formatMoney(parsed.cart.snapshot.totalMinor, parsed.cart.snapshot.currency)
      return {
        status: 'completed',
        progress: [...progress, {
          key: 'verification_finished', type: 'verification_finished',
          message: `Fresh read shows ${summary}`, at,
          evidenceIds: [parsed.cart.snapshot.totalEvidenceId],
        }],
        result: { phase: 'verify', cart: parsed.cart },
      }
    },
  }
}
