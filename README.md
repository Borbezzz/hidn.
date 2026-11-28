# hidn.

See [PRD.md](PRD.md) for workstream ownership, shared contracts, and demo acceptance.

Use Node.js 22.18 or later. Run `npm ci` and then `npm run dev`. Open [the scene preview](http://localhost:3000/scene-preview) once the scene branch is merged. The preview reads the sample cart locally. The home and checkout routes belong to the UI workstream.

Use `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` before integration. Copy `.env.example` to `.env.local` for server settings. Keep provider credentials in the ignored local file and use replay for local development.

For the H adapter, keep `HAI_API_KEY` on the server. Create an interactive `h/web-surfer-flash` session with `idle_timeout_s`, persist its ID, and send the approved change to that same browser session. Read new answers by event cursor and validate the typed output. For the sandbox verifier, try a fresh text-mode session against a short-lived, read-only URL for the same cart. Withhold the projected total and check cart identity as well as the price. [H quickstart](https://hub.hcompany.ai/agents-api/quickstart) · [Interactive sessions](https://hub.hcompany.ai/agents-api/observe-and-steer#hold-an-interactive-conversation) · [Cloud browser](https://hub.hcompany.ai/agents-api/browser/configuration)
