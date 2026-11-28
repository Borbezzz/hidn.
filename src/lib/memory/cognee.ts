// MerchantMemory over Cognee's HTTP API. Server only: it holds the API key.
//   https://docs.cognee.ai/cognee-cloud/http-api
//   https://docs.cognee.ai/api-reference/introduction
import { createHash } from 'node:crypto'
import type { MerchantMemory, MerchantObservation } from './merchant-memory.ts'

/** Starts the single line of text stored per observation, so recall can parse chunks back exactly. */
const MARKER = 'hidn-merchant-observation:v1 '
const FIELDS = ['environment', 'host', 'flow', 'locale', 'label', 'observedAt'] as const
const MAX_LABEL = 80
const TOP_K = 50
const RECALL_TIMEOUT_MS = 10_000
const WRITE_TIMEOUT_MS = 30_000

type Options = {
  baseUrl: string
  apiKey: string
  dataset: string
  fetch?: typeof fetch
}

/** Returns a clean copy holding only the observation fields, or null if any is missing or malformed. */
function toObservation(value: unknown): MerchantObservation | null {
  if (typeof value !== 'object' || value === null) return null
  const source = value as Record<string, unknown>
  const o = {} as MerchantObservation
  for (const field of FIELDS) {
    const text = source[field]
    if (typeof text !== 'string' || !text) return null
    o[field] = text
  }
  if (o.label.length > MAX_LABEL) return null
  // ISO 8601 UTC on a real calendar day (Date would roll 30 February over into March).
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(o.observedAt)) return null
  const time = Date.parse(o.observedAt)
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== o.observedAt.slice(0, 10)) return null
  return o
}

function parseLine(line: string): MerchantObservation | null {
  const start = line.indexOf(MARKER)
  if (start < 0) return null
  try {
    const value: unknown = JSON.parse(line.slice(start + MARKER.length))
    const o = toObservation(value)
    // Anything beyond our own fields means the line is not one we wrote.
    return o && Object.keys(value as object).length === FIELDS.length ? o : null
  } catch {
    return null
  }
}

/** The docs leave the shape of a chunk result open, so every string in the response is inspected. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (typeof value !== 'object' || value === null) return []
  return Object.values(value).flatMap(strings)
}

const dayKey = (o: MerchantObservation) =>
  JSON.stringify([o.environment, o.host, o.flow, o.locale, o.label, o.observedAt.slice(0, 10)])

export function createCogneeMemory({ baseUrl, apiKey, dataset, fetch: request = fetch }: Options): MerchantMemory {
  for (const [name, value] of Object.entries({ baseUrl, apiKey, dataset })) {
    if (!value) throw new Error(`Cognee ${name} is required.`)
  }
  const root = baseUrl.replace(/\/+$/, '')
  // Saves repeat uploads within this process; recall also deduplicates.
  const stored = new Set<string>()

  async function post(path: string, body: FormData | object, timeoutMs: number): Promise<Response> {
    const form = body instanceof FormData
    const response = await request(`${root}/api/v1/${path}`, {
      method: 'POST',
      // fetch sets the multipart content type and boundary itself.
      headers: { 'X-Api-Key': apiKey, ...(form ? {} : { 'Content-Type': 'application/json' }) },
      body: form ? body : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) throw new Error(`Cognee ${path} failed with status ${response.status}.`)
    return response
  }

  return {
    /** Never rejects: a missing dataset, an unbuilt graph or an outage all mean no hints. */
    async recall(host) {
      try {
        const response = await post(
          'search',
          { searchType: 'CHUNKS', datasets: [dataset], query: `${MARKER}${host}`, topK: TOP_K },
          RECALL_TIMEOUT_MS,
        )
        const latest = new Map<string, MerchantObservation>()
        for (const line of strings(await response.json()).flatMap((text) => text.split('\n'))) {
          const o = parseLine(line)
          if (!o || o.host !== host) continue
          const previous = latest.get(dayKey(o))
          if (!previous || Date.parse(o.observedAt) > Date.parse(previous.observedAt)) latest.set(dayKey(o), o)
        }
        return [...latest.values()]
      } catch {
        return []
      }
    },

    /** Rejects on failure. Call it outside the checkout's critical path. */
    async remember(observation) {
      const o = toObservation(observation)
      if (!o) throw new Error('Malformed merchant observation.')
      const key = dayKey(o)
      if (stored.has(key)) return

      const form = new FormData()
      form.set('datasetName', dataset)
      // Must be a file: Cognee Cloud accepts a plain text field but stores nothing from it.
      // The name follows the content: reusing a name for different content is refused (409).
      const line = MARKER + JSON.stringify(o)
      const name = `observation-${createHash('sha256').update(line).digest('hex').slice(0, 32)}.txt`
      form.set('data', new Blob([line], { type: 'text/plain' }), name)
      await post('add', form, WRITE_TIMEOUT_MS)
      // Added data is searchable only once processed; don't wait for the graph to build.
      await post('cognify', { datasets: [dataset], runInBackground: true }, WRITE_TIMEOUT_MS)
      stored.add(key)
    },
  }
}
