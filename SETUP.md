# muse setup

One project: React + TanStack Router/Query in the browser, a Hono Worker under `/api`, Better Auth, D1 through Drizzle.

You need Node 22 or newer and a Cloudflare account.

## 1. Create the project

```bash
mkdir muse && cd muse && git init
npm init -y && npm pkg set type=module
npm pkg set scripts.dev="vite" scripts.build="vite build" scripts.preview="vite preview"
npm pkg set scripts.types="wrangler types" scripts.typecheck="wrangler types && vite build && tsc --noEmit"
npm pkg set scripts.deploy="vite build && wrangler deploy"
npm pkg set scripts.db:generate="drizzle-kit generate"
npm pkg set scripts.db:local="wrangler d1 migrations apply muse --local"
npm pkg set scripts.db:remote="wrangler d1 migrations apply muse --remote"

npm i react react-dom @tanstack/react-router @tanstack/react-query hono @hono/zod-validator zod better-auth drizzle-orm youtubei.js @base-ui/react motion @phosphor-icons/react @fontsource-variable/newsreader @fontsource-variable/figtree
npm i -D vite @vitejs/plugin-react @cloudflare/vite-plugin@^1 wrangler typescript @tanstack/router-plugin tailwindcss @tailwindcss/vite drizzle-kit @types/react @types/react-dom

mkdir -p src/routes worker/db
```

Keep `@cloudflare/vite-plugin` on version 1. Version 2 no longer reads `wrangler.jsonc`.

## 2. Create these files

`vite.config.ts`
```ts
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tanstackRouter({ target: "react", autoCodeSplitting: true }), react(), tailwindcss(), cloudflare()],
});
```

`wrangler.jsonc`
```jsonc
{
  "name": "muse",
  "main": "worker/index.ts",
  "compatibility_date": "2026-12-01",
  "compatibility_flags": ["nodejs_compat"],
  "assets": { "not_found_handling": "single-page-application", "run_worker_first": ["/api/*"] },
  "d1_databases": [
    { "binding": "DB", "database_name": "muse", "database_id": "00000000-0000-0000-0000-000000000000", "migrations_dir": "drizzle" }
  ]
}
```

`tsconfig.json`
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["vite/client"]
  },
  "include": ["src", "worker", "worker-configuration.d.ts"]
}
```

`.gitignore`
```
node_modules
dist
.wrangler
.dev.vars
```

`.dev.vars` (replace the secret with the output of `openssl rand -base64 32`)
```
BETTER_AUTH_SECRET=replace-me-with-a-long-random-string
BETTER_AUTH_URL=http://localhost:5173
```

`index.html`
```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>muse</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

`src/styles.css`
```css
@import "tailwindcss";
```

`src/main.tsx`
```tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { createRoot } from "react-dom/client";
import { routeTree } from "./routeTree.gen";
import "./styles.css";

const router = createRouter({ routeTree });
const queryClient = new QueryClient();

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
```

`src/routes/__root.tsx`
```tsx
import { createRootRoute, Outlet } from "@tanstack/react-router";

export const Route = createRootRoute({ component: () => <Outlet /> });
```

`src/routes/index.tsx`
```tsx
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({ component: () => <h1>muse</h1> });
```

`worker/auth.ts`
```ts
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/auth-schema";

export const createAuth = (env: Env) =>
  betterAuth({
    database: drizzleAdapter(drizzle(env.DB), { provider: "sqlite", schema }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    emailAndPassword: { enabled: true },
  });
```

`auth.cli.ts` (only used to generate the auth tables)
```ts
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

export const auth = betterAuth({
  database: drizzleAdapter({}, { provider: "sqlite" }),
  emailAndPassword: { enabled: true },
});
```

`worker/index.ts`
```ts
import { Hono } from "hono";
import { Innertube } from "youtubei.js/cf-worker";
import { createAuth } from "./auth";

const app = new Hono<{ Bindings: Env }>().basePath("/api");

app.on(["GET", "POST"], "/auth/*", (c) => createAuth(c.env).handler(c.req.raw));

app.get("/search", async (c) => {
  try {
    const yt = await Innertube.create({ retrieve_player: false });
    const result = await yt.search(c.req.query("q") ?? "lofi", { type: "video" });
    return c.json({ count: result.videos.length });
  } catch (error) {
    return c.json({ error: String(error) }, 502);
  }
});

export default app;
```

`drizzle.config.ts`
```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({ dialect: "sqlite", schema: "./worker/db/*.ts", out: "./drizzle" });
```

`CLAUDE.md` (so Claude Code reads the same rules as other agents)
```
@AGENTS.md
```

Then copy `AGENTS.md` and `DESIGN.md` into the project root.

## 3. Database and first run

```bash
npx auth@latest generate --config auth.cli.ts --output worker/db/auth-schema.ts -y
npm run db:generate
npm run db:local
npm run types
npm run dev
```

Open http://localhost:5173, then http://localhost:5173/api/search?q=lofi. You should see a `count` above 0.

## 4. Agent skills

The commands below install for Claude Code and Codex. Change the `-a` values for other agents. Read each `SKILL.md` before using it, since skills run with your agent's permissions.

```bash
npx skills add cloudflare/skills --skill cloudflare wrangler workers-best-practices durable-objects -a claude-code codex -y
npx skills add better-auth/skills --skill better-auth-best-practices create-auth email-and-password-best-practices better-auth-security-best-practices -a claude-code codex -y
npx skills add anthropics/skills --skill frontend-design -a claude-code codex -y
npx skills add pbakaus/impeccable --skill impeccable -a claude-code codex -y
npx skills add funboy322/avoid-ai-design -a claude-code codex -y
npx skills add vercel-labs/agent-skills --skill web-design-guidelines -a claude-code codex -y
```

`durable-objects` is for rooms, later on.

## 5. Deploy, and test search on day one

```bash
npx wrangler login
npx wrangler d1 create muse          # paste the database_id into wrangler.jsonc
npm run db:remote
npm run deploy                       # note the URL it prints
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put BETTER_AUTH_URL   # the URL from the deploy
```

Then open `/api/search?q=lofi` on the live URL. YouTube can block requests from cloud servers, so find out now rather than after building the UI.

## Passwords and the free plan

Password hashing is deliberately slow. It took about 60 ms of CPU in my test environment, and the Workers Free plan allows 10 ms per request. Local development doesn't enforce the limit, so sign-up can work on your machine and fail once deployed. Pick one:

- **Workers Paid:** keep email and password as written.
- **Free plan:** use Google sign-in. In both auth files, replace `emailAndPassword` with `socialProviders`. In `worker/auth.ts`:

```ts
socialProviders: { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } },
```

Add both values to `.dev.vars` and with `wrangler secret put`. In Google Cloud, set the redirect URI to `<your URL>/api/auth/callback/google`.

## First prompt for your agent

> Read AGENTS.md and DESIGN.md. Build milestone 1 only: the app shell and sign-in. Show me screenshots at desktop and phone width in light and dark, then stop.
