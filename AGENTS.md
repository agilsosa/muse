# muse

A web UI for YouTube with its own accounts, search, playlists, likes and dislikes. Later: watch rooms with chat and small games.

## Stack
- Browser: React, TanStack Router (file routes in `src/routes`), TanStack Query, Tailwind v4, Base UI, `motion`, Phosphor icons
- Server: Hono in `worker/`, all routes under `/api`
- Auth: Better Auth. Data: D1 with Drizzle. YouTube: `youtubei.js/cf-worker`
- One Cloudflare Worker serves both the built app and the API
- TypeScript strict, npm

## Commands
- `npm run dev` local app and API
- `npm run typecheck` must pass before you say a task is done
- `npm run db:generate` then `npm run db:local` after a schema change
- Deploy: commit and push to `main` (auto-deploys to Cloudflare Workers) — only when the user asks; do not run `npm run deploy` manually unless asked

## Rules
- The browser never calls YouTube's InnerTube. Only the Worker does.
- Only `worker/youtube/` imports `youtubei.js`. It returns our own small types (`Video`, `Channel`), so a YouTube change breaks one folder.
- Play video with the official YouTube IFrame player. Never proxy or download streams. Never hide the player or draw over it.
- Validate all input with Zod. Every query for user data filters by the session's user id.
- Server data lives in TanStack Query, not in `useState` or effects.
- Secrets go in `.dev.vars` locally and `wrangler secret` in production.
- Generated files are not edited by hand: `routeTree.gen.ts`, `worker-configuration.d.ts`, `worker/db/auth-schema.ts`, `drizzle/`.
- Do not upgrade `@cloudflare/vite-plugin` past version 1 without migrating the config.
- Ask before adding a dependency.

## Data
- Better Auth owns users and sessions.
- `playlist` (id, userId, name, color, createdAt)
- `playlist_item` (playlistId, videoId, position, title, channel, thumbnail, duration)
- `reaction` (userId, videoId, value 1 or -1), one per user and video
- Likes and playlists live in muse. They do not sync to YouTube.

## InnerTube notes
- It is unofficial and changes without notice. Handle missing fields.
- Create one client per Worker isolate and reuse it.
- Cache search results for a few minutes.
- On failure, return a clear error that the UI can show with a retry.

## Milestones, one at a time
1. App shell (sidebar, main panel, video dock) and sign-in
2. Search
3. Playback in the dock, which keeps playing across page changes
4. Playlists
5. Like, dislike and the Liked page
6. Rooms (Durable Objects with WebSockets). Plan first, do not start unasked.

## Skills
- Cloudflare work: `cloudflare`, `wrangler`, `workers-best-practices`, `durable-objects`
- Auth: the Better Auth skills
- UI: read `DESIGN.md` first. It wins over any skill. Then `frontend-design` to build, `impeccable` to polish, `avoid-ai-design` and `web-design-guidelines` to review.

## Done means
Typecheck passes, the feature was tried in a browser, and it has loading, empty and error states.
