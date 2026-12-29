import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApi } from './http.ts'
import { createReplayAgent } from './replay-agent.ts'
import { createSessionService } from './service.ts'
import { createMemoryStore } from './store.ts'

const checkout = JSON.stringify({ checkoutUrl: 'https://shop.test/checkout' })

function setup(limit = 10, secret = 'test-only-secret-long-enough-for-tests') {
  const service = createSessionService({
    store: createMemoryStore(),
    agentFor: () => createReplayAgent({}),
    supportedUrl: (url) => url === 'https://shop.test/checkout',
  })
  return createApi({ service, secret, secureCookies: true, createLimitPerMinute: limit })
}

const post = (body: string, cookie = '') =>
  new Request('https://hidn.test/api/sessions', { method: 'POST', body, headers: { cookie } })
const get = (cookie: string) => new Request('https://hidn.test/api/sessions/x?after=0', { headers: { cookie } })
const cookieOf = (r: Response) => r.headers.get('set-cookie')!.split(';')[0]!

test('creating a session returns 202 and a protected cookie', async () => {
  const response = await setup().create(post(checkout))
  assert.equal(response.status, 202)
  assert.match(response.headers.get('set-cookie')!, /HttpOnly; SameSite=Lax; Max-Age=86400; Secure/)
  assert.equal((await response.json()).session.stage, 'observing')
})

test('an unconfigured signing secret returns 503 without minting a cookie', async () => {
  const response = await setup(10, '').create(post(checkout))
  assert.equal(response.status, 503)
  assert.equal(response.headers.get('set-cookie'), null)
  assert.equal((await response.json()).error.code, 'checkout_unavailable')
})

test('the owner can read the session; a forged cookie cannot', async () => {
  const api = setup()
  const created = await api.create(post(checkout))
  const { session } = await created.json()
  const cookie = cookieOf(created)
  assert.equal((await api.get(get(cookie), session.id)).status, 200)
  assert.equal((await api.get(get(`${cookie}x`), session.id)).status, 404)
  assert.equal((await api.get(get(''), session.id)).status, 404)
})

test('the signed checkout session completes the replay through the HTTP handlers', async () => {
  const api = setup()
  const created = await api.create(post(checkout))
  assert.equal(created.status, 202)
  const { session: { id } } = await created.json()
  const cookie = cookieOf(created)
  const syncRequest = new Request(`https://hidn.test/api/sessions/${id}/sync`, { method: 'POST', headers: { cookie } })
  const readyResponse = await api.sync(syncRequest, id)
  assert.equal(readyResponse.status, 200)
  const { session: ready } = await readyResponse.json()
  assert.equal(ready.stage, 'ready')

  const applyRequest = new Request(`https://hidn.test/api/sessions/${id}/apply`, {
    method: 'POST',
    headers: { cookie },
    body: JSON.stringify({ revision: ready.revision, removeIds: ['cover'], operationId: 'http-replay-approval' }),
  })
  const applying = await api.apply(applyRequest, id)
  assert.equal(applying.status, 202)
  assert.equal((await applying.json()).session.stage, 'applying')
  assert.equal((await (await api.sync(syncRequest, id)).json()).session.stage, 'verifying')
  assert.equal((await (await api.sync(syncRequest, id)).json()).session.stage, 'verified')

  const result = await api.get(get(cookie), id)
  assert.equal(result.status, 200)
  assert.equal((await result.json()).session.result.verifiedSavingsMinor, 1200)
})

test('invalid JSON returns a typed 400', async () => {
  const response = await setup().create(post('{'))
  assert.equal(response.status, 400)
  assert.equal((await response.json()).error.code, 'invalid_json')
})

test('an unsupported link returns 422 without a replay fallback', async () => {
  const response = await setup().create(post('{"checkoutUrl":"https://example.com"}'))
  assert.equal(response.status, 422)
  const body = await response.json()
  assert.equal(body.error.code, 'unsupported_checkout')
  assert.equal(body.demo, undefined)
})

test('a caller cannot switch sessions to a replay cart', async () => {
  const response = await setup().create(post('{"demo":"replay"}'))
  assert.equal(response.status, 422)
  assert.equal(response.headers.get('set-cookie'), null)
})

test('session creation is rate limited', async () => {
  const api = setup(1)
  await api.create(post(checkout))
  assert.equal((await api.create(post(checkout))).status, 429)
})
