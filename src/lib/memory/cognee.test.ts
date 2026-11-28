import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCogneeMemory } from './cognee.ts'
import type { MerchantObservation } from './merchant-memory.ts'

const observation: MerchantObservation = {
  environment: 'preview',
  host: 'shop.example',
  flow: 'guest-checkout',
  locale: 'en-GB',
  label: 'Delivery protection',
  observedAt: '2026-11-20T10:00:00.000Z',
}

type Call = { url: string; init: RequestInit }

function setup(respond: (url: string) => Response | Promise<Response> = () => Response.json([])) {
  const calls: Call[] = []
  const fake = (async (url: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(url), init })
    return respond(String(url))
  }) as typeof fetch
  const memory = createCogneeMemory({
    baseUrl: 'https://tenant.example.test/',
    apiKey: 'test-key',
    dataset: 'merchants-test',
    fetch: fake,
  })
  return { memory, calls }
}

/** The exact text the adapter uploads for an observation. */
async function uploaded(o: MerchantObservation) {
  const { memory, calls } = setup()
  await memory.remember(o)
  return (calls[0].init.body as FormData).get('raw_data') as string
}

const chunks = (...texts: string[]) =>
  Response.json([{ dataset_id: null, dataset_name: 'merchants-test', search_result: texts.map((text) => ({ text })) }])

test('remember adds multipart text, then starts cognify in the background', async () => {
  const { memory, calls } = setup()
  await memory.remember(observation)

  assert.deepEqual(calls.map((c) => c.url), [
    'https://tenant.example.test/api/v1/add',
    'https://tenant.example.test/api/v1/cognify',
  ])
  for (const { init } of calls) {
    assert.equal(init.method, 'POST')
    assert.equal(new Headers(init.headers).get('x-api-key'), 'test-key')
    assert.equal(init.redirect, 'error')
    assert.ok(init.signal)
  }
  const form = calls[0].init.body as FormData
  assert.deepEqual([...form.keys()].sort(), ['datasetName', 'raw_data'])
  assert.equal(form.get('datasetName'), 'merchants-test')
  assert.equal(new Headers(calls[0].init.headers).get('content-type'), null)
  assert.equal(new Headers(calls[1].init.headers).get('content-type'), 'application/json')
  assert.deepEqual(JSON.parse(calls[1].init.body as string), { datasets: ['merchants-test'], runInBackground: true })
})

test('only MerchantObservation fields are sent', async () => {
  const text = await uploaded({ ...observation, email: 'a@b.test', cartTotal: 4200 } as MerchantObservation)
  assert.deepEqual(JSON.parse(text.slice(text.indexOf('{'))), observation)
})

test('remember rejects malformed observations without sending anything', async () => {
  const bad = [
    { ...observation, observedAt: 'yesterday' },
    { ...observation, observedAt: '2026-02-30T10:00:00.000Z' },
    { ...observation, label: '' },
    { ...observation, label: 'x'.repeat(81) },
    { ...observation, host: undefined },
  ]
  for (const o of bad) {
    const { memory, calls } = setup()
    await assert.rejects(memory.remember(o as MerchantObservation))
    assert.equal(calls.length, 0)
  }
})

test('remember skips a same-day repeat but retries after a failure', async () => {
  let fail = true
  const { memory, calls } = setup(() => new Response('{}', { status: fail ? 500 : 200 }))
  await assert.rejects(memory.remember(observation), /500/)
  assert.equal(calls.length, 1, 'cognify is not started when add fails')

  fail = false
  await memory.remember(observation)
  await memory.remember({ ...observation, observedAt: '2026-11-20T18:00:00.000Z' })
  assert.equal(calls.length, 3)

  await memory.remember({ ...observation, observedAt: '2026-11-21T10:00:00.000Z' })
  assert.equal(calls.length, 5)
})

test('remember rejects when cognify fails, without leaking the key', async () => {
  const { memory } = setup((url) => new Response('test-key', { status: url.endsWith('/cognify') ? 402 : 200 }))
  await assert.rejects(memory.remember(observation), (error: Error) => {
    assert.match(error.message, /402/)
    assert.doesNotMatch(error.message, /test-key/)
    return true
  })
})

test('recall searches chunks in the configured dataset', async () => {
  const { memory, calls } = setup()
  assert.deepEqual(await memory.recall('shop.example'), [])

  assert.equal(calls.length, 1, 'recall never triggers ingestion or graph processing')
  assert.equal(calls[0].url, 'https://tenant.example.test/api/v1/search')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(new Headers(calls[0].init.headers).get('x-api-key'), 'test-key')
  assert.ok(calls[0].init.signal)
  const body = JSON.parse(calls[0].init.body as string)
  assert.equal(body.searchType, 'CHUNKS')
  assert.deepEqual(body.datasets, ['merchants-test'])
  assert.match(body.query, /shop\.example/)
  assert.equal(body.topK, 50)
})

test('recall returns stored records for the requested host only', async () => {
  const mine = await uploaded(observation)
  const other = await uploaded({ ...observation, host: 'other.example' })
  const { memory } = setup(() => chunks(mine, other))
  assert.deepEqual(await memory.recall('shop.example'), [observation])
})

test('recall finds records in other response nestings and joined chunks', async () => {
  const a = await uploaded(observation)
  const second = { ...observation, label: 'Carbon offset' }
  const b = await uploaded(second)
  for (const payload of [[a, b], [{ text: `${a}\n${b}` }], [{ search_result: [[{ text: a }], b] }]]) {
    const { memory } = setup(() => Response.json(payload))
    assert.deepEqual(await memory.recall('shop.example'), [observation, second])
  }
})

test('recall keeps the latest record per day', async () => {
  const later = { ...observation, observedAt: '2026-11-20T18:00:00.000Z' }
  const texts = [await uploaded(later), await uploaded(observation)]
  const { memory } = setup(() => chunks(...texts))
  assert.deepEqual(await memory.recall('shop.example'), [later])
})

test('recall drops malformed or undated records and extra fields', async () => {
  const good = await uploaded(observation)
  const prefix = good.slice(0, good.indexOf('{'))
  const line = (value: unknown) => prefix + JSON.stringify(value)
  const undated = { ...observation, observedAt: undefined }
  const { memory } = setup(() =>
    chunks(
      'shop.example shows Delivery protection, seen 2026-11-20',
      JSON.stringify(observation),
      `${prefix}{"host":"shop.example"`,
      line(null),
      line([observation]),
      line(undated),
      line({ ...observation, observedAt: '2026-11-20' }),
      line({ ...observation, observedAt: '2026-13-01T00:00:00Z' }),
      line({ ...observation, label: 7 }),
      line({ ...observation, label: 'x'.repeat(81) }),
      line({ ...observation, locale: '' }),
      line({ ...observation, price: 1 }),
      good,
    ),
  )
  assert.deepEqual(await memory.recall('shop.example'), [observation])
})

test('recall resolves empty on any service failure', async () => {
  const failures: Array<() => Response | Promise<Response>> = [
    () => Response.json({ detail: 'Dataset(s) not found' }, { status: 404 }),
    () => Response.json({ detail: 'Recall prerequisites not met' }, { status: 422 }),
    () => new Response('not json'),
    () => Response.json(null),
    () => Promise.reject(new TypeError('fetch failed')),
  ]
  for (const respond of failures) {
    assert.deepEqual(await setup(respond).memory.recall('shop.example'), [])
  }
})

test('missing configuration is refused', () => {
  const config = { baseUrl: 'https://tenant.example.test', apiKey: 'k', dataset: 'd' }
  for (const key of ['baseUrl', 'apiKey', 'dataset'] as const) {
    assert.throws(() => createCogneeMemory({ ...config, [key]: '' }), new RegExp(key))
  }
})
