<h1 align="center">hidn.</h1>

<p align="center">
  <strong>Compare live flight prices and see what each fare covers.</strong><br>
  Check the airports, return flight and ticket type before you book.
</p>

<p align="center">
  <a href="#run-locally"><strong>Run hidn. locally ↗</strong></a>
  &nbsp; · &nbsp;
  <a href="#london-to-lisbon">Follow a real search</a>
  &nbsp; · &nbsp;
  <a href="#where-the-prices-come-from">Check a quote</a>
</p>

![Three London to Lisbon fares side by side, with local flight times for both directions and a globe showing the airport pairs](docs/images/compare.jpg)

<p align="center">
  <a href="#london-to-lisbon">Walkthrough</a> &nbsp; / &nbsp;
  <a href="#on-your-phone">Mobile</a> &nbsp; / &nbsp;
  <a href="#where-the-prices-come-from">Sources</a> &nbsp; / &nbsp;
  <a href="#airline-checkout">Checkout</a> &nbsp; / &nbsp;
  <a href="#run-locally">Setup</a> &nbsp; / &nbsp;
  <a href="#how-it-works">Code</a>
</p>

## London to Lisbon

Two easyJet fares came back at **£66.39**. One leaves Luton at 07:05. The other leaves Gatwick at 10:40. Both land back at Luton. If you plan to leave your car at the airport, that changes the choice.

These screenshots show a live Skiplagged search for one adult travelling from 28 February to 7 March 2027. Prices and availability can change. Every new search starts with your own trip.

| 01 &nbsp; Describe the trip | 02 &nbsp; Check the details |
| --- | --- |
| ![A nonstop trip to Lisbon entered in the flight search box](docs/images/search.jpg) | ![Trip details with editable dates, passenger count, class, time and stops](docs/images/review.jpg) |
| Type the route and dates, then choose **Review trip**. You can also start with **Choose cities and dates**. | Edit any field. We picked **Nonstop only** and chose **Search fares**. Enter an airport code like **LGW** to narrow a city search. |

### Compare the flights

The search returned eight quotes. Choose **Compare fares** to see the first two side by side. Tick a third fare to compare another departure. The globe groups fares by airport pair, so one trip can appear on two routes if it returns to a different airport.

![Eight sourced fares for London to Lisbon with separate tickets marked and a starting price for one return](docs/images/results.jpg)

<details>
<summary><strong>Flexible dates or more than one city?</strong></summary>

- Under **Advanced options**, move **Date flexibility** up to 30 days either way. The search samples up to five dates per leg. For a return, both dates move together.
- Choose **Add next flight** for a multi-city trip. Check each one-way leg in order, then use **Next leg** to continue. You can switch legs in the comparison.
- A search supports one to nine adults. Flight times are local to the airport. Check the arrival day on overnight flights.

</details>

## On your phone

| Review the route | Follow the search | Choose flights |
| --- | --- | --- |
| ![Mobile trip review with nonstop selected](docs/images/mobile-review.jpg) | ![Mobile search results show eight quotes](docs/images/mobile-results.jpg) | ![Mobile comparison with two selected fares and the schedules for both directions](docs/images/mobile-compare.jpg) |

## Where the prices come from

Choose **View source** to see the original quote and when it was read. **Open source** takes you to the provider to check the latest price. Skiplagged supplies the GBP estimate. When it also supplies the underlying USD amount, conversion rate and timestamp, hidn. shows those alongside the quote.

![Skiplagged fare evidence showing the original US dollar amount, conversion rate, date and source link](docs/images/source.jpg)

| If the fare says | What to check |
| --- | --- |
| **Listed fare** | The source quoted this price for the selected travellers. Check the airline’s baggage and seat rules. |
| **Two separate tickets** | Each direction has its own ticket. Check both sets of conditions and the airport you fly back to. |
| **From** | Choose a return flight at the source to get a final price. hidn. leaves starting prices out of savings comparisons. |
| **Partial airline total** | The airline displayed a total but could not confirm every requested option. |
| **Airline-verified total** | The browser found the requested options and matched the charges to the displayed airline total. |

hidn. compares price differences only for comparable totals in the same currency. If a source shows a single price, that's the only charge shown. If a search fails or no matching fares turn up, you can retry or edit your trip.

## Airline checkout

With the optional H Company browser integration, hidn. can check other flight sites, read public results links and visit up to four shortlisted itineraries on supported airlines. Only paste public links that another visitor can open.

1. Open a price layer to inspect its evidence. Use **Price breakdown** when the airline lists charges separately. Removing an optional extra from a local plan shows an estimate. **Undo** restores it.
2. On eligible fares, **Prepare live checkout** opens a guest checkout. The browser checks the flight details and reads the new total after an editable add-on changes.
3. **Continue at airline** appears only if a fresh browser can reopen the same flight, charges and total. You enter passenger details and complete the booking on the airline’s site. hidn. stops before sign-in, reservation or payment.

## Run locally

Use Node.js 22.18 or later and npm. [package.json](package.json) pins npm 11.20.0.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Standard fare searches need internet access to [Skiplagged](https://skiplagged.com/) and work without an API key. If your network requires an HTTP proxy, use Node.js 24 with `NODE_USE_ENV_PROXY=1` and your usual proxy settings.

<details>
<summary><strong>Optional integrations</strong></summary>

Copy [.env.example](.env.example) to `.env.local`, set only the variables you need and restart the server. Keep credentials server-side.

| Feature | Configuration |
| --- | --- |
| Browser searches, public results links and airline price checks | `HAI_API_KEY` |
| Editable guest airline checkout | `HAI_API_KEY` and `SESSION_SIGNING_SECRET` of at least 32 characters |
| Separate checkout session API | `SANDBOX_URL` pointing to an external HTTPS checkout sandbox and `HAI_API_KEY`. Set `SESSION_SIGNING_SECRET` in production. Development can generate a per-process secret. |
| Persistent checkout sessions | Set `DATABASE_URL` and apply [schema.sql](src/lib/server/schema.sql). Sessions otherwise live in memory. |
| Cognee merchant hints | `COGNEE_BASE_URL`, `COGNEE_API_KEY` and `COGNEE_DATASET`. Set `COGNEE_TENANT_ID` if required. |

See the [server environment reference](src/lib/server/ENV.md) and [H checkout adapter guide](src/lib/agent/README.md).

</details>

## How it works

The [React workspace](src/features/flights) parses the trip for review and displays search events as they arrive. Next.js route handlers run on Node.js and validate incoming data with Zod.

- [Flight search](src/lib/server/flight-search.ts) combines [Skiplagged results](src/lib/server/flight-provider.ts) with any configured browser sources. It filters hidden-city and virtual-interline offers from Skiplagged and keeps distinct inbound schedules.
- [Airline checkout](src/lib/server/flight-checkout.ts) signs short-lived offers and checks source evidence for individual charges. Totals use integer minor currency units.
- The [checkout session service](src/lib/server/service.ts) tracks the separate sandbox workflow. [Reconciliation](src/lib/server/reconcile.ts) checks the cart, currency, removed items and new total against a fresh read.

<details>
<summary><strong>API routes</strong></summary>

| Method and path | Purpose |
| --- | --- |
| `POST /api/flights` | Search one leg and stream source activity, offers and completion or error events as newline-delimited JSON. |
| `POST /api/flights/checkout` | Prepare an eligible signed offer or update one editable add-on with a checkout token. |
| `POST /api/sessions` | Start a session for the configured sandbox checkout URL and issue a signed cookie. |
| `GET /api/sessions/[id]` | Read state and events. Use `?after=<sequence>` to resume. |
| `POST /api/sessions/[id]/apply` | Submit approved removals. |
| `POST /api/sessions/[id]/sync` | Poll the provider to advance a pending session. |
| `GET /api/sessions/[id]/evidence/[evidenceId]` | Reserved for session evidence images. Currently returns 404. Text evidence is in the session response. |

</details>

### Development checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

The tests use isolated fixtures for trip parsing, provider responses, signed checkout offers and reconciliation. Run `npm start` to serve the production build. The [original hackathon brief](PRD.md) documents the early prototype.
