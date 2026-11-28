// Deterministic stand-in for the H adapter. Same interface, no network, no credentials.
// Everything needed to answer `read` is in the run ID, so any server instance can serve it.
import { randomUUID } from 'node:crypto'
import type { AgentPhase, AgentProgress, AgentResult, CheckoutAgent, RunHandle } from '../contracts.ts'
import { cartRead } from './replay-cart.ts'

export type ReplayScenario = 'match' | 'mismatch'
type Options = { scenario?: ReplayScenario; delayMs?: number; now?: () => Date }

const STEPS: Record<AgentPhase, [AgentProgress['type'], string][]> = {
  observe: [['cart_opened', 'Cart opened'], ['summary_read', 'Order summary read']],
  apply: [['change_started', 'Removing the approved extra'], ['change_applied', 'Cart summary updated']],
  verify: [['verification_started', 'Reading the checkout again'], ['verification_finished', 'Fresh total read']],
}

export function createReplayAgent({ scenario = 'match', delayMs = 0, now = () => new Date() }: Options) {
  let mutations = 0

  const start = (phase: AgentPhase, cartRef: string): RunHandle =>
    ({ id: `replay_${phase}_${now().getTime()}_${cartRef}_${randomUUID()}`, phase })

  const agent: CheckoutAgent = {
    async startObserve() {
      return start('observe', `cart-${randomUUID()}`)
    },
    async startApply({ cartRef }) {
      mutations++
      return start('apply', cartRef)
    },
    async startVerify({ cartRef }) {
      return start('verify', cartRef)
    },
    async read({ id, phase }) {
      const [prefix, idPhase, started, cartRef] = id.split('_')
      const startedAt = Number(started)
      if (prefix !== 'replay' || idPhase !== phase || !cartRef || !Number.isFinite(startedAt)) {
        return {
          status: 'failed',
          progress: [],
          error: { code: 'run_not_found', message: 'The replay run is not available.', retryable: true },
        }
      }
      const progress = STEPS[phase].map(([type, message]) =>
        ({ key: type, type, message, at: new Date(startedAt).toISOString() }))
      const current = now()
      if (current.getTime() < startedAt + delayMs) return { status: 'pending', progress: progress.slice(0, 1) }
      const at = current.toISOString()
      const result: AgentResult =
        phase === 'observe'
          ? { phase, cart: cartRead({ phase: 'observe', at }), cartRef, baselineRef: `${cartRef}-baseline` }
          : phase === 'apply'
            ? { phase, appliedAt: new Date(startedAt + delayMs).toISOString() }
            // The service only verifies after a completed apply, so the cover is gone.
            : { phase, cart: cartRead({
                phase: 'verify', at, cover: false, deliveryMinor: scenario === 'mismatch' ? 1300 : 800,
              }) }
      return { status: 'completed', progress, result }
    },
  }

  return { ...agent, mutationCount: () => mutations }
}
