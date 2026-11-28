-- Used by postgres-store.ts. Safe to run repeatedly.
-- Use a separate database (or schema) for preview and production.
create table if not exists checkout_sessions (
  id text primary key,
  version integer not null,
  created_at timestamptz not null,
  record jsonb not null
);

create index if not exists checkout_sessions_created_at on checkout_sessions (created_at);
