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
| `SANDBOX_URL` | For external sandbox runs | Public HTTPS URL of an external checkout sandbox. A bare origin gets `/sandbox` appended. |

`isHConfigured()` reports whether `HAI_API_KEY` is present.

## Wiring into the session service

The session runtime selects this adapter for the configured sandbox URL. The sandbox
initializes a fresh guest cart. The server checks that the cart still matches the approved
baseline before delivering the removal to the browser.

## Try it directly

Set `SANDBOX_URL` to an external checkout sandbox that implements the cart and read-only URLs expected by the adapter. Then run:

```bash
HAI_API_KEY=... SANDBOX_URL=https://your-tunnel.example node src/lib/agent/exercise-sandbox.ts
```

The script prints the observed total, the applied change, and the fresh verified total.
It expects the sandbox fixture to start at £140.00 and read £128.00 after the £12.00
protection cover is removed. It also prints the redacted evidence excerpts.

## Tests

`npm test` runs the adapter tests with a fake H API. They cover displayed-amount parsing,
evidence redaction, stale answers, unreadable summaries, exact removal, and the fresh read.
