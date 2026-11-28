import { Pool } from 'pg'

const globals = globalThis as typeof globalThis & { hidnDatabase?: Pool }

export function database() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) return null
  return (globals.hidnDatabase ??= new Pool({ connectionString, max: 4 }))
}
