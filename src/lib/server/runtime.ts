// Process-wide wiring from environment variables. Server only.
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { createHCheckoutAgent, HClientError, isHConfigured } from '../agent/index.ts'
import { baselineRefFor } from '../agent/parse.ts'
import { createCogneeMemory } from '../memory/cognee.ts'
import { createLocalMemory, createMerchantHints, type MerchantMemory } from '../memory/merchant-memory.ts'
import { positiveNumber } from './config.ts'
import { database } from './database.ts'
import { createApi } from './http.ts'
import { createPostgresStore } from './postgres-store.ts'
import { createReplayAgent } from './replay-agent.ts'
import { createSessionService } from './service.ts'
import { createMemoryStore } from './store.ts'

/** Replay observations stay local (PRD); everything else uses Cognee when it is configured. */
function merchantMemory(): MerchantMemory {
  const local = createLocalMemory()
  const { COGNEE_BASE_URL: baseUrl, COGNEE_API_KEY: apiKey, COGNEE_DATASET: dataset, COGNEE_TENANT_ID: tenant } =
    process.env
  if (!baseUrl || !apiKey || !dataset) return local
  const remote = createCogneeMemory({
    baseUrl, apiKey, dataset,
    fetch: (input, init) => {
      const headers = new Headers(init?.headers)
      if (tenant) headers.set('X-Tenant-Id', tenant)
      return fetch(input, { ...init, headers })
    },
  })
  return {
    async recall(host) {
      const remembered = await local.recall(host)
      return remembered.length || host.startsWith('replay:') ? remembered : remote.recall(host)
    },
    async remember(observation) {
      await local.remember(observation)
      if (!observation.host.startsWith('replay:')) await remote.remember(observation)
    },
  }
}

function sandboxUrl() {
  const configured = process.env.SANDBOX_URL || (process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`)
  if (!configured) return null
  const url = new URL(configured)
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('SANDBOX_URL must be the HTTPS sandbox URL.')
  }
  url.pathname = `${url.pathname.replace(/\/+$/, '').replace(/\/sandbox$/, '')}/sandbox`
  return url
}

const sandboxSummary = z.object({
  cart: z.object({
    cartRef: z.string(),
    currency: z.literal('GBP'),
    lines: z.array(z.object({
      id: z.string(),
      label: z.string(),
      kind: z.enum(['item', 'tax', 'delivery', 'add_on']),
      amountMinor: z.int(),
      removable: z.boolean(),
    })),
  }),
})

async function checkSandboxBaseline(sandbox: URL, cartKey: string, baselineRef: string, removeIds: string[]) {
  if (!/^cart_[\w-]+$/.test(cartKey)) return false
  const url = new URL(`${sandbox.pathname}/api/cart/${cartKey}`, sandbox)
  const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(4500) })
  if (!response.ok) return false
  const parsed = sandboxSummary.safeParse(await response.json())
  if (!parsed.success) return false
  const { cart } = parsed.data
  const totalMinor = cart.lines.reduce((total, line) => total + line.amountMinor, 0)
  const currentRef = baselineRefFor({ cartKey: cart.cartRef, snapshot: { ...cart, totalMinor } })
  return baselineRef === currentRef && removeIds.every((id) => cart.lines.some((line) => line.id === id && line.removable))
}

function build() {
  const production = process.env.NODE_ENV === 'production'
  const secret = process.env.SESSION_SIGNING_SECRET || (production ? '' : randomBytes(32).toString('hex'))
  if (secret.length < 32) throw new Error('SESSION_SIGNING_SECRET must be set to at least 32 characters.')
  const replay = createReplayAgent({
    scenario: process.env.REPLAY_SCENARIO === 'mismatch' ? 'mismatch' : 'match',
    delayMs: positiveNumber(process.env.REPLAY_DELAY_MS, 1500),
  })
  const sandbox = sandboxUrl()
  const browser = sandbox && isHConfigured() ? createHCheckoutAgent({
    sandboxUrl: sandbox.href,
    timeoutMs: 10000,
    checkBaseline: ({ cartKey, baselineRef, removeIds }) => checkSandboxBaseline(sandbox, cartKey, baselineRef, removeIds),
  }) : null
  const agent = browser && sandbox ? {
    ...browser,
    async startObserve(input: Parameters<typeof browser.startObserve>[0]) {
      const probe = new URL(sandbox)
      probe.searchParams.set('cart', 'health-check')
      const response = await fetch(probe, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(4000) })
        .catch(() => null)
      const page = response?.ok ? await response.text().catch(() => '') : ''
      if (!page.includes('This sandbox cart has expired')) {
        throw new HClientError(0, 'sandbox_unreachable', 'The browser sandbox could not be reached.', true)
      }
      return browser.startObserve(input)
    },
  } : null
  const db = database()
  const service = createSessionService({
    // shortcut: local sessions live in one process until DATABASE_URL is configured.
    store: db ? createPostgresStore((query, params) => db.query(query, params)) : createMemoryStore(),
    agentFor: (source) => source === 'replay' ? replay : agent,
    supportedUrl: (url) => sandbox && new URL(url).href === sandbox.href ? 'sandbox' : false,
    hints: createMerchantHints({
      memory: merchantMemory(),
      environment: process.env.VERCEL_ENV ?? 'development',
      locale: 'en-GB',
    }),
    deadlineMs: positiveNumber(process.env.RUN_DEADLINE_MS, 180_000),
    providerTimeoutMs: 15000,
  })
  return createApi({ service, secret, secureCookies: production })
}

// Survives Next.js dev reloads, so sessions are not lost on every edit.
const globals = globalThis as typeof globalThis & { hidnApi?: ReturnType<typeof createApi> }
export const api = () => (globals.hidnApi ??= build())
