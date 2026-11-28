# hidn.

Use Node.js 22.18 or later. Run `npm ci` and `npm run dev`, then open [hidn.](http://localhost:3000/).

The flight input opens with a London → San Francisco → Sydney itinerary. Select **Review trip** and **Search fares** to see the sample prices, or replace the text with your own trip or a public flight results link. Add one-way legs and date flexibility in the trip review.

Compare fare totals using the stack heights and price differences. The sample shows three illustrated checkouts per leg, plus recorded Google Flights and Skiplagged quotes. The recorded fares keep their original totals and have five removable demo estimates for the requested add-ons. Open a layer to see its screenshot, source quote, or demo estimate.

On an eligible cheapest quote, **Prepare live checkout** opens the airline in a guest browser and attempts the requested add-ons. If the airline presents an itemized summary, real additions and removals are applied there and read back before the stack updates. A continuation link is shown only if a fresh browser can reopen the same selection. The browser stops at passenger details, sign-in, reservation, or payment. This feature needs both `HAI_API_KEY` and `SESSION_SIGNING_SECRET`.

Typed searches use Skiplagged’s public flight search. With `HAI_API_KEY` set on the server, they also check Google Flights, Skyscanner, KAYAK, and other sites selected for the departure market. The app uses H’s reported spare capacity up to ten browser sessions per search and queues requests at the provider. A pasted link uses its own public results and requires the H key. Date flexibility samples up to five dates per leg, and fares include source quotes and any available captures.

Copy `.env.example` to `.env.local` for [server configuration](src/lib/server/ENV.md). The sample itinerary and standard live flight quotes work without credentials.

Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` before integration.
