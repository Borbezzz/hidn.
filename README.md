# hidn.

See [PRD.md](PRD.md) for workstream ownership, shared contracts, and demo acceptance.

Use Node.js 22.18 or later. Run `npm ci` and then `npm run dev`. Open [the scene preview](http://localhost:3000/scene-preview) once the scene branch is merged. The preview reads the sample cart locally. The home and checkout routes belong to the UI workstream.

Use `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` before integration. Copy `.env.example` to `.env.local` for server settings. Keep provider credentials in the ignored local file and use replay for local development.

For the H adapter, `HAI_API_KEY` stays on the server. Start with `h/web-surfer-flash` on the H Agents API. Create a session, persist its ID, poll status from short requests, and validate its typed output. Prove cart continuity on the sandbox before using interactive turns or a separate read-only task for verification. [H quickstart](https://hub.hcompany.ai/agents-api/quickstart) · [Cloud browser](https://hub.hcompany.ai/agents-api/browser/configuration)
