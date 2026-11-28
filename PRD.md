# hidn. product requirements

**Hackathon MVP · v0.4**

**Joining the build?** Give your agent this PRD and the [handoff prompt](#handoff-to-your-agent). The [branch table](#four-parallel-branches) maps your GitHub username to one workstream.

hidn. turns a checkout into a stack of expenses you can pull apart. Open a checkout, see what makes up the total, and drag away an optional extra. When you approve the change, an H Company browser agent updates the cart. A fresh read of the checkout shows whether the price on the merchant page matches the price hidn. projected.

The first checkout demo starts with a guest cart, removes one preselected add-on, and ends at the merchant's pre-payment review. The controlled checkout is the only cart the app can change. Purchases, payment details, account sign-in, and coupons are outside the checkout MVP.

### Flight comparison

The home page collects a route, dates, trip type, and travel preferences. The shopper can start with an example, describe a trip, paste a Google Flights link, or enter details directly. Missing details can be corrected before search. The sample trip provides a deterministic way to rehearse the full comparison.

Search shows the source and its progress around the confirmed itinerary. Each sourced fare or charge drops into its tower as it arrives. Required charges use green, add-ons use yellow, and discretionary extras use red. Keep the home page's dark palette and use a quieter Ribbon Glow behind matte glass. The review carries forward the same fare layers. Focusing an equivalent layer highlights it across towers. Selecting a layer shows its source capture or dated quote. Dragging an optional layer to the tray updates the projection and can be undone.

Live flight research is read-only. Public fare quotes may exclude optional extras, and only individually confirmed amounts get their own slabs. Show a separate time-cost estimate when both the traveller's value per hour and the observed connection duration are available.

## London judging priorities

The London kickoff deck weights computer use and reliability at 50% combined. Build one convincing path first. An H Company agent reads the order summary on the hosted sandbox, clicks the actual checkout control after the shopper approves, then reads the price again. Judges should be able to see the merchant evidence at each step. Keep the approved live merchant and extra polish behind that working path.

| Official criterion | Weight | What the team should show |
| --- | ---: | --- |
| Use of computer use | 25% | **Lunarift** shows the H Agents API reading the order summary, removing cover through the checkout UI, and reading the new summary. Show a safe browser view or the dated before/after captures in the product. |
| Technical execution and reliability | 25% | **vidhanjain20** shows a fresh read of the same cart and exact reconciliation, then a mismatch with no verified savings. Check that refresh or repeated approval does not send another removal. |
| Usefulness and impact | 20% | **luke-h-code** makes the optional £12 cover, original £140 total, and final £128 total legible at a glance. Report £12 as the savings in this checkout scenario. |
| Originality and innovation | 15% | **Borbezzz** shows the drag changing the plan, then the retained layers landing in the receiving square before the camera turns. Keep the connection between the gesture and the approved merchant change visible. |
| UX and user control | 10% | **luke-h-code** shows an undoable draft, a locked required line, the list equivalent to dragging, and an explicit apply step. The merchant cart changes after approval and the flow stops before payment. |
| Demo clarity and Q&A | 5% | **Borbezzz** rehearses one continuous purchase-review story, then keeps the mismatch and repeat-visit Cognee proof ready for questions. |

The London Hackathon Intro deck sets the rubric and schedule on slides 3–4 and gives the submission link on slide 21. Submissions close at **16:00 London time on 28 November** and finalist pitches begin at **17:15**. [H Showcase submission](https://showcase.hcompany.ai/submit)

### What to borrow from past winners

| Past project | What worked | How hidn. applies it |
| --- | --- | --- |
| H Companion, Paris 1st | It points to the relevant control on screen and uses a separate read-only session to check success. | Show the merchant's optional-cover control and total. Ask a fresh read-only H task to verify the new cart without seeing our projected price. |
| Rio, Paris 2nd | Its on-screen cursor makes guidance immediate and gives the user a visible handoff to automation. | Use one visible gesture to choose the expense, show which change is pending, and hand control to the browser agent only when the shopper applies it. |
| Player Two, Paris 3rd and Cognition prize | It tests through the screen, so the result can be judged through the same interface a user sees. | Treat the merchant's final order summary as the externally visible result. Rehearse a changed-delivery case and show the discrepancy clearly. |
| PLVA, San Francisco 1st | It made screenshot privacy part of the product. | Keep the demo on a guest cart and show a safe order-summary crop or excerpt. Keep personal details and provider traces out of the evidence rail and Cognee. |

Make the user's action visible, give the agent one bounded task, and show an independently observed result. [H Company Paris winners](https://hcompany.ai/newsroom/h-x-42ai-hackathon-paris-winners) · [H Company San Francisco announcement](https://www.linkedin.com/posts/h-company-ai_how-are-people-whove-never-touched-computer-use-activity-7482513700260749312-wQIC)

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

### Impeccable design brief

The shopper is checking a price under time pressure. Give them three clear reads in order. First, what the merchant is charging. Then, which choice can change it. Finally, what the merchant actually verified. Use the same labels and amounts on the scene, the list, and the evidence view.

| Surface | Impeccable mode | Composition |
| --- | --- | --- |
| Landing | Persuade | Show one recognizable exploded stack and the URL form in the first view. Keep the heading, input, and demo action together. Use the real 3D object or its static first frame as the visual. |
| Checkout workspace | Operate | Pair the scene with a receipt-like list and use alignment to make amounts easy to compare. Keep one primary action at each step. Reveal the evidence for the active expense on demand. Make `Current`, `Projected`, and `Verified` explicit in the summary. |

Use a matte, near-black stage with crisp slabs and a single light source. Make the cut edges and the gaps between layers carry the depth. Keep the surrounding UI quiet with plain surfaces and sparse rules. Reserve the strongest color for the active removable expense. Use typography, spacing, and signed amounts to establish hierarchy. Show the agent's short progress messages near the object so the shopper can keep watching it during a run.

Start from this brief and the wireframes below. During implementation, `luke-h-code` uses Impeccable's `shape` workflow to plan the landing and workspace, and owns any `PRODUCT.md`, `DESIGN.md`, or surface notes the team adopts. `Borbezzz` and `luke-h-code` review the same running checkout before merge. Use `critique` for hierarchy and clarity and `audit` for responsiveness, accessibility, and performance. Review the rendered fixture at 1440×900 and 390×844 across loading, edit, review, and result, including mismatch. Check keyboard order, visible focus, text and control contrast, reduced motion, and the list fallback. A browser pass through this checklist also works when an agent lacks the Impeccable commands. [Impeccable](https://github.com/pbakaus/impeccable) · [New-work guide](https://impeccable.style/docs/new-work/)

### Workspace and styling

Give the checkout object the largest area of the screen. On desktop, use a workspace up to 1,440 px wide with 32 px outer padding, a flexible scene, and a 320–360 px inspector. Anchor both columns with the `hidn.` wordmark, merchant name, and checkout source in the header. The landing page uses the same scene with a small static stack next to the URL form. Use the line `Every price has layers.` under the wordmark on the landing page.

| Element | Direction |
| --- | --- |
| Surface | Matte charcoal canvas `#101216`, panel `#181B21`, hairline `#353B46`, primary text `#F5F6F8`, secondary text `#B9C0CB`. Use one soft ground shadow below the stack. Keep the inspector opaque. |
| Slabs | Product `#7C90B8`, tax `#898FA3`, delivery `#71999C`, optional extra `#F3BE60`. Use opaque, lightly bevelled faces and a restrained edge highlight. Keep slab text in a DOM label with a solid contrasting background. |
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

Use the H Company Agents API from server-side Node, starting with `h/web-surfer-flash`. The H agent workstream proves the browser session lifecycle and typed output on the controlled checkout. Submit short asynchronous provider tasks and persist the session/run handle. The provider keeps the browser work alive between Next.js requests. The adapter maps typed merchant observations and progress milestones to the contracts below. [H Agents API quickstart](https://hub.hcompany.ai/agents-api/quickstart) · [H Agents API examples](https://github.com/hcompai/agents-api-demos)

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

Create the canonical schemas in `src/lib/contracts.ts` with the shared starter. Validate JSON at the API and provider boundaries. All monetary values use safe integers in ISO 4217 minor units, one currency per snapshot, with signed discounts. Reject unknown currency, overflows, duplicate IDs, and snapshots whose lines cannot account for the total to the minor unit. Keep any visible rounding line as an explicit expense. Use stable, server-issued expense IDs from the baseline through review and apply, and use stable cart and item identity to reconcile the fresh read. Dates are ISO 8601 UTC.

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
  type: 'merchant_hint' | 'cart_opened' | 'summary_read' | 'change_started' | 'change_applied'
    | 'verification_started' | 'verification_finished' | 'run_failed'
  message: string
  evidenceIds?: string[]
}

type SessionEnvelope = {
  session: CheckoutSession
  events: ProgressEvent[]
  cursor: number
}

type SceneView = 'stack' | 'treemap'
type CheckoutSceneProps = {
  expenses: readonly Expense[]
  selectedId: string | null
  removeIds: readonly string[]
  view: SceneView
  canEdit: boolean
  onSelect: (id: string) => void
  onRemove: (id: string) => void
  onViewSettled: (view: SceneView) => void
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

### Handoff to your agent

Open `Borbezzz/hidn.` in your own agent with your GitHub account connected. Give it this PRD and replace `YOUR_GITHUB_USERNAME` with your actual username in the prompt below. The username selects the scope. Your account's repository permissions determine where you can push.

```text
My GitHub username is YOUR_GITHUB_USERNAME. Read PRD.md in Borbezzz/hidn.
Use my row in the four-branch table. Build that first pass on my branch in the
listed paths. Start from main. Use the PRD's contracts and fixture amounts
while the shared starter is in progress, then pick it up once it lands.
Open one feature PR into main and list the checks you ran. Flag cross-branch
changes for Borbezzz to coordinate. Borbezzz owns the starter, merge, and hosting.
```

Each developer starts now from the current `main` in a separate checkout on their assigned branch. If direct write access is pending, use your own fork and open a PR from it. Keep provider credentials local and use the replay for PR checks.

### Phase 0 · Documentation

Publish this PRD to `main`. The four owners can start their workstreams as soon as they receive it.

### Shared starter · Borbezzz

While the others start in their own folders, `Borbezzz` lands one small starter commit. Scaffold Next.js App Router and TypeScript. Pin React Three Fiber, Three.js, React Spring, D3 hierarchy, and a schema validation package. Add placeholder credentials in `.env.example` and set replay as the local default. Share the starter SHA. Everyone brings it into their branch before opening their feature PR.

| Starter file | What the feature branches receive |
| --- | --- |
| `src/lib/contracts.ts` and `src/lib/fixtures.ts` | The public session types, scene props, and agent adapter contract. A `checkoutFixtures` export contains `ready`, `verified`, and `mismatch` session envelopes with the same expense IDs. |
| `src/lib/visual-tokens.ts` | Shared palette values for Three.js materials and UI CSS variables. |
| `src/app/layout.tsx`, `src/app/globals.css`, and root configuration | The minimal shared app shell, base styles, package scripts, manifest, and lockfile. |

Keep the starter within these shared paths, so agents can add their feature files at the same time. Use small local stand-ins within the feature paths while a dependency is being built. Report any shared-file change to `Borbezzz` so there is one owner for contracts, fixtures, visual tokens, and dependencies. Keep tests and temporary mock data beside the code they support.

### Four parallel branches

| Owner | Branch and writable paths | Start and independent checkpoint |
| --- | --- | --- |
| `Borbezzz` | `feat/scene` · `src/features/scene/**` | Own the shared starter, integration, and Vercel. For the feature PR, export `CheckoutScene` with `CheckoutSceneProps` from `src/features/scene/CheckoutScene.tsx`. Show picking, locked layers, drag and return, the isometric collapse, and its reverse using `checkoutFixtures.ready`. |
| `luke-h-code` | `feat/checkout-ui` · `src/app/page.tsx`, `src/app/checkout/**`, `src/features/checkout/**`. If adopted, `PRODUCT.md`, `DESIGN.md`, and `.impeccable/**` | Build the landing and review flow, accessible list, evidence view, and pending, verified, and mismatch states. Use a local scene stand-in with `CheckoutSceneProps` and fixture responses until the scene and API merge. Own draft selection, approval, and scoped UI styles. |
| `Lunarift` | `feat/h-agent` · `src/lib/agent/**`, `src/app/sandbox/**` | Build the sandbox cart and the H observe, apply, and verify tasks. Export server-only `createHCheckoutAgent(): CheckoutAgent` from `src/lib/agent/index.ts`. Exercise it directly on the sandbox. Show £140 before approval, exact cover removal, and a fresh £128 read with redacted evidence. |
| `vidhanjain20` | `feat/orchestration` · `src/app/api/**`, `src/lib/server/**`, `src/lib/memory/**` | Build the session API, persistence, price reconciliation, and Cognee integration. Use a replay implementation of `CheckoutAgent` in `src/lib/server/replay-agent.ts` to run the flow without H credentials. Check that duplicate apply requests produce one change and a mismatch suppresses verified savings. Document the server's environment variables for Borbezzz. |

Open one feature PR per person for the first pass. `Borbezzz` brings them together. Connect the scene and session UI, run the replay, then connect the H adapter and check the sandbox and a repeat visit with Cognee. Run typecheck, lint, and the production build for the combined app. Fix issues that block the shared demo or make checkout or price verification unreliable. Record visual polish and other non-blocking improvements for the next pass.

### Integration and Vercel · Borbezzz

When deployment is requested and the integrated app builds locally, `Borbezzz` owns the Vercel project, GitHub connection, environment variables, preview, and production release. Configure separate Preview and Production values for H, Cognee, the database, and session signing. Use the Node runtime. Verify the preview commit SHA, run the replay and sandbox, and check evidence access. Release the tested `main` commit, repeat the smoke test on the production URL, and share the URL and SHA. [Vercel GitHub deployment guide](https://vercel.com/docs/git/vercel-for-github)

## Acceptance and demo

- Rehearse at desktop and narrow widths with keyboard-only input and reduced motion. Focus can reach every action. The locked line remains selected and present when removal is attempted. Removing and undoing one optional line moves the fixture projection from £140 to £128 and back.
- In the scene, the camera stays isometric until every retained slab lands. The same meshes fill the square, account for the exact relative areas, and reverse back into the stack. The accessible list still completes the full flow with WebGL disabled.
- On two clean sandbox carts, use the real H Agents API to capture the £140 baseline, show the removable £12 cover, remove it locally, and show that the merchant still reads £140 before approval. Apply, show evidence of the H browser change, then display the fresh £128 read and £12 verified savings. End at order review. Record one successful run for the submission fallback and label it as a recording if shown.
- Repeat with changed delivery or missing evidence. The screen must show `Couldn’t verify this price`, preserve available observed amounts, and suppress `Verified savings`. Reload mid-run and ensure the existing operation resumes without a duplicate cart mutation.
- On a second visit, show the dated, same-merchant Cognee hint and still take a fresh checkout read. Simulate Cognee failure and complete the cart flow. Switch to the explicitly labelled `Demo replay` for a deterministic fallback if H is unavailable.

### 90-second rehearsal

| Time target | Show |
| --- | --- |
| 0–20 s | Start with the checkout problem, then show the H browser reading the actual order summary at £140. Keep the shopper's copy and merchant evidence visible together. |
| 20–45 s | Pull out the £12 cover. Show `Projected £128`, the unchanged £140 checkout, and the isometric collapse. Press `Apply to checkout`. |
| 45–75 s | Show the approved change on the merchant page. Open the fresh £128 evidence and read `£12 verified savings`. End before payment. |
| 75–90 s | Restate the shopper outcome and identify the H browser work. Keep the mismatch case and dated Cognee hint available for Q&A. |

Measure these timings during rehearsal. If the browser run is too slow for the stage, use the clearly labelled recording of the live H sandbox run plus a separate `Demo replay` for hands-on interaction. Each owner hands Borbezzz their tested fixture link or evidence before submission. Borbezzz checks the combined project from a fresh browser and prepares the repository link, demo link, and supporting capture for the submission form.
