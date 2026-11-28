# hidn.

hidn. is a flight comparison tool that shows what you pay for beyond the fare. Each quote appears as a stack of charges, with layers for the fare, taxes and individually priced extras when the source provides them. Open a layer to see its source, or remove an optional layer to see how the total changes.

For eligible fares, hidn. can use an H Company browser agent to prepare a guest checkout on the airline's site. Any booking is completed by the traveller on that site.

## Run locally

Use Node.js 22.18 or later and npm. The repository pins npm 11.20.0 in [package.json](package.json).

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The sample itinerary runs without credentials.

1. Keep the prefilled London to San Francisco to Sydney itinerary. Select **Review trip**, then **Search fares**.
2. Follow the search activity, select **Next leg**, then select **Compare fares** when the second search finishes.
3. Open a fare's **Price breakdown** to inspect the layers and evidence. Remove an optional charge from the plan and use **Undo** to restore it.

The prefilled trip starts with recorded Google Flights and Skiplagged fares. With the browser provider configured, the agent checks the cheapest listed itinerary on each leg directly with the airline. Where charges are unavailable, illustrative add-ons let you compare the prefilled options. Open a fare or price layer to see its screenshot when available. Recorded quotes include a source link.

## Search and compare flights

- **Enter a trip.** Describe it in the input or fill out the review form. The form supports one-way and return trips, and multi-city trips made up of one-way legs. Set cabin, traveller count, and preferences per leg. Flexible-date searches sample up to five departure dates per leg. For returns, the outbound and return dates shift together.
- **Find live fares.** Typed searches query Skiplagged's public flight search. With an H API key, hidn. also checks sources such as Google Flights, Skyscanner, KAYAK and selected airline sites. You can also paste a public HTTPS flight results link for the browser agent to read.
- **Check airline prices.** With an H API key, live searches open guest checkout for up to four shortlisted itineraries on supported airlines. Results show a verified total when the airline confirms the requested options, a partial total when some options are missing, or the listed fare when checkout pricing is unavailable.
- **Inspect the price.** Compare totals within each currency and open individual layers for a source quote or screenshot when available. When a source supplies only a headline fare, the UI shows it as a single charge. Removing an optional layer from an unprepared fare changes the local plan.
- **Prepare a checkout.** Choose **Prepare live checkout** when it appears on an eligible fare. The agent looks for the same flight on the airline's site and selects the requested extras it can reach in a guest checkout.

### What the live checkout verifies

The server checks that the observed airline page matches the flight and that the itemized charges add up to the displayed total. Each charge needs supporting text on an observed page. When the airline exposes editable controls, an add-on change updates the stack after the agent reads back the new summary.

hidn. shows a continuation link only when a fresh browser can reopen the same checkout with the same flight, charges and total. The agent stops before passenger details, sign-in, reservations or payment. Availability and prices can change between the quote and the airline checkout.

## Configuration

For optional integrations, copy [.env.example](.env.example) to `.env.local` in the repository root and restart the dev server after editing it. Keep credentials server-side.

| Feature | Configuration |
| --- | --- |
| Sample itinerary and typed Skiplagged searches | No credentials required. |
| H browser searches, pasted results links and automatic airline price checks | Set `HAI_API_KEY`. |
| Editable guest airline checkout | Set `HAI_API_KEY` and `SESSION_SIGNING_SECRET` with at least 32 characters. |
| Checkout session API | Development generates a signing secret if one is absent. Set `SESSION_SIGNING_SECRET` for production. To use the external sandbox adapter, also set `SANDBOX_URL` and `HAI_API_KEY`. |
| Persistent checkout sessions | Set `DATABASE_URL` and apply [schema.sql](src/lib/server/schema.sql) before starting the server. The default session store is in memory. |
| Cognee merchant hints | Set `COGNEE_BASE_URL`, `COGNEE_API_KEY`, and `COGNEE_DATASET`. Set `COGNEE_TENANT_ID` if your deployment requires it. |

See the [server environment reference](src/lib/server/ENV.md) for provider overrides, timeouts and replay settings.

## Architecture

The app uses Next.js App Router, React and TypeScript. The browser renders the trip form, route view, search activity and fare stacks. Node.js route handlers handle provider calls and use Zod to validate requests and structured browser responses. Prices use integer minor units for reconciliation.

- **Flight workspace.** [`src/features/flights`](src/features/flights) parses the trip, searches each leg and consumes newline-delimited JSON events. Results and charge evidence arrive as the search runs.
- **Search and evidence.** [`flight-search.ts`](src/lib/server/flight-search.ts) coordinates browser sources and the [Skiplagged adapter](src/lib/server/flight-provider.ts). Browser-sourced quotes are checked against the observed page text. [`flight-captures.ts`](src/lib/server/flight-captures.ts) provides recorded fare quotes and their source evidence for the prefilled trip.
- **Airline handoff.** [`flight-checkout.ts`](src/lib/server/flight-checkout.ts) signs expiring offer tokens for supported airlines, checks itemized summaries and verifies continuation links in a fresh browser.
- **Checkout session service.** [`service.ts`](src/lib/server/service.ts) powers the separate checkout session API. The [H checkout adapter](src/lib/agent/README.md) and a deterministic replay adapter both follow the observe, apply, verify contract. After a removal is approved, [`reconcile.ts`](src/lib/server/reconcile.ts) checks that the fresh read is for the same cart and currency, that the approved lines are gone, and that the total matches the projection before reporting verified savings.

### API routes

| Method and path | Purpose |
| --- | --- |
| `POST /api/flights` | Search one leg in live or demo mode. Streams source activity, fare results and completion or error events as NDJSON. |
| `POST /api/flights/checkout` | Prepare an airline checkout with a signed offer token or update one editable add-on with a checkout token. |
| `POST /api/sessions` | Start a replay or supported sandbox checkout and issue a signed browser cookie. |
| `GET /api/sessions/[id]` | Read checkout state and events. Use `?after=<sequence>` to resume an event read. |
| `POST /api/sessions/[id]/apply` | Submit the approved removal plan for that session. |
| `POST /api/sessions/[id]/sync` | Poll the provider and advance a pending session. |
| `GET /api/sessions/[id]/evidence/[evidenceId]` | Reserved for session evidence images. Currently returns 404. Text evidence is available in the session response. |

## Development checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

The tests cover trip parsing, fare and evidence validation, signed checkout offers, and checkout reconciliation. To serve the production build locally, run `npm start` after `npm run build`.

See the [hackathon PRD](PRD.md) for the original product scope and the [H adapter guide](src/lib/agent/README.md) for running against an external checkout sandbox.
