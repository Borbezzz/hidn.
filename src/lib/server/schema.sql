-- Used by postgres-store.ts. Safe to run repeatedly.
-- Use a separate database (or schema) for preview and production.
create table if not exists checkout_sessions (
  id text primary key,
  version integer not null,
  created_at timestamptz not null,
  record jsonb not null
);

create index if not exists checkout_sessions_created_at on checkout_sessions (created_at);

create table if not exists sandbox_carts (
  cart_ref text primary key,
  revision integer not null,
  created_at timestamptz not null,
  cart jsonb not null
);

create index if not exists sandbox_carts_created_at on sandbox_carts (created_at);
