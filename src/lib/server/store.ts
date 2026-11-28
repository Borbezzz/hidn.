// Session persistence behind a compare-and-swap interface, so a Postgres store can replace the map.
import type { CartRead, CheckoutSession, ProgressEvent, RunHandle } from '../contracts.ts'

export type SessionRecord = {
  version: number
  ownerId: string
  createdAt: string
  session: CheckoutSession
  events: ProgressEvent[]
  seenProgress: string[]
  run: RunHandle | null
  runStartedAt: string
  cart: CartRead | null
  cartRef: string | null
  baselineRef: string | null
  appliedAt: string | null
  operation: { id: string; fingerprint: string } | null
}

export type SessionStore = {
  insert: (record: SessionRecord) => Promise<void>
  get: (id: string) => Promise<SessionRecord | null>
  /** Saves only if nobody else saved since `record.version` was read. */
  save: (record: SessionRecord) => Promise<boolean>
}

const TTL_MS = 24 * 60 * 60 * 1000

/** Single-process only: state is lost on restart and not shared between serverless instances. */
export function createMemoryStore(now: () => number = Date.now): SessionStore {
  const records = new Map<string, SessionRecord>()
  const expired = (r: SessionRecord) => now() - Date.parse(r.createdAt) > TTL_MS
  return {
    async insert(record) {
      for (const [id, existing] of records) if (expired(existing)) records.delete(id)
      records.set(record.session.id, structuredClone(record))
    },
    async get(id) {
      const record = records.get(id)
      return record && !expired(record) ? structuredClone(record) : null
    },
    async save(record) {
      const id = record.session.id
      if (records.get(id)?.version !== record.version) return false
      records.set(id, structuredClone({ ...record, version: record.version + 1 }))
      return true
    },
  }
}
