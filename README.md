# muse

A web UI for YouTube with its own accounts, search, persistent playback, playlists, likes, history, friends, and synced watch rooms.

## Stack

- **Frontend:** React, TanStack Router, TanStack Query, Tailwind CSS v4, Base UI, Motion
- **Backend:** Hono on Cloudflare Workers (with Durable Objects for watch rooms)
- **Data & Auth:** Cloudflare D1, Drizzle ORM, Better Auth
- **YouTube:** `youtubei.js` (server-side) and the official YouTube IFrame Player

## Local Development

Requires Node.js >= 22.

```bash
npm install
```

Create a `.dev.vars` file in the project root:

```env
BETTER_AUTH_SECRET=your-secret
BETTER_AUTH_URL=http://localhost:5173
```

Apply local database migrations and start the dev server:

```bash
npm run db:local
npm run dev
```

## Scripts

- `npm run dev` — run the local app and Worker API
- `npm run typecheck` — generate Worker types, build, and typecheck
- `npm run db:generate` — generate Drizzle migrations after schema changes
- `npm run db:local` — apply migrations to the local D1 database
- `npm run deploy` — build and deploy to Cloudflare Workers

## Project Structure

- `src/routes/` — TanStack Router file routes
- `src/components/` — Domain-grouped React components (`ui`, `layout`, `home`, `video`, `player`, `rooms`, `friends`, `search`, `playlists`, `settings`)
- `src/lib/` — Domain-grouped client APIs, hooks, and stores (`auth`, `player`, `rooms`, `friends`, `search`, `library`)
- `worker/` — Hono API handlers, `Room` Durable Object, `worker/db/` schemas, and `worker/youtube/` InnerTube adapter
- `scripts/auth.cli.ts` — Better Auth CLI config (`npx auth@latest generate --config scripts/auth.cli.ts --output worker/db/auth-schema.ts`)
- `drizzle/` — D1 SQL migration history (do not edit by hand)
- `docs/specs/` & `docs/archive/` — Active design specs and archived historical plans/specs
