# hidn.

Use Node.js 22.18 or later. Run `npm ci` and `npm run dev`, then open [hidn.](http://localhost:3000/).

- **Flights** — Describe your trip or paste a public flight results link. Add one-way legs and set date flexibility per leg. **Try the demo** opens the London → San Francisco → Sydney itinerary with a week in San Francisco. Hover, focus, or click a fare total to compare it with the other totals for that leg.
- **Checkout Studio** — Open [/studio](http://localhost:3000/studio). **Try the sample checkout** and **Review the sample in 3D** for the replay and price-mismatch cases. **Open agent sandbox** uses an H browser session to read the sandbox cart, apply an approved removal, and check the result in a fresh browser. Configure the sandbox before running that flow.

Typed searches use Skiplagged’s public flight search. With `HAI_API_KEY` set, they also check Google Flights, Skyscanner, KAYAK, and other sites selected for the departure market. A pasted link uses its own public results. Date flexibility samples up to five dates per leg, and fares include source quotes and any available captures.

Copy `.env.example` to `.env.local` for server settings. The sample flows and standard live flight quotes work without credentials. For H checkout, set `HAI_API_KEY` and a browser-reachable HTTPS `SANDBOX_URL`. See [server configuration](src/lib/server/ENV.md) and the [PRD](PRD.md) for details.

Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` before integration.
