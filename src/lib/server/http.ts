// Framework-free request handlers: anonymous signed browser session, JSON, rate limit, typed errors.
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { HttpError, type SessionService } from './service.ts'

const COOKIE = 'hidn_session'
type Options = { service: SessionService; secret: string; secureCookies: boolean; createLimitPerMinute?: number }

export function createApi({ service, secret, secureCookies, createLimitPerMinute = 10 }: Options) {
  const sign = (id: string) => createHmac('sha256', secret).update(id).digest('base64url')
  const recent = new Map<string, number[]>()

  function ownerOf(request: Request): string | null {
    const value = request.headers.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))?.[1]
    const [id, signature] = value?.split('.') ?? []
    if (!id || !signature) return null
    const expected = Buffer.from(sign(id))
    const actual = Buffer.from(signature)
    return actual.length === expected.length && timingSafeEqual(actual, expected) ? id : null
  }

  function requireOwner(request: Request) {
    const owner = ownerOf(request)
    if (!owner) throw new HttpError(404, 'session_not_found', 'Session not found. Start a new checkout.')
    return owner
  }

  /** Per-instance limit keyed by client address as reported by the host's proxy. */
  function rateLimit(request: Request) {
    const key = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
    const cutoff = Date.now() - 60_000
    const hits = (recent.get(key) ?? []).filter((t) => t > cutoff)
    if (hits.length >= createLimitPerMinute) {
      throw new HttpError(429, 'rate_limited', 'Too many new checkouts. Wait a minute.', true)
    }
    recent.set(key, [...hits, Date.now()])
  }

  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } })

  async function handle(work: () => Promise<Response>) {
    if (secret.length < 32) {
      return json({ error: {
        code: 'checkout_unavailable',
        message: 'Checkout sessions are unavailable. Try the sample checkout.',
        retryable: false,
      } }, 503)
    }
    try {
      return await work()
    } catch (error) {
      if (error instanceof HttpError) {
        const demo = error.error.code === 'unsupported_checkout' ? { demo: { demo: 'replay' } } : {}
        return json({ error: error.error, ...demo }, error.status)
      }
      console.error('Unhandled API error', error instanceof Error ? error.name : 'unknown')
      return json({ error: { code: 'internal_error', message: 'Something went wrong.', retryable: true } }, 500)
    }
  }

  async function readJson(request: Request): Promise<unknown> {
    try {
      return await request.json()
    } catch {
      throw new HttpError(400, 'invalid_json', 'The request body must be JSON.')
    }
  }

  const cursor = (request: Request) => {
    const after = Number(new URL(request.url).searchParams.get('after') ?? 0)
    return Number.isSafeInteger(after) && after >= 0 ? after : 0
  }

  return {
    create: (request: Request) => handle(async () => {
      const body = await readJson(request)
      rateLimit(request)
      const owner = ownerOf(request) ?? randomUUID()
      const attributes = `Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secureCookies ? '; Secure' : ''}`
      return json(await service.create(owner, body), 202, {
        'set-cookie': `${COOKIE}=${owner}.${sign(owner)}; ${attributes}`,
      })
    }),
    get: (request: Request, id: string) =>
      handle(async () => json(await service.get(requireOwner(request), id, cursor(request)))),
    apply: (request: Request, id: string) =>
      handle(async () => {
        const owner = requireOwner(request)
        return json(await service.apply(owner, id, await readJson(request)), 202)
      }),
    sync: (request: Request, id: string) =>
      handle(async () => json(await service.sync(requireOwner(request), id, cursor(request)))),
    evidence: (request: Request, id: string, evidenceId: string) =>
      handle(async () => {
        const { session } = await service.get(requireOwner(request), id)
        if (!session.evidence.some((e) => e.id === evidenceId)) {
          throw new HttpError(404, 'evidence_not_found', 'Evidence not found.')
        }
        // Image serving needs the H adapter's redacted captures; the text excerpt stays usable.
        throw new HttpError(404, 'evidence_image_unavailable', 'No image is available for this evidence.')
      }),
  }
}
