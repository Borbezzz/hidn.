// SessionStore on Postgres. Table definition is in schema.sql. No driver import: the caller injects `query`.
import type { SessionRecord, SessionStore } from './store.ts'

/** Compatible with node-postgres `pool.query`. */
export type Query = (text: string, params: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>

const TTL_MS = 24 * 60 * 60 * 1000

// The cleanup skips $1 because one statement must not both delete and upsert the same row.
const INSERT = `with cleanup as (
  delete from checkout_sessions where created_at < $4 and id <> $1
)
insert into checkout_sessions (id, version, created_at, record)
values ($1, ($3::jsonb ->> 'version')::integer, $2, $3::jsonb)
on conflict (id) do update
set version = excluded.version, created_at = excluded.created_at, record = excluded.record`

const GET = 'select record from checkout_sessions where id = $1 and created_at >= $2'

const SAVE = `update checkout_sessions
set version = $3, created_at = $4, record = $5::jsonb
where id = $1 and version = $2
returning id`

export function createPostgresStore(query: Query, now: () => number = Date.now): SessionStore {
  const cutoff = () => new Date(now() - TTL_MS).toISOString()
  return {
    async insert(record) {
      await query(INSERT, [record.session.id, record.createdAt, JSON.stringify(record), cutoff()])
    },
    async get(id) {
      const { rows } = await query(GET, [id, cutoff()])
      return rows[0] ? (rows[0].record as SessionRecord) : null
    },
    async save(record) {
      const next = record.version + 1
      const { rows } = await query(SAVE, [
        record.session.id, record.version, next, record.createdAt,
        JSON.stringify({ ...record, version: next }),
      ])
      return rows.length === 1
    },
  }
}
