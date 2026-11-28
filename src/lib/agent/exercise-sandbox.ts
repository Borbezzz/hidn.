// Direct exercise for the H adapter against the controlled sandbox.
// Requires HAI_API_KEY and a public SANDBOX_URL that H's cloud browser can reach.
import type { AgentUpdate, CartRead } from '../contracts.ts'
import { createHCheckoutAgent } from './index.ts'
import { formatMoney } from './money.ts'

const sandboxUrl = process.env.SANDBOX_URL
if (!sandboxUrl) throw new Error('Set SANDBOX_URL to an external checkout sandbox.')
const agent = createHCheckoutAgent({ sandboxUrl })

function total(cart: CartRead) {
  return formatMoney(cart.snapshot.totalMinor, cart.snapshot.currency)
}

async function waitFor(handle: { id: string; phase: 'observe' | 'apply' | 'verify' }, label: string): Promise<AgentUpdate> {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const update = await agent.read(handle)
    if (update.status === 'completed') return update
    if (update.status === 'failed') throw new Error(`${label} failed: ${update.error.message}`)
    await new Promise((resolve) => setTimeout(resolve, 3_000))
  }
  throw new Error(`${label} did not finish within six minutes.`)
}

console.log(`Sandbox: ${sandboxUrl}`)

const observe = await waitFor(await agent.startObserve({ url: '', hints: [] }), 'Observe')
if (observe.status !== 'completed' || observe.result.phase !== 'observe') throw new Error('Observe returned no cart.')
const baseline = observe.result.cart
console.log(`Observed: ${total(baseline)} (${baseline.snapshot.lines.map(({ label }) => label).join(', ')})`)
console.log('Baseline evidence:', baseline.evidence.map(({ excerpt }) => excerpt).join(' | '))

const apply = await waitFor(await agent.startApply({
  cartRef: observe.result.cartRef,
  baselineRef: observe.result.baselineRef,
  removeIds: ['cover'],
  operationId: `exercise-${Date.now()}`,
}), 'Apply')
if (apply.status !== 'completed' || apply.result.phase !== 'apply') throw new Error('Apply returned no result.')
console.log(`Applied at: ${apply.result.appliedAt}`)

const verify = await waitFor(await agent.startVerify({ cartRef: observe.result.cartRef }), 'Verify')
if (verify.status !== 'completed' || verify.result.phase !== 'verify') throw new Error('Verify returned no cart.')
const fresh = verify.result.cart
console.log(`Verified: ${total(fresh)} (${fresh.snapshot.lines.map(({ label }) => label).join(', ')})`)
console.log('Fresh evidence:', fresh.evidence.map(({ excerpt }) => excerpt).join(' | '))

if (baseline.snapshot.totalMinor !== 14_000) throw new Error(`Expected a £140.00 baseline, read ${total(baseline)}.`)
if (fresh.snapshot.totalMinor !== 12_800) throw new Error(`Expected a £128.00 fresh read, read ${total(fresh)}.`)
if (fresh.snapshot.lines.some(({ id, label }) => id === 'cover' || label === 'Protection cover')) {
  throw new Error('Protection cover is still in the fresh read.')
}
console.log('Sandbox exercise passed: £140.00 → £128.00 with cover absent.')
