# H Company checkout adapter

`src/lib/agent/index.ts` exports the server-only `createHCheckoutAgent(): CheckoutAgent`
adapter. It implements the shared `observe → apply → verify` contract in
`src/lib/contracts.ts`.

## What it does

| Phase | Browser work | Result |
| --- | --- | --- |
| `observe` | Opens the checkout in `h/web-surfer-flash`, dismisses consent prompts, reads the order summary, and finds visible removable controls. | `CartRead` with itemized lines, evidence excerpts, a stable cart key, and a baseline reference. |
| `apply` | Sends one follow-up message to the same interactive browser session. The prompt names only the approved expense IDs and forbids other edits. | `appliedAt`; fails if an approved line is still present. |
| `verify` | Starts a fresh, text-mode session against a read-only URL for the same cart. The prompt never receives the projected price. | A fresh `CartRead`; the server decides `verified` or `unverified`. |

The adapter never enters payment data, creates an account, accepts an extra, or clicks a
purchase control. The sandbox has no payment step.

## Environment

| Name | Required | Purpose |
| --- | --- | --- |
| `HAI_API_KEY` | Yes | H Company API key. Keep it server-side. |
| `HAI_API_BASE_URL` | No | Defaults to `https://agp.eu.hcompany.ai/api/v2`. |
| `SANDBOX_URL` | For the sandbox demo | Public URL of the sandbox. A bare origin gets `/sandbox` appended. H's cloud browser cannot reach `localhost`. |
| `VERCEL_URL` | No | Used as `https://$VERCEL_URL/sandbox` when `SANDBOX_URL` is unset. |

`isHConfigured()` reports whether `HAI_API_KEY` is present.

## Wiring into the session service

The orchestration branch owns `src/lib/server/runtime.ts`. Replace the null fallback for
non-replay sources with the adapter:

```ts
import { createHCheckoutAgent, isHConfigured } from '../agent/index.ts'

const h = isHConfigured() ? createHCheckoutAgent() : null
// ...
agentFor: (source) => (source === 'replay' ? replay : h),
```

Keep `supportedUrl` limited to the origins the browser boundary allows. The sandbox demo
creates its own cart and does not need a live merchant URL.

## Try it directly

1. Start the app: `npm run dev`.
2. Expose the sandbox publicly, for example with a tunnel, and set `SANDBOX_URL`.
3. Run:

```bash
HAI_API_KEY=... SANDBOX_URL=https://your-tunnel.example node src/lib/agent/exercise-sandbox.ts
```

The script prints the observed total, the applied change, and the fresh verified total.
It expects the sandbox fixture to start at £140.00 and read £128.00 after the £12.00
protection cover is removed. It also prints the redacted evidence excerpts.

The sandbox remove and restore controls are native HTML form posts. They work without
client JavaScript, so the H browser can change the cart even when hydration is blocked
by a tunnel or a dev-server origin rule.

A live run against the sandbox on 2026-11-28 read £140.00, removed only the
`cover` line, and returned a fresh £128.00 read with `Protection cover` absent.

## Tests

`npm test` runs the adapter tests with a fake H API. They cover displayed-amount parsing,
evidence redaction, stale answers, unreadable summaries, exact removal, and the fresh read.

## Temporary passenger-details harness

`scripts/test-passenger-details.mjs` is a temporary, standalone test for the separate
flight-booking prompt. It is **not** part of the hidn checkout flow and does not store
anything. It uses the `hai-agents` SDK's `tool()` helper and returns placeholder values.
Install the SDK without saving it:

```bash
npm install --no-save hai-agents
HAI_API_KEY=... node scripts/test-passenger-details.mjs
```
