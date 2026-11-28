import { z } from 'zod'
import { readCheckoutTicket, updateFlightCheckout } from '../../../../lib/server/flight-checkout'

export const runtime = 'nodejs'
export const maxDuration = 160

const body = z.strictObject({
  token: z.string().max(4500),
  change: z.strictObject({
    id: z.enum(['bag', 'checked-bags', 'seat', 'bike', 'insurance']),
    selected: z.boolean(),
  }).optional(),
})

const active = new Set<string>()
const json = (value: object, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: Request) {
  const raw = await request.text()
  if (raw.length > 5000) return json({ error: 'The checkout request is too large.' }, 413)
  let value: unknown
  try { value = JSON.parse(raw) } catch { return json({ error: 'Invalid checkout request.' }, 400) }
  const parsed = body.safeParse(value)
  if (!parsed.success) return json({ error: 'Invalid checkout request.' }, 422)
  const { token, change } = parsed.data
  const ticket = readCheckoutTicket(token)
  if (!ticket) return json({ error: 'The checkout offer expired. Search again for a current fare.' }, 422)

  const runId = ticket.session?.id ?? token
  // shortcut: This protects a single instance. H also rejects changes to expired or already updated sessions.
  if (active.size >= 2 || active.has(runId)) return json({ error: 'Checkout is busy. Try again in a moment.' }, 429)
  active.add(runId)
  try {
    const result = await updateFlightCheckout(ticket, change, request.signal)
    return 'error' in result ? json(result, 409) : json(result)
  } catch {
    return json({ error: 'The merchant checkout could not be confirmed. Try preparing it again.' }, 502)
  } finally {
    active.delete(runId)
  }
}
