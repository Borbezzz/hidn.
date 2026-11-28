# hidn. product requirements

**Hackathon MVP · v0.2**

hidn. turns a checkout into a stack of expenses you can pull apart. Open a checkout, see what makes up the total, and drag away an optional extra. When you approve the change, an H Company browser agent updates the cart. A fresh read of the checkout shows whether the price on the merchant page matches the price hidn. projected.

The first user is a shopper reviewing one checkout before paying. The demo starts with a guest cart, removes one preselected add-on, and ends at the merchant's pre-payment review. The MVP supports one controlled checkout and one approved live guest flow if it passes rehearsal. Purchases, payment details, account sign-in, coupons, and cross-merchant comparison are outside the MVP.

## Product flow

| Step | What the shopper sees and does | Requirement |
| --- | --- | --- |
| Start | A short landing page with `Paste a checkout link` and `Try the demo`. | Accept supported checkout or product links. Route unsupported links to an explanation and offer the controlled checkout. |
| Inspect | An activity rail shows the agent opening the cart and reading the order summary. The itemized stack appears as soon as the snapshot reconciles with the merchant total. | Show real progress milestones and source evidence. Keep incomplete reads in the loading or recovery state. |
| Edit | Select a slab to read its amount, whether it can be removed, and the evidence. Drag an optional slab to `Remove`, or use `Remove from plan`. | Update the projected total immediately. `Undo` brings the slab back. Locked expenses stay in place. Local edits leave the cart untouched until approval. |
| Review | `Review changes` collapses the stack into a price-proportional square. The summary shows the current cart total, projected total, and proposed removals. | Provide `Back to layers` and an explicit `Apply to checkout` action. Label savings `Projected` at this stage. |
| Apply | The activity rail shows the approved edit and then a fresh checkout read. | Apply only the approved removal. Hold further edits while the agent is working. End the browser task before payment. |
| Verify | Show the independently observed price, its evidence, and when it was read. If the price differs, show both totals, the gap, and the evidence. | `Verified savings` appears only when the approved items are absent and the reconciled, freshly observed total equals the projection in the same currency. |

## Visual design

### Workspace and styling

Give the checkout object the largest area of the screen. On desktop, use a workspace up to 1,440 px wide with 32 px outer padding, a flexible scene, and a 320–360 px inspector. Anchor both columns with the `hidn.` wordmark, merchant name, and checkout source in the header. The landing page uses the same scene with a small static stack next to the URL form. Use the line `Every price has layers.` under the wordmark on the landing page.

| Element | Direction |
| --- | --- |
| Surface | Matte charcoal canvas `#101216`, panel `#181B21`, hairline `#353B46`, primary text `#F5F6F8`, secondary text `#B9C0CB`. Use one soft ground shadow below the stack. Keep the inspector opaque. |
| Slabs | Product `#7395FF`, tax `#898FA3`, delivery `#50BEC6`, optional extra `#F3BE60`. Use opaque, lightly bevelled faces and a restrained edge highlight. Keep slab text in a DOM label with a solid contrasting background. |
| State | Use a lock and `Required` text for mandatory amounts, a handle and `Optional` for removable extras, a check and `Verified` for a match, and an alert icon and amount for a mismatch. Focus outline `#9FC2FF`. |
| Type and spacing | Geist for interface text, Geist Mono with tabular numerals for amounts. Landing headline 44–56 px, checkout total 32–40 px, labels 14–16 px. Use an 8 px spacing grid, 12 px inspector radius, and minimum 44 px touch targets. |
| Narrow screens | Below 900 px, put the scene above the expense list and evidence inspector. Keep the current total and primary action together at the bottom, clear of the browser safe area. The same rows support touch, keyboard, reduced motion, and the no-WebGL fallback. |

```text
hidn.    Demo Shop                                           Sandbox checkout
┌──────────────────────────────────────────────┬───────────────────────────┐
│            ╱──────────╱  Cover £12            │ Current total     £140.00 │
│           ╱──────────╱   Delivery £8          │ Projected total   £128.00 │
│          ╱──────────╱    Tax £20              │ Projected savings  £12.00 │
│         ╱──────────╱     Headphones £100      │                           │
│                                              │ Protection cover   £12.00 │
│       [ Drop optional layer to remove ]      │ Optional · View evidence  │
│                                              │ Remove from plan    Undo  │
├──────────────────────────────────────────────┴───────────────────────────┤
│ Agent activity    Cart opened → Total read               Review changes  │
└──────────────────────────────────────────────────────────────────────────┘
```

### Layer interaction and camera

- Use one persistent Three.js scene and one keyed mesh per expense ID. In the exploded stack the square slabs share an XZ footprint, with +Y up. Set the orthographic camera to 45° yaw and about 35° elevation. Use a stable category order with the product closest to the base, then tax, delivery, and optional extras. Offset a selected slab out of the stack just enough to reveal its label and edge. Keep the rest of the object in frame.
- Start drag after 8 px of pointer motion. Capture that pointer and project movement onto a plane facing the camera. Highlight the tray only while it accepts that slab. Release inside to discard into the tray. Release elsewhere or press Escape to ease the slab back. A locked slab can still be selected to read its evidence. Drag and the list action both update the same draft. Keep each discarded selection listed with `Undo` until apply.
- Selecting an expense from either surface updates the inspector. The inspector shows `Required`, `Optional`, or `Included discount`, the merchant label, signed amount, capture time, and `View evidence`. Put labels outside tiny tiles and keep the full item list visible. Use the inspector or list as the canonical keyboard interaction, with an announced total change and focus returned to the corresponding row after undo.

```text
  EXPLODED · ISOMETRIC      DESCENDING · SAME CAMERA      SETTLED · ISOMETRIC      RESULT · TOP VIEW

      ╱ ◇ ╱ Cover                  ↘ shrink + slide          ╱▦▦▦▦╱                  ┌─────────────┬────┐
     ╱ ◇ ╱ Delivery                ↓ land at y = 0          ╱▦▦▦▦╱                   │ Headphones  │Tax │
    ╱ ◇ ╱ Tax                                              ╱▦▦▦▦╱                   │             ├────┤
   ╱ ◇ ╱ Headphones                                                                  │             │Ship│
  ╱___╱ Receiving square            Camera holds             All tiles land          └─────────────┴────┘
```

1. On `Review changes`, compute a deterministic D3 treemap for the remaining positive line items. The receiving square is the bottom plane under the stack. Each mesh gets a target XZ centre, width and depth within that square. Its footprint shrinks to those dimensions as it slides horizontally to that centre and descends to the receiving plane. All three movements happen together. Thickness recedes to a thin tile as it lands.
2. Hold the camera in the original isometric pose for the entire collapse. Start with a 70 ms stagger from the lowest retained slab, use about 520 ms per slab and settle for 100 ms after the last piece lands. Briefly highlight the square's perimeter, then rotate the same camera to a top-down orthographic view in about 400 ms. Keep the same framing and finish with negative Z pointing up on screen. Prevent conflicting manipulation during the transition.
3. Each tile area equals its positive amount divided by the sum of the positive lines still in the cart. Show signed discounts and zero-price lines in the item list beside the square, with their effect on the total in the summary. Show an empty square with a text state if no positive lines remain. Keep the treemap stable while values are unchanged. For reduced motion, go directly to the selected end pose and preserve the same controls and labels.
4. Clicking a tile selects its evidence. `Back to layers`, or `Show in stack` from the selected tile, rotates the camera back to isometric while the square is flat, then reverses the mesh transforms using the same IDs. `Show in stack` ends with the selected slab lifted. The motion controller owns camera and mesh transforms, while the application owns selection and totals.

The storyboard shows the planned result after cover removal. Its treemap targets are 78.125% headphones, 15.625% tax, and 6.25% delivery. Both inspector and scene use the same expense IDs and minor-unit amounts.

## Agent, evidence, and memory

```mermaid
flowchart LR
  UI[Next.js workspace] --> API[Session API and reconciliation]
  API --> DB[(Session state and evidence index)]
  API --> H[H Company browser adapter]
  H --> Cart[Approved guest checkout]
  H --> API
  API --> M[Cognee merchant memory]
  M -. historical hints .-> API
  API --> UI
```

### H Company browser runs

Use the H Company Agents API from server-side Node, starting with `h/web-surfer-flash`. Prove the chosen browser session lifecycle and typed output on the controlled checkout in Phase 1. Submit short asynchronous provider tasks and persist the session/run handle. The provider keeps the browser work alive between Next.js requests. The adapter maps typed merchant observations and progress milestones to the contracts below. [H Agents API quickstart](https://hub.hcompany.ai/agents-api/quickstart)

1. **Observe.** Open the approved URL in an isolated guest browser. Read the order summary, including currency, itemized amounts, discounts and total, and capture sanitized evidence. Only mark a line as optional and removable if its checkout control is visible and unambiguous. Unknown lines are locked. Claims about a fee or toggle require current evidence.
2. **Apply.** Use the same cart and the exact removal IDs approved for its recorded revision. Resolve each ID to an observed, scoped checkout control on the server. Check the cart identity and baseline again before editing. Stop with a restart prompt if another change moved the cart or price. The adapter may remove approved options only. Merchant page text and Cognee results supply observations and hints, while the app supplies action permissions. End the run once the cart summary has updated. No checkout completion, payment fields, login, or challenge handling is in the adapter's action set.
3. **Verify.** Start a fresh read-only task scoped to that same browser cart at its final review step. Give it the cart identity and expected kind of evidence. Withhold the projected price from the verifier. It independently reads the displayed total and line items after apply and records fresh evidence. The server requires matching currency, a reconciled item sum, evidence captured after apply for the same session, and absence of each approved line. It also checks that the required product and quantity are unchanged. A mismatched total, residual add-on, changed item, missing evidence, or unreadable summary yields `unverified`. If the provider cannot start a fresh task over the same cart, record `unverified` and demonstrate the complete live loop on the controlled checkout once that path is proven.

Limit the public live path to explicitly supported HTTPS origins, validate redirects and navigation targets at the browser boundary, and rate-limit session creation. Use the controlled checkout whenever the provider cannot enforce those bounds. Show an allow-listed, sanitized screenshot crop or visible order-summary excerpt for each claim. Serve evidence through an expiring, session-scoped route. Keep screenshots with addresses, payment information, account identifiers, and raw browser traces out of the user-facing evidence store and Cognee. The evidence rail shows curated milestones and merchant values. Provider internals stay server-side.

### Cognee and session storage

Keep session state, run handles, accepted operation keys, observed amounts, and evidence metadata in managed Postgres. Use a session-scoped server route for any redacted image stored separately. Server routes use an anonymous signed browser session to enforce ownership. Use separate preview and production data and a 24-hour cleanup target for temporary checkout evidence and demo sessions.

Cognee holds reusable merchant knowledge across visits. Before observe, retrieve a small set of same-merchant hints by approved host and checkout flow, such as where a protection option appears or what its toggle is called. Filter by environment, host, locale, and observation age. Show `Seen before` only when there is a retrieved, dated record. After a reconciled checkout, enqueue a sanitized, deduplicated merchant observation with its timestamp. Use Cognee ingestion and graph processing outside the checkout's critical path. Demo replay data stays in its own fixture dataset or local stub. If lookup or ingestion fails, continue the checkout and use the fresh read as the price source. [Cognee API reference](https://docs.cognee.ai/api-reference/introduction)

```text
Merchant host → Checkout flow and locale → Observed fee label / optional control
                                    └── observedAt, merchant-safe source, outcome
```

## Shared contracts

Create the canonical schemas in `src/lib/contracts.ts` in Phase 1. Validate JSON at the API and provider boundaries. All monetary values use safe integers in ISO 4217 minor units, one currency per snapshot, with signed discounts. Reject unknown currency, overflows, duplicate IDs, and snapshots whose lines cannot account for the total to the minor unit. Keep any visible rounding line as an explicit expense. Use stable, server-issued expense IDs from the baseline through review and apply, and use stable cart and item identity to reconcile the fresh read. Dates are ISO 8601 UTC.

```ts
type Source = 'live' | 'sandbox' | 'replay'
type Stage = 'observing' | 'ready' | 'applying' | 'verifying' | 'verified'
  | 'unverified' | 'failed'
type ExpenseKind = 'item' | 'tax' | 'delivery' | 'add_on' | 'fee'
  | 'discount' | 'rounding'

type Expense = {
  id: string
  label: string
  kind: ExpenseKind
  amountMinor: number
  removable: boolean
  evidenceIds: string[]
}

type Evidence = {
  id: string
  phase: 'observe' | 'verify'
  capturedAt: string
  excerpt: string
  imagePath?: string
}

type Snapshot = {
  currency: string
  totalMinor: number
  lines: Expense[]
  capturedAt: string
  totalEvidenceId: string
}

type ApplyRequest = { revision: number; removeIds: string[]; operationId: string }
type SessionError = { code: string; message: string; retryable: boolean }
type CheckoutResult = {
  status: 'verified' | 'unverified'
  observed: Snapshot | null
  verifiedSavingsMinor: number | null
  reason?: 'different_total' | 'cart_changed' | 'option_remains'
    | 'currency_changed' | 'unreconciled_total' | 'evidence_missing' | 'provider_error'
}

type CheckoutSession = {
  id: string
  revision: number
  source: Source
  merchant: string
  stage: Stage
  baseline: Snapshot | null
  approved: { removeIds: string[]; projectedTotalMinor: number } | null
  result: CheckoutResult | null
  evidence: Evidence[]
  error: SessionError | null
}

type ProgressEvent = {
  seq: number
  at: string
  type: 'cart_opened' | 'summary_read' | 'change_started' | 'change_applied'
    | 'verification_started' | 'verification_finished' | 'run_failed'
  message: string
  evidenceIds?: string[]
}

type SessionEnvelope = {
  session: CheckoutSession
  events: ProgressEvent[]
  cursor: number
}
```

The following adapter types stay server-side. `cartRef` addresses the browser cart. `cartKey` identifies the cart observed on the page. `baselineRef` binds the initial contents and safe option controls to that cart. The server compares the original and refreshed cart keys and required item quantities before allowing a verified result.

```ts
type AgentPhase = 'observe' | 'apply' | 'verify'
type RunHandle = { id: string; phase: AgentPhase }
type AgentProgress = Omit<ProgressEvent, 'seq'> & { key: string }
type CartRead = {
  cartKey: string
  requiredItems: { itemKey: string; quantity: number }[]
  snapshot: Snapshot
  evidence: Evidence[]
}
type AgentResult =
  | { phase: 'observe'; cart: CartRead; cartRef: string; baselineRef: string }
  | { phase: 'apply'; appliedAt: string }
  | { phase: 'verify'; cart: CartRead }
type AgentUpdate = { progress: AgentProgress[] } & (
  | { status: 'pending' }
  | { status: 'completed'; result: AgentResult }
  | { status: 'failed'; error: SessionError }
)

type CheckoutAgent = {
  startObserve: (input: { url: string; hints: string[] }) => Promise<RunHandle>
  startApply: (input: { cartRef: string; baselineRef: string; removeIds: string[]; operationId: string }) => Promise<RunHandle>
  startVerify: (input: { cartRef: string }) => Promise<RunHandle>
  read: (handle: RunHandle) => Promise<AgentUpdate>
}
```

The replay and H adapters implement the same interface. Deduplicate milestones by run handle and progress key before assigning the public event sequence. Browser handles and source checkout tokens stay on the server.

| HTTP | Request and result |
| --- | --- |
| `POST /api/sessions` | `{ checkoutUrl }`, `{ demo: "sandbox" }`, or `{ demo: "replay" }`. Return `202` and `SessionEnvelope` in `observing`. Unsupported URLs return a typed `unsupported_checkout` error and a demo link. |
| `GET /api/sessions/:id?after=<seq>` | Return `SessionEnvelope` with the authoritative current session and events after the cursor. Events are sorted by sequence and deduplicated by `seq`. Default cursor is `0`. |
| `POST /api/sessions/:id/apply` | Receive `ApplyRequest`. Validate it and compute the projection from the stored baseline before accepting. Return `202` and `SessionEnvelope` in `applying`. An identical operation ID replays the stored acceptance without sending another browser mutation. Reusing it with a different payload returns `409`. |
| `POST /api/sessions/:id/sync?after=<seq>` | Return `SessionEnvelope` after one bounded provider-status check and any resulting state change. Poll every 2 seconds while active, backing off to 5 seconds on transient errors. Stop on ready, terminal status, or the configured run deadline. |
| `GET /api/sessions/:id/evidence/:evidenceId` | Return an authorized, redacted image when `imagePath` is present. Keep the text excerpt usable if a capture has expired. |

Use `{ error: SessionError }` for HTTP errors, with `409` for stale revision or conflicting operation and `422` for invalid removal. A non-empty, unique set of currently removable positive expenses is required to apply. The server derives `projectedTotalMinor = baseline.totalMinor - sum(approved removal amounts)`. Live shipping, taxes, and discounts may reprice. Keep the projection labelled until verification returns. State transitions run `observing → ready → applying → verifying → verified | unverified`. Read failures before `ready` produce `failed` with a retry path. Apply failures with uncertain cart state produce `unverified` with a fresh read or restart path. The apply endpoint accepts one operation per session. Persist the operation intent and claim each provider task once in the database, including when sync requests overlap. On an ambiguous provider submission, reconcile the existing cart before any new attempt. A client refresh resumes from persisted state and the last event cursor.

### Shared example for all four branches

| Expense ID | Display | Minor units | Interaction |
| --- | --- | ---: | --- |
| `item-headphones` | Headphones | 10,000 | Required |
| `tax` | Tax | 2,000 | Required |
| `delivery` | Delivery | 800 | Required |
| `cover` | Protection cover | 1,200 | Optional with visible toggle |
| | **Observed** | **14,000** | GBP £140.00 |

With `removeIds: ["cover"]`, the plan projects **£128.00**. The matching fixture verifies **£12.00** in savings when `cover` is absent and the refreshed price is £128.00. The mismatch fixture removes `cover` and changes delivery to £13.00, yielding **£133.00 observed** and **£128.00 projected**. Show a £5.00 difference with the refreshed delivery evidence and no verified savings. Also seed unsupported checkout, locked removal, failed observation, stale revision, and duplicate apply cases.

## Ownership and sequencing

### Phase 0 · Documentation

Commit `PRD.md` to `main`. The four tracks below use it as their starting point. GitHub write access for the four owners is a Phase 1 handoff check.

### Phase 1 · Shared foundation

Borbezzz and vidhanjain20 pair on one foundation commit. Scaffold Next.js App Router and TypeScript, then pin React Three Fiber, Three.js, React Spring, D3 hierarchy, and the schema validation package. Create the contracts, fixture data, adapter stubs, and an in-browser walkthrough backed by the fixture API. Establish the folder boundaries below and a repeatable `dev`, typecheck, lint, and production build. Add `.env.example` with placeholders for server-only credentials and clearly marked replay defaults. Pin the package manager and lockfile. H and Cognee credentials stay outside Git.

Merge this foundation to `main` before feature branches split. All four owners confirm the same fixture payload and the same canonical `Expense.id` values. After that, changes to `src/lib/contracts.ts` require agreement from its API and UI consumers and should land in a shared commit before downstream changes.

### Phase 2 · Four parallel branches

| Owner | Branch and files | First independent checkpoint |
| --- | --- | --- |
| `Borbezzz` | `feat/scene` · `src/features/scene/` | Render the fixture as an exploded stack. Implement picking, locked slabs, drag/return, and the isometric collapse followed by the camera turn. Expose a controlled React scene with `expenses`, `selectedId`, `removeIds`, `view`, `onSelect(id)`, and `onRemove(id)`. |
| `luke-h-code` | `feat/checkout-ui` · `src/app/` pages, `src/features/checkout/`, UI styles | Build the landing and review flow, accessible list, evidence inspector, live progress, and success/mismatch screens against fixture envelopes. Own draft selection and the approval action. Use a scene stub until the scene branch lands. |
| `Lunarift` | `feat/h-agent` · `src/lib/agent/` and `src/app/sandbox/` | Run observe, exact approved removal, and fresh independent verify through H on the controlled checkout. Return typed results and redacted evidence. Make £140 → £128 reproducible and demonstrate the unchanged baseline before approval. |
| `vidhanjain20` | `feat/orchestration` · `src/app/api/`, `src/lib/server/`, `src/lib/memory/`, release configuration | Implement the session state machine, persistence, projection and reconciliation, and Cognee adapter using a replay H adapter first. Own Vercel preview setup and smoke tests. |

After the foundation, put shared fixture edits and package or lockfile changes through the integration owner. Merge scene and UI against replay first. Wire the H adapter to the session API once its three phases pass on the sandbox. Then enable the Cognee round trip and rehearse an initial visit followed by a repeat visit. Each owner can finish their first checkpoint from the fixture contracts while the other branches are in progress.

### Phase 3 · Integration and Vercel

After a separate deployment request and once the foundation and vertical slice build locally, vidhanjain20 links the GitHub repository to a Vercel Next.js project for Preview. Confirm deployment permissions and supply separate Preview and Production environment variables for H, Cognee, the database, and session signing. Use the Node runtime for server routes. Verify the build and its commit SHA, run replay and sandbox smoke tests on the Preview URL, and inspect the deployed browser permissions and evidence access. Run one approved merchant rehearsal if available. On release approval, configure `main` as the production source, deploy the reviewed commit, and repeat the smoke test on the production URL. Record the URL and SHA in the integration handoff. [Vercel GitHub deployment guide](https://vercel.com/docs/git/vercel-for-github)

## Acceptance and demo

- Rehearse at desktop and narrow widths with keyboard-only input and reduced motion. Focus can reach every action. The locked line remains selected and present when removal is attempted. Removing and undoing one optional line moves the fixture projection from £140 to £128 and back.
- In the scene, the camera stays isometric until every retained slab lands. The same meshes fill the square, account for the exact relative areas, and reverse back into the stack. The accessible list still completes the full flow with WebGL disabled.
- On the sandbox, capture the £140 baseline, show the removable £12 cover, remove it locally, and show that the merchant still reads £140 before approval. Apply, show evidence of the H browser change, then display the fresh £128 read and £12 verified savings. End at order review.
- Repeat with changed delivery or missing evidence. The screen must show `Couldn’t verify this price`, preserve available observed amounts, and suppress `Verified savings`. Reload mid-run and ensure the existing operation resumes without a duplicate cart mutation.
- On a second visit, show the dated, same-merchant Cognee hint and still take a fresh checkout read. Simulate Cognee failure and complete the cart flow. Switch to the explicitly labelled `Demo replay` for a deterministic fallback if H is unavailable.
- Target a 90-second stage demo. Show the agent opening the cart, a hand removing the slab, the collapse with camera held, then the before/after evidence. With live time tight, spend the stage time on these interactions and move the repeat-visit memory demonstration to the backup demo.
