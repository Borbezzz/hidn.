// Process-wide wiring from environment variables. Server only.
import { randomBytes } from 'node:crypto'
import { createCogneeMemory } from '../memory/cognee.ts'
import { createLocalMemory, createMerchantHints, type MerchantMemory } from '../memory/merchant-memory.ts'
import { positiveNumber } from './config.ts'
import { createApi } from './http.ts'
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
  const pick = (host: string) => (host.startsWith('replay:') ? local : remote)
  return {
    recall: (host) => pick(host).recall(host),
    remember: (observation) => pick(observation.host).remember(observation),
  }
}

function build() {
  const production = process.env.NODE_ENV === 'production'
  const secret = process.env.SESSION_SIGNING_SECRET || (production ? '' : randomBytes(32).toString('hex'))
  if (secret.length < 32) throw new Error('SESSION_SIGNING_SECRET must be set to at least 32 characters.')
  const replay = createReplayAgent({
    scenario: process.env.REPLAY_SCENARIO === 'mismatch' ? 'mismatch' : 'match',
    delayMs: positiveNumber(process.env.REPLAY_DELAY_MS, 1500),
  })
  const service = createSessionService({
    store: createMemoryStore(),
    // The H adapter (src/lib/agent) plugs in here for 'sandbox' and 'live'.
    agentFor: (source) => (source === 'replay' ? replay : null),
    supportedUrl: () => false,
    hints: createMerchantHints({
      memory: merchantMemory(),
      environment: process.env.VERCEL_ENV ?? 'development',
      locale: 'en-GB',
    }),
    deadlineMs: positiveNumber(process.env.RUN_DEADLINE_MS, 180_000),
  })
  return createApi({ service, secret, secureCookies: production })
}

// Survives Next.js dev reloads, so sessions are not lost on every edit.
const globals = globalThis as typeof globalThis & { hidnApi?: ReturnType<typeof createApi> }
export const api = () => (globals.hidnApi ??= build())
