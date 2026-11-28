# hidn.

Use Node.js 22.18 or later. Run `npm ci` and `npm run dev`, then open [hidn.](http://localhost:3000/).

The flight input opens with a London → San Francisco → Sydney itinerary. Select **Review trip** and **Search fares** to see the sample prices, or replace the text with your own trip or a public flight results link. Add one-way legs and date flexibility in the trip review.

Hover, focus, or click a fare total to compare the options for that leg. Select an optional charge to see its evidence and remove it from the plan.

Typed searches use Skiplagged’s public flight search. With `HAI_API_KEY` set on the server, they also check Google Flights, Skyscanner, KAYAK, and other sites selected for the departure market. The app uses H’s reported spare capacity up to ten browser sessions per search and queues requests at the provider. A pasted link uses its own public results and requires the H key. Date flexibility samples up to five dates per leg, and fares include source quotes and any available captures.

Copy `.env.example` to `.env.local` for [server configuration](src/lib/server/ENV.md). The sample itinerary and standard live flight quotes work without credentials.

Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` before integration.
