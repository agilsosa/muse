# muse

A web UI for YouTube with its own accounts, search, persistent playback, playlists, likes, history, friends, and watch rooms.

## Stack & Structure
- Browser: React, TanStack Router (`src/routes/`), TanStack Query, Tailwind v4, Base UI, `motion`, Phosphor icons
- Feature folders: `src/components/{ui,layout,home,video,player,rooms,friends,search,playlists,settings}` and `src/lib/{auth,player,rooms,friends,search,library}` (+ shared `api.ts`, `preferences.ts`)
- Server: Hono in `worker/` under `/api`; schemas consolidated in `worker/db/` (`schema.ts`, `auth-schema.ts`, `friends-schema.ts`, `room-schema.ts`)
- Auth: Better Auth (passkey-first, D1 via Drizzle, CLI config in `scripts/auth.cli.ts`). YouTube: `youtubei.js/cf-worker`
- Docs: `DESIGN.md` (active UI contract), `docs/specs/` (active specs), `docs/archive/` (completed plans/specs)
- One Cloudflare Worker serves both the built app and the API. TypeScript strict, npm.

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
- Better Auth owns users, sessions, passkeys, and 2FA (`worker/db/auth-schema.ts`).
- App tables in `worker/db/schema.ts`: playlists/items, `liked_video`, `watch_history`, `recent_search`, `subscription`, friends/presence/room requests, auth recovery/enrollment, `youtube_cache`, `recommendation_reset`.
- Likes, history, subscriptions, and playlists live in muse; they do not sync to YouTube.

## InnerTube notes
- It is unofficial and changes without notice. Handle missing fields.
- Create one client per Worker isolate and reuse it (`worker/youtube/client.ts`).
- Cache search results for a few minutes (edge cache + D1 `youtube_cache`).
- On failure, return a clear error that the UI can show with a retry.

## Skills & Precedence
- **UI:** Read `DESIGN.md` first — it overrides every UI skill. Then `frontend-design` to build, `impeccable` to polish, and `avoid-ai-design` + `web-design-guidelines` to review.
- **Auth:** `better-auth-best-practices` for config/plugins, `better-auth-security-best-practices` for hardening, `email-and-password-best-practices` for fallback password flows.
- **Cloudflare:** `cloudflare`, `wrangler`, `workers-best-practices`, `durable-objects`.

## Done means
Typecheck passes, the feature was tried in a browser, and it has loading, empty and error states.
