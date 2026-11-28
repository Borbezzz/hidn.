// Thin server-only client for the H Company Agents API.
// Docs: https://hub.hcompany.ai/agents-api/quickstart
export const DEFAULT_H_BASE_URL = 'https://agp.eu.hcompany.ai/api/v2'

export class HClientError extends Error {
  status: number
  code: string
  retryable: boolean

  constructor(status: number, code: string, message: string, retryable: boolean) {
    super(message)
    this.name = 'HClientError'
    this.status = status
    this.code = code
    this.retryable = retryable
  }
}

export type HSessionState =
  | 'queued'
  | 'pending'
  | 'running'
  | 'paused'
  | 'idle'
  | 'awaiting_tool_results'
  | 'completed'
  | 'failed'
  | 'timed_out'
  | 'interrupted'
  | (string & {})

export type HSession = {
  id: string
  status: {
    status: HSessionState
    error?: string | null
    error_code?: string | null
    outcome?: string | null
    steps?: number
  }
  latest_answer?: unknown
  finished_at?: string | null
  started_at?: string | null
  agent_view_url?: string | null
}

export type CreateHSessionInput = {
  agent: string
  messages: string | object | object[]
  idle_timeout_s?: number
  max_time_s?: number
  max_steps?: number
  timezone?: string
  overrides?: Record<string, unknown>
}

type Fetch = typeof fetch

type Options = {
  apiKey: string
  baseUrl?: string
  fetch?: Fetch
  timeoutMs?: number
}

function errorMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== 'object') return fallback
  const record = body as Record<string, unknown>
  if (typeof record.error === 'string') return record.error
  if (typeof record.message === 'string') return record.message
  if (record.error && typeof record.error === 'object') {
    const nested = record.error as Record<string, unknown>
    if (typeof nested.message === 'string') return nested.message
  }
  if (Array.isArray(record.detail)) {
    const first = record.detail[0]
    if (first && typeof first === 'object') {
      const message = (first as Record<string, unknown>).message
      if (typeof message === 'string') return message
    }
  }
  return fallback
}

export function createHClient({ apiKey, baseUrl = DEFAULT_H_BASE_URL, fetch: fetchImpl = fetch, timeoutMs = 20_000 }: Options) {
  if (!apiKey) throw new HClientError(0, 'missing_api_key', 'HAI_API_KEY is not configured.', false)
  const base = baseUrl.replace(/\/+$/, '')

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetchImpl(`${base}${path}`, {
        ...init,
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
          ...init.headers,
        },
        signal: controller.signal,
      })
      if (response.status === 204) return undefined as T
      const text = await response.text()
      let body: unknown = null
      if (text) {
        try {
          body = JSON.parse(text)
        } catch {
          body = text
        }
      }
      if (!response.ok) {
        const retryable = response.status === 408 || response.status === 429 || response.status >= 500
        throw new HClientError(
          response.status,
          `http_${response.status}`,
          errorMessage(body, `The H API returned HTTP ${response.status}.`),
          retryable,
        )
      }
      return body as T
    } catch (cause) {
      if (cause instanceof HClientError) throw cause
      if (cause instanceof Error && cause.name === 'AbortError') {
        throw new HClientError(0, 'provider_timeout', 'The H API did not answer in time.', true)
      }
      throw new HClientError(0, 'provider_unreachable', 'The H API could not be reached.', true)
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    async createSession(input: CreateHSessionInput, idempotencyKey?: string): Promise<HSession> {
      const headers: Record<string, string> = {}
      if (idempotencyKey) headers['idempotency-key'] = idempotencyKey.slice(0, 255)
      return request<HSession>('/sessions', {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
      })
    },

    async getSession(id: string): Promise<HSession> {
      return request<HSession>(`/sessions/${encodeURIComponent(id)}`)
    },

    async sendMessage(id: string, message: string): Promise<unknown> {
      return request(`/sessions/${encodeURIComponent(id)}/messages`, {
        method: 'POST',
        body: JSON.stringify({ type: 'user_message', message }),
      })
    },

    async cancelSession(id: string): Promise<void> {
      await request(`/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' })
    },
  }
}

export type HClient = ReturnType<typeof createHClient>
