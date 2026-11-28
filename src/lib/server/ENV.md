# Server environment variables

| Name | Default and purpose |
| --- | --- |
| `HAI_API_KEY` | Enables the H browser for Google Flights and the checkout sandbox. |
| `HAI_API_BASE_URL` | Optional H API override. |
| `SANDBOX_URL` | Public HTTPS origin for the controlled cart. The app appends `/sandbox` when needed. Falls back to `https://$VERCEL_URL/sandbox`. |
| `SESSION_SIGNING_SECRET` | At least 32 characters. Required for the production checkout API. Development can use a generated per-process secret. |
| `DATABASE_URL` | Postgres connection for checkout sessions and sandbox carts. Run [schema.sql](schema.sql) before starting the server. Local development can keep state in memory. |
| `COGNEE_BASE_URL`, `COGNEE_API_KEY`, `COGNEE_DATASET` | Enable remote merchant hints for non-replay checkouts. Use a separate dataset per environment. |
| `COGNEE_TENANT_ID` | Optional `X-Tenant-Id` for Cognee. |
| `REPLAY_SCENARIO` | `match` by default. `mismatch` increases the post-change delivery to £13 in API replay. |
| `REPLAY_DELAY_MS` | Defaults to 1500 per replay step. |
| `RUN_DEADLINE_MS` | Defaults to 180000 for each checkout browser phase. |

Postgres-backed checkout sessions and carts can resume across worker restarts. The local replay and flight sample require neither Postgres nor Cognee.
