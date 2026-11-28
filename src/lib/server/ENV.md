# Server environment variables

| Name | Default and purpose |
| --- | --- |
| `HAI_API_KEY` | Enables browser-based flight sources and the external checkout adapter. |
| `HAI_API_BASE_URL` | Optional H API override. |
| `SANDBOX_URL` | Optional external HTTPS sandbox for checkout adapter tests. A bare origin gets `/sandbox` appended. |
| `SESSION_SIGNING_SECRET` | At least 32 characters. Required for the production checkout API. Development can use a generated per-process secret. |
| `DATABASE_URL` | Postgres connection for checkout sessions. Run [schema.sql](schema.sql) before starting the server. Local development can keep state in memory. |
| `COGNEE_BASE_URL`, `COGNEE_API_KEY`, `COGNEE_DATASET` | Enable remote merchant hints for non-replay checkouts. Use a separate dataset per environment. |
| `COGNEE_TENANT_ID` | Optional `X-Tenant-Id` for Cognee. |
| `REPLAY_SCENARIO` | `match` by default. `mismatch` increases the post-change delivery to £13 in API replay. |
| `REPLAY_DELAY_MS` | Defaults to 1500 per replay step. |
| `RUN_DEADLINE_MS` | Defaults to 180000 for each checkout browser phase. |

Postgres-backed checkout sessions can resume across worker restarts. The flight sample requires neither Postgres nor Cognee.
