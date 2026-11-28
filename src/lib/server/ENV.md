# Server environment variables (orchestration)

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `SESSION_SIGNING_SECRET` | In production | Random per process in development | Signs the anonymous session cookie. 32+ characters. |
| `COGNEE_BASE_URL`, `COGNEE_API_KEY`, `COGNEE_DATASET` | No | Local memory | All three enable Cognee for non-replay checkouts. Separate dataset per environment. |
| `COGNEE_TENANT_ID` | No | Not sent | Sent as `X-Tenant-Id`. |
| `REPLAY_SCENARIO` | No | `match` | `mismatch` makes the replay delivery charge rise to £13. |
| `REPLAY_DELAY_MS` | No | `1500` | How long each replay step stays pending. |
| `RUN_DEADLINE_MS` | No | `180000` | When an unfinished browser task is closed. |

`CHECKOUT_MODE` and `DATABASE_URL` from `.env.example` are not read yet.

## Not yet connected

- **Storage** is in memory (`store.ts`) and needs a single long-running instance. `postgres-store.ts`
  and `schema.sql` are ready but need the `pg` dependency, then wiring in `runtime.ts`.
- **H agent** plugs into `agentFor` in `runtime.ts`.
- **Cognee** has not been tried against a live account.

## Tests

    npm test
