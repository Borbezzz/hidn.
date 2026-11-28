import type { ApplyRequest, CreateSessionRequest, SessionEnvelope } from './contracts'

export async function checkoutApi(
  path: string, signal: AbortSignal, body?: CreateSessionRequest | ApplyRequest, method = 'POST',
): Promise<SessionEnvelope> {
  const response = await fetch(path, {
    method,
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(() => {
    signal.throwIfAborted()
    throw new CheckoutApiError('Couldn’t reach the checkout service.', true)
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const message = payload?.error?.message ?? 'Couldn’t reach the checkout service. Try the sample checkout.'
    throw new CheckoutApiError(message, Boolean(payload?.error?.retryable))
  }
  const { sessionEnvelopeSchema } = await import('./contracts')
  const parsed = sessionEnvelopeSchema.safeParse(payload)
  if (!parsed.success) throw new Error('The checkout service returned an incomplete session.')
  return parsed.data
}

class CheckoutApiError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message)
  }
}

export async function finishCheckout(
  envelope: SessionEnvelope, signal: AbortSignal, update: (envelope: SessionEnvelope) => void,
) {
  for (let poll = 0; poll < 120; poll++) {
    signal.throwIfAborted()
    update(envelope)
    if (!['observing', 'applying', 'verifying'].includes(envelope.session.stage)) return
    await new Promise((resolve) => setTimeout(resolve, 2000))
    signal.throwIfAborted()
    const path = '/api/sessions/' + encodeURIComponent(envelope.session.id) + '/sync?after=' + envelope.cursor
    try {
      const next = await checkoutApi(path, signal)
      envelope = { ...next, events: [...envelope.events, ...next.events] }
    } catch (error) {
      if (!(error instanceof CheckoutApiError) || !error.retryable) throw error
      await new Promise((resolve) => setTimeout(resolve, 3000))
    }
  }
  throw new Error('The checkout is taking longer than expected. Open the review to check again.')
}
