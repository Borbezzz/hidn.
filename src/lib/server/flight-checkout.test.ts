import assert from 'node:assert/strict'
import test from 'node:test'
import { sampleFlightItinerary } from '../../features/flights/flight-data.ts'
import { capturedDemoFares } from './flight-captures.ts'
import { checkoutOffer, readCheckoutTicket, updateFlightCheckout } from './flight-checkout.ts'

test('guest checkout verifies each charge, resumes the same browser to remove and restore it, and verifies the handoff fresh', async (context) => {
  context.mock.property(process, 'env', { ...process.env, HAI_API_KEY: 'demo-key', SESSION_SIGNING_SECRET: 's'.repeat(32) })
  const offer = capturedDemoFares(0)[0]
  const request = { ...sampleFlightItinerary.requests[0], seat: 'Any seat' as const, baggage: 'Personal item' as const, extras: { insurance: true } }
  const initial = checkoutOffer(offer, request, 'demo')!
  assert.ok(readCheckoutTicket(initial))
  const stroller = checkoutOffer(offer, { ...request, extras: { stroller: true } }, 'live')
  assert.ok(stroller)
  assert.deepEqual(readCheckoutTicket(stroller)?.wanted, [{ id: 'stroller', label: 'one baby stroller or pushchair' }])
  assert.equal(readCheckoutTicket(initial + 's'), undefined)
  assert.equal(checkoutOffer({ ...offer, sourceUrl: 'https://www.google.com.example.org/travel/flights' }, request, 'live'), undefined)
  const flightQuote = 'LHR SFO 8 February 2027 06:00 – 14:25'
  const link = 'https://www.flytap.com/booking/draft'
  const proof = 'iVBORw0KGgo='
  const sessions = new Map<string, { turn: string; selected: boolean; interactive: boolean }>()
  let resumed = 0
  let created = 0
  let cursor = 0
  let staleFreshPage = false
  context.mock.method(globalThis, 'fetch', async (value: string, init: RequestInit) => {
    const url = new URL(value)
    const [, id, resource] = url.pathname.split('/').slice(3)
    if (init?.method === 'POST') {
      const input = JSON.parse(String(init.body))
      const turn = /Return turn ([\w-]+)/.exec(input.message ?? input.messages)?.[1]
      assert.ok(turn)
      if (resource === 'messages') {
        assert.equal(id, 'checkout-1')
        assert.match(input.message, /only travel insurance/)
        const previous = sessions.get(id)!
        sessions.set(id, { ...previous, turn, selected: input.message.includes('add only') })
        resumed++
        return Response.json({})
      }
      const session = `checkout-${++created}`
      const interactive = Boolean(input.idle_timeout_s)
      if (!interactive) assert.equal(input.overrides['agent.environments[kind=web].start_url'], link)
      sessions.set(session, { turn, selected: !interactive && staleFreshPage ? true : (sessions.get('checkout-1')?.selected ?? true), interactive })
      return Response.json({ id: session })
    }
    const session = sessions.get(id)!
    const totalQuote = `Total £${session.selected ? 330 : 310}`
    const lines = [{ id: 'fare', label: 'Flight fare', amountMinor: 31000, quote: 'Flight fare £310', editable: false },
      ...(session.selected ? [{ id: 'insurance', label: 'Travel insurance', amountMinor: 2000, quote: 'Travel insurance £20', editable: true }] : [])]
    if (resource === 'changes') return Response.json({
      status: session.interactive ? 'idle' : 'completed',
      first_index: cursor++,
      new_events: [{ type: 'AgentEvent', timestamp: '2026-11-28T13:17:00Z', data: {
        kind: 'observation_event',
        metadata: { url: link, text: [flightQuote, ...lines.map(({ quote }) => quote), totalQuote].join('\n') },
        image: { type: 'base64', source: proof, media_type: 'image/png' },
      }}],
    })
    return Response.json({ status: { status: 'idle' }, latest_answer: {
      turn: session.turn, outcome: 'summary', currency: 'GBP', flightQuote, totalQuote,
      totalMinor: session.selected ? 33000 : 31000, lines, link,
    } })
  })

  const signal = new AbortController().signal
  const prepared = await updateFlightCheckout(readCheckoutTicket(initial)!, undefined, signal)
  assert.ok('checkout' in prepared, JSON.stringify(prepared))
  assert.equal(prepared.checkout.link, link)
  assert.equal(prepared.checkout.evidence.insurance.imageUrl, `data:image/png;base64,${proof}`)
  const removed = await updateFlightCheckout(readCheckoutTicket(prepared.checkout.token)!, { id: 'insurance', selected: false }, signal)
  assert.ok('checkout' in removed, JSON.stringify(removed))
  assert.equal(removed.checkout.link, link)
  assert.deepEqual(removed.checkout.expenses.map(({ id }) => id), ['fare'])
  const repeated = await updateFlightCheckout(readCheckoutTicket(prepared.checkout.token)!, { id: 'insurance', selected: false }, signal)
  assert.match('error' in repeated ? repeated.error : '', /changed or expired/)
  const restored = await updateFlightCheckout(readCheckoutTicket(removed.checkout.token)!, { id: 'insurance', selected: true }, signal)
  assert.ok('checkout' in restored, JSON.stringify(restored))
  assert.equal(restored.checkout.link, link)
  assert.deepEqual(restored.checkout.expenses.map(({ id }) => id), ['fare', 'insurance'])
  staleFreshPage = true
  const changed = await updateFlightCheckout(readCheckoutTicket(restored.checkout.token)!, { id: 'insurance', selected: false }, signal)
  assert.ok('checkout' in changed, JSON.stringify(changed))
  assert.deepEqual(changed.checkout.expenses.map(({ id }) => id), ['fare'])
  assert.equal(changed.checkout.link, undefined)
  assert.equal(resumed, 3)
  assert.equal(created, 5)
})
