# Search Filters, Watch History, and Server Recent Searches Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add URL-driven search filters, server-side watch history and resume with a History page, and server-side recent searches for signed-in users, keeping local behavior for guests.

**Architecture:** Search filters are validated in the Worker, mapped to `youtubei.js` `SearchFilters`, included in the feed cache key, and stored as non-default URL params on the client. New D1 tables `watch_history` and `recent_search` back Hono routes scoped by session user id; the dock writes progress to the server when signed in, and History/Home/recent searches read through TanStack Query. Guests keep `localStorage` for watch progress and recent searches.

**Tech Stack:** Hono + Zod + Drizzle/D1 in `worker/`, React + TanStack Router/Query + Tailwind v4 + Base UI in `src/`, Playwright throwaway scripts in `/tmp/opencode/shots`.

**Spec:** `docs/superpowers/specs/2026-12-16-filters-history-design.md`

## Global Constraints

- `npm run typecheck` must pass before any task is called done (`wrangler types && vite build && tsc --noEmit`).
- No new dependencies.
- Only `worker/youtube/` imports `youtubei.js`.
- Validate every Worker input with Zod; every user-data query filters by the session user id.
- `DESIGN.md`: Newsreader italic for page titles only; sentence case; visible focus rings; 150-250ms transitions; no shadows; no raw hex in components.
- Client server data lives in TanStack Query, never in `useState` + effects.
- Generated files are not hand-edited: `routeTree.gen.ts`, `worker-configuration.d.ts`, `worker/db/auth-schema.ts`, `drizzle/`.
- Schema changes: `npm run db:generate` then `npm run db:local`.
- Dev server: `nohup npm run dev > /tmp/opencode/dev.log 2>&1 &`, then `curl -s -o /dev/null -w "%{http_code}" http://localhost:5173` must print 200.
- Tests are throwaway Playwright scripts in `/tmp/opencode/shots` using `node:assert/strict`; that directory has its own `package.json` with `playwright` installed. Headless Chromium needs `chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] })` for playback tests.
- Local account for scripts: `ava@example.com` / `correct-horse`. Never delete it.
- Commit once per task, message in the style `feat: ...` or `fix: ...`.

## Review Focus

1. Invalid or duplicate filter values in the URL normalize to defaults before any request; filter sets never leak into another cache entry.
2. Changing a filter while an older page request is still in flight shows only results for the current filter set.
3. Progress writes with a zero/negative/over-24h duration or a position past the duration never corrupt a row; position clamps to `0..durationSeconds`.
4. A guest's local snapshot stays local; after sign-out no account progress remains in `localStorage`, and the history and recent-search query caches are gone.
5. Canceling Clear history keeps rows; a failed remove/clear shows an inline error and leaves the list; a `DELETE` from another browser reflects after refetch.
6. A new search term keeps active filters, and filter changes replace the history entry so Back leaves results.

## File Structure

- `worker/youtube/types.ts` — shared `SearchFilters` and filter value types.
- `worker/youtube/search.ts` — filter mapping, cache key, filtered feed creation/paging.
- `worker/index.ts` — Zod-validated filter query params on `/api/search`; mounts history and recent-search routes.
- `worker/db/schema.ts` — `watchHistory` and `recentSearch` tables.
- `worker/history.ts` — `/api/history` CRUD, user-scoped.
- `worker/recent-searches.ts` — `/api/recent-searches` list/add/clear, user-scoped.
- `src/lib/search-filters.ts` — filter types/defaults, URL parsing/formatting, labels.
- `src/lib/search.ts` — filtered search fetch.
- `src/components/search-filters.tsx` — inline filter bar with selects and Features popover.
- `src/lib/history.ts` — history types, queries, server progress writes, delete/clear.
- `src/lib/recent-searches.ts` — guest local helpers plus server recent-search calls.
- `src/components/player-dock.tsx` — guest local or signed-in server progress saves.
- `src/components/app-shell.tsx` — History sidebar link, sign-out cleanup.
- `src/routes/search.tsx` — filter URL state, filter bar, recent-search server/local selection.
- `src/routes/history.tsx` — History page with confirm dialog and row actions.
- `src/routes/index.tsx` — Continue watching from server history when signed in.
- `src/lib/watch-progress.ts` — export `clearWatchProgress()`.

---

### Task 1: Worker search filters and cache key

**Files:**
- Modify: `worker/youtube/types.ts`
- Modify: `worker/youtube/search.ts`
- Modify: `worker/index.ts`
- Test: `/tmp/opencode/shots/api-search-filters.mjs` (throwaway)

**Interfaces:**
- Produces:
  - `SearchTypeFilter = "all" | "video" | "channel"`
  - `SearchDateFilter = "any" | "today" | "week" | "month" | "year"`
  - `SearchDurationFilter = "any" | "short" | "medium" | "long"`
  - `SearchSortFilter = "relevance" | "popularity"`
  - `SearchFeature = "hd" | "4k" | "hdr" | "subtitles" | "live" | "cc" | "3d" | "360" | "vr180" | "location" | "purchased"`
  - `SearchFilters = { type: SearchTypeFilter; date: SearchDateFilter; duration: SearchDurationFilter; sort: SearchSortFilter; features: SearchFeature[] }`
  - `searchPage(query: string, offset: number, filters: SearchFilters): Promise<SearchPage>`

- [ ] **Step 1: Write the failing API test**

Create `/tmp/opencode/shots/api-search-filters.mjs`:

```js
import assert from "node:assert/strict";

const base = "http://localhost:5173/api/search";
const ok = await fetch(`${base}?q=PewDiePie&type=channel&date=week&duration=long&sort=popularity&features=hd,cc`);
assert.equal(ok.status, 200);
const byChannel = await ok.json();
assert.ok(byChannel.channels.length > 0, "channel filter returns channels");
assert.equal(byChannel.videos.length, 0, "channel filter returns no videos");

const videoOnly = await (await fetch(`${base}?q=PewDiePie&type=video`)).json();
assert.equal(videoOnly.channels.length, 0, "video filter hides channels");
assert.ok(videoOnly.videos.length > 0, "video filter returns videos");

const dup = await fetch(`${base}?q=lofi&features=cc,hd&features=cc`);
assert.equal(dup.status, 200, "duplicate feature query values are tolerated");

for (const bad of ["features=nope", "date=decade", "duration=eternal", "sort=random", "type=playlist"]) {
  const res = await fetch(`${base}?q=lofi&${bad}`);
  assert.equal(res.status, 400, `rejects ${bad}`);
}

console.log("search filters api ok");
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd /tmp/opencode/shots && node api-search-filters.mjs`
Expected: FAIL (current API ignores filters; channel type does not restrict results / invalid filters return 200).

- [ ] **Step 3: Add filter types and Worker mapping/validation**

In `worker/youtube/types.ts`, add the five types and `SearchFilters` exactly as in Interfaces.

In `worker/youtube/search.ts`:
- Export `toYouTubeFilters(filters: SearchFilters)` returning a `youtubei.js` `SearchFilters` object:
  - `type` passes through (`all` is accepted by the library; alternatively omit only if the installed type rejects it).
  - `date`: `any` omitted; otherwise maps to `upload_date`.
  - `duration`: `any` omitted; `short` -> `under_three_mins`, `medium` -> `three_to_twenty_mins`, `long` -> `over_twenty_mins`.
  - `sort` maps to `prioritize` (`relevance` or `popularity`).
  - `features`: map `cc` -> `creative_commons`, every other value unchanged.
- Change cache key to include the canonical filter string: sorted/deduped features plus type/date/duration/sort, separated from the lowercased query by `\n`.
- Build the feed with `(await getClient()).search(query, toYouTubeFilters(filters))`.
- Keep continuations on the filtered feed. Return channels only when `offset === 0 && filters.type !== "video"` (and in practice the library returns none for `video`); for `type=channel`, videos stay from the feed (expected empty).

In `worker/index.ts`:
- Extend `searchSchema`: `type`, `date`, `duration`, `sort` as Zod enums with defaults `all`, `any`, `any`, `relevance`; `features` parsed from s comma-separated string, trimmed, deduped, sorted, and validated as an array of the allowed feature enum values. Missing/empty `features` gives `[]`.
- Keep the existing 400 message style for invalid filter values (it can stay the same readable search error).
- Pass the parsed filters as the third argument to `searchPage`.

- [ ] **Step 4: Run the test and typecheck**

Run: `cd /tmp/opencode/shots && node api-search-filters.mjs`
Expected: `search filters api ok`
Run: `cd /home/agil/Projects/muse && npm run typecheck 2>&1 | grep "error TS"`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add worker/youtube/types.ts worker/youtube/search.ts worker/index.ts
git commit -m "feat: add search filters to worker search"
```

---

### Task 2: Search filter state and UI

**Files:**
- Create: `src/lib/search-filters.ts`
- Create: `src/components/search-filters.tsx`
- Modify: `src/lib/search.ts`
- Modify: `src/routes/search.tsx`
- Test: `/tmp/opencode/shots/search-filters-ui.mjs` (throwaway)

**Interfaces:**
- Consumes: `SearchFilters` and filter value types from Task 1 (`worker/youtube/types.ts`).
- Produces:
  - `defaultSearchFilters: SearchFilters`
  - `SearchRouteSearch = { q: string; type?: Exclude<SearchTypeFilter, "all">; date?: Exclude<SearchDateFilter, "any">; duration?: Exclude<SearchDurationFilter, "any">; sort?: Exclude<SearchSortFilter, "relevance">; features?: string }` (features is sorted comma-separated when non-empty)
  - `parseSearchRoute(search: Record<string, unknown>): SearchRouteSearch` (drops invalid values, normalizes features: sorted/deduped/valid)
  - `toSearchFilters(search: SearchRouteSearch): SearchFilters`
  - `fromSearchFilters(filters: SearchFilters): Omit<SearchRouteSearch, "q">` (returns only non-default keys)
  - `isSearchFilterActive(filters: SearchFilters): boolean`
  - `searchFeatureLabels: Record<SearchFeature, string>` with `cc: "Creative Commons"` and sentence-case labels (`HD`, `4K`, `HDR`, `Subtitles`, `Live`, `3D`, `360°`, `VR180`, `Location`, `Purchased`)
  - `fetchSearch(query: string, offset: number, filters: SearchFilters, signal: AbortSignal): Promise<SearchPage>`
  - `SearchFiltersBar({ value, onChange }: { value: SearchFilters; onChange: (next: SearchFilters) => void })`

- [ ] **Step 1: Write the failing browser test**

Create `/tmp/opencode/shots/search-filters-ui.mjs`:

```js
import assert from "node:assert/strict";
import { chromium } from "playwright";

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const requests = [];
p.on("request", (r) => { if (r.url().includes("/api/search?")) requests.push(r.url()); });
await p.goto("http://localhost:5173/search?q=PewDiePie&type=video&date=week&duration=short&sort=popularity&features=hd,cc");
await p.getByRole("button", { name: /^Play / }).first().waitFor();
assert.match(requests.at(-1), /type=video/, "type in request");
assert.match(requests.at(-1), /date=week/, "date in request");
assert.match(requests.at(-1), /duration=short/, "duration in request");
assert.match(requests.at(-1), /sort=popularity/, "sort in request");
assert.match(requests.at(-1), /features=cc%2Chd|features=hd%2Ccc/, "features in request");
assert.equal(await p.getByRole("list", { name: "Search channels" }).count(), 0, "video type hides channels");

await p.getByLabel("Date").selectOption("month");
await p.waitForTimeout(400);
assert.match(p.url(), /date=month/);
assert.doesNotMatch(p.url(), /date=week/);

await p.getByRole("combobox", { name: "Search videos" }).fill("lofi");
await p.keyboard.press("Enter");
await p.waitForURL(/q=lofi/);
assert.match(p.url(), /type=video/);
assert.match(p.url(), /date=month/);
assert.match(p.url(), /sort=popularity/);
assert.match(p.url(), /features=/, "new search keeps filters");

await p.getByRole("button", { name: "Clear filters" }).click();
await p.waitForTimeout(400);
assert.equal(p.url().includes("type="), false);
assert.equal(p.url().includes("features="), false);

await p.goto("http://localhost:5173/search?q=lofi&bogus=1&date=decade&features=nope");
await p.getByRole("button", { name: /^Play / }).first().waitFor();
assert.equal(p.url().includes("bogus"), false, "invalid params dropped");

await p.getByRole("button", { name: /Features/ }).click();
await p.getByRole("checkbox", { name: "Creative Commons" }).check();
await p.getByRole("checkbox", { name: "HD" }).check();
await p.keyboard.press("Escape");
await p.waitForTimeout(300);
assert.match(p.url(), /features=/);
await b.close();
console.log("search filters ui ok");
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd /tmp/opencode/shots && node search-filters-ui.mjs`
Expected: FAIL (no filter bar, URL validation missing).

- [ ] **Step 3: Implement filter helpers and fetch**

Create `src/lib/search-filters.ts` with defaults, labels, and the four pure helpers. Invalid values are omitted; `features` parsing accepts comma-separated strings, trims, drops unknown values, dedupes, sorts, and joins with `,`. `fromSearchFilters` omits defaults and empty features.

Update `src/lib/search.ts`: `fetchSearch` takes `filters` and appends `type`, `date`, `duration`, `sort`, and `features` (sorted joined) to the query string.

- [ ] **Step 4: Build the filter bar and wire the search route**

Create `src/components/search-filters.tsx`:
- Four labelled native `<select>` controls, styled like the dock's speed select: `Type` (`All`, `Videos`, `Channels`), `Date` (`Any time`, `Today`, `This week`, `This month`, `This year`), `Duration` (`Any length`, `Under 3 min`, `3–20 min`, `Over 20 min`), `Sort` (`Relevance`, `Popularity`). Accessible names match the labels (`getByLabel("Date")`).
- `Features` button using Base UI `Popover` (`@base-ui/react/popover`) with checkbox items for every `SearchFeature` using `searchFeatureLabels` and native/Base UI checkboxes. Button text includes active count when > 0 (still exposes accessible name matching `/Features/`). Close control/Done button. Escape closes.
- `Clear filters` button appears only when `isSearchFilterActive(filters)`.

Update `src/routes/search.tsx`:
- `validateSearch` returns `parseSearchRoute(search)`.
- Derive `filters = toSearchFilters(search)`.
- Query key includes the filter set: `["search", q, filters]`; query function passes `filters`.
- Show `SearchFiltersBar` only when `q`, directly below the search field container and above results; on 1440px it sits within `max-w-3xl`. On narrow screens wrap or horizontally scroll; controls keep focus rings.
- Filter change uses `navigate({ search: { q, ...fromSearchFilters(next) }, replace: true })`. New search submit uses `navigate({ search: { q: clean, ...fromSearchFilters(filters) } })`, preserving filters.
- Recent-search submission/clear stays wired to the existing local functions for now; Task 5 replaces them with server-aware versions.

- [ ] **Step 5: Run the test and typecheck**

Run: `cd /tmp/opencode/shots && node search-filters-ui.mjs`
Expected: `search filters ui ok`
Run: `cd /home/agil/Projects/muse && npm run typecheck 2>&1 | grep "error TS"`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add src/lib/search-filters.ts src/lib/search.ts src/components/search-filters.tsx src/routes/search.tsx
git commit -m "feat: add search filter bar and URL state"
```

---

### Task 3: Database schema and history API

**Files:**
- Modify: `worker/db/schema.ts`
- Create: `worker/history.ts`
- Modify: `worker/index.ts`
- Generated: `drizzle/` migration via `npm run db:generate`, applied with `npm run db:local`
- Test: `/tmp/opencode/shots/api-history.mjs` (throwaway)

**Interfaces:**
- Produces:
  - Drizzle tables `watchHistory` (`watch_history`) and `recentSearch` (`recent_search`) in `worker/db/schema.ts`.
  - Hono router `history` exported from `worker/history.ts`, mounted at `/api/history`.
  - Endpoints: `GET /api/history?limit=&offset=`, `PUT /api/history/:videoId`, `DELETE /api/history/:videoId`, `DELETE /api/history`.
  - JSON item shape: `{ videoId, title, channel, channelId, thumbnail, duration, positionSeconds, durationSeconds, updatedAt }` with `updatedAt` as milliseconds number. `GET` returns `{ items, nextOffset }`.

- [ ] **Step 1: Write the failing API test**

Create `/tmp/opencode/shots/api-history.mjs`:

```js
import assert from "node:assert/strict";
import { request } from "playwright";

const base = "http://localhost:5173";
const anon = await request.newContext({ baseURL: base });
assert.equal((await anon.get("/api/history")).status(), 401);

const ctx = await request.newContext({ baseURL: base });
const login = await ctx.post("/api/auth/sign-in/email", {
  data: { email: "ava@example.com", password: "correct-horse" },
});
assert.equal(login.status(), 200, "signed in");
const videoId = "abc123XYZ_-";
const body = {
  title: "History test",
  channel: "Test channel",
  channelId: "UC1234567890",
  thumbnail: "https://i.ytimg.com/vi/abc123XYZ_-/hq720.jpg",
  duration: "3:00",
  positionSeconds: 45.5,
  durationSeconds: 180,
};

assert.equal((await ctx.delete(`/api/history/${videoId}`)).status(), 204);
assert.equal((await ctx.put(`/api/history/${videoId}`, { data: { ...body, positionSeconds: 0 } })).status(), 400);
assert.equal((await ctx.put(`/api/history/${videoId}`, { data: { ...body, durationSeconds: 0 } })).status(), 400);
assert.equal((await ctx.put(`/api/history/${videoId}`, { data: { ...body, durationSeconds: 90000 } })).status(), 400);
assert.equal((await ctx.put(`/api/history/${videoId}`, { data: { ...body, positionSeconds: 999 } })).status(), 204);

let page = await (await ctx.get("/api/history?limit=1")).json();
assert.equal(page.items[0].videoId, videoId);
assert.equal(page.items[0].positionSeconds, 180, "position clamps to duration");

assert.equal((await ctx.put(`/api/history/${videoId}`, { data: { ...body, positionSeconds: 20 } })).status(), 204);
page = await (await ctx.get("/api/history?limit=30")).json();
assert.equal(page.items[0].positionSeconds, 20, "upsert updates position");
assert.equal(page.items.filter((item) => item.videoId === videoId).length, 1, "one row per video");

assert.equal((await ctx.delete(`/api/history/${videoId}`)).status(), 204);
page = await (await ctx.get("/api/history?limit=30")).json();
assert.equal(page.items.some((item) => item.videoId === videoId), false, "row deleted");
assert.equal((await ctx.delete("/api/history")).status(), 204);
page = await (await ctx.get("/api/history?limit=30")).json();
assert.equal(page.items.length, 0, "history cleared");
console.log("history api ok");
await ctx.dispose();
await anon.dispose();
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd /tmp/opencode/shots && node api-history.mjs`
Expected: FAIL (route missing / 404).

- [ ] **Step 3: Add tables and generate migration**

In `worker/db/schema.ts` import `real` from `drizzle-orm/sqlite-core` (alongside existing imports) and add:
- `watchHistory` table `watch_history`:
  - `userId` FK `user.id` cascade, not null
  - `videoId` text not null
  - `title`, `channel` text not null
  - `channelId`, `thumbnail`, `duration` text nullable
  - `positionSeconds` real not null, `durationSeconds` real not null
  - `updatedAt` integer `timestamp_ms` not null
  - primary key `(userId, videoId)` and index `watch_history_user_updated_idx` on `(userId, updatedAt)`
- `recentSearch` table `recent_search`:
  - `userId` FK `user.id` cascade, not null
  - `termKey` text not null
  - `term` text not null
  - `searchedAt` integer `timestamp_ms` not null
  - primary key `(userId, termKey)`

Run `npm run db:generate`, then `npm run db:local`. Do not hand-edit `drizzle/`.

- [ ] **Step 4: Implement `worker/history.ts` and mount it**

Follow `worker/likes.ts` patterns: `type Bindings = { Bindings: Env }`, a local `getUserId(c)` via `createAuth(c.env).api.getSession`, dialect `drizzle(c.env.DB)`.

- `pageSchema`: `limit` int 1..100 default 30, `offset` int >= 0 default 0.
- `videoIdSchema`: `/^[\w-]{11}$/`.
- `putSchema`: `title` trimmed 1..200, `channel` trimmed max 200, `channelId` nullable regex `/^[\w-]{10,64}$/`, `thumbnail` nullable max 500, `duration` nullable max 20, `positionSeconds` finite number >= 0, `durationSeconds` finite number > 0 and <= 86400. Reject `positionSeconds <= 0` with 400 before upsert; clamp to `Math.min(positionSeconds, durationSeconds)`.
- `GET /`: 401 when no session; select all fields, `where(eq(watchHistory.userId, userId))`, `orderBy(desc(watchHistory.updatedAt))`, `limit(limit + 1).offset(offset)`, return first `limit` items mapped to camelCase and `nextOffset` like likes.
- `PUT /:videoId`: 401 when no session; validate id/body; `insert(watchHistory).values({...}).onConflictDoUpdate({ target: [watchHistory.userId, watchHistory.videoId], set: {...} })` setting metadata, position, duration, `updatedAt: new Date()`; return `c.body(null, 204)`.
- `DELETE /:videoId` and `DELETE /`: 401 when no session; delete with `and(eq(userId), eq(videoId))` or `eq(userId)`; return 204.
- Mount `app.route("/history", history)` in `worker/index.ts`.

- [ ] **Step 5: Run the test and typecheck**

Run: `cd /tmp/opencode/shots && node api-history.mjs`
Expected: `history api ok`
Run: `cd /home/agil/Projects/muse && npm run typecheck 2>&1 | grep "error TS"`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add worker/db/schema.ts worker/history.ts worker/index.ts drizzle/
git commit -m "feat: add watch history schema and api"
```

---

### Task 4: Recent searches worker API

**Files:**
- Create: `worker/recent-searches.ts`
- Modify: `worker/index.ts`
- Test: `/tmp/opencode/shots/api-recent-searches.mjs` (throwaway)

**Interfaces:**
- Consumes: `recentSearch` table from Task 3.
- Produces:
  - Hono router `recentSearches` exported from `worker/recent-searches.ts`, mounted at `/api/recent-searches`.
  - `GET /api/recent-searches` -> `{ terms: string[] }`, newest first, max 8.
  - `POST /api/recent-searches` body `{ term: string }` 1..100 chars trimmed -> 204.
  - `DELETE /api/recent-searches` -> 204.

- [ ] **Step 1: Write the failing API test**

Create `/tmp/opencode/shots/api-recent-searches.mjs`:

```js
import assert from "node:assert/strict";
import { request } from "playwright";

const base = "http://localhost:5173";
const anon = await request.newContext({ baseURL: base });
assert.equal((await anon.get("/api/recent-searches")).status(), 401);

const ctx = await request.newContext({ baseURL: base });
assert.equal((await ctx.post("/api/auth/sign-in/email", {
  data: { email: "ava@example.com", password: "correct-horse" },
})).status(), 200);
assert.equal((await ctx.delete("/api/recent-searches")).status(), 204);
assert.equal((await ctx.post("/api/recent-searches", { data: { term: "   " } })).status(), 400);

for (let i = 1; i <= 10; i++) {
  assert.equal((await ctx.post("/api/recent-searches", { data: { term: `Term ${i}` } })).status(), 204);
}
assert.equal((await ctx.post("/api/recent-searches", { data: { term: " term 5 " } })).status(), 204);
let { terms } = await (await ctx.get("/api/recent-searches")).json();
assert.equal(terms.length, 8, "capped at 8");
assert.equal(terms[0], "term 5", "case-insensitive upsert moves to top with new display term");
assert.equal(terms.includes("Term 5"), false, "old casing replaced");
assert.equal(terms.at(-1), "Term 4", "oldest terms trimmed");

assert.equal((await ctx.delete("/api/recent-searches")).status(), 204);
({ terms } = await (await ctx.get("/api/recent-searches")).json());
assert.deepEqual(terms, [], "cleared");
console.log("recent searches api ok");
await ctx.dispose();
await anon.dispose();
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd /tmp/opencode/shots && node api-recent-searches.mjs`
Expected: FAIL (404).

- [ ] **Step 3: Implement `worker/recent-searches.ts` and mount it**

Follow `worker/history.ts` session helper pattern.
- Body schema: `term: z.string().trim().min(1).max(100)`; `termKey = term.toLowerCase()`.
- `GET /`: 401 without session; select `term` from `recentSearch` where `userId`, order by `desc(searchedAt)`, limit 8; return `{ terms }`.
- `POST /`: 401 without session; validate body; `insert(recentSearch).values({ userId, termKey, term, searchedAt: new Date() }).onConflictDoUpdate({ target: [recentSearch.userId, recentSearch.termKey], set: { term, searchedAt: new Date() } })`; then delete rows for this user beyond the newest 8 (select ids/keys ordered desc or delete where `termKey` not in the selected top 8 keys) and return 204.
- `DELETE /`: 401 without session; delete where `userId`; return 204.
- Mount `app.route("/recent-searches", recentSearches)` in `worker/index.ts`.

- [ ] **Step 4: Run the test and typecheck**

Run: `cd /tmp/opencode/shots && node api-recent-searches.mjs`
Expected: `recent searches api ok`
Run: `cd /home/agil/Projects/muse && npm run typecheck 2>&1 | grep "error TS"`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add worker/recent-searches.ts worker/index.ts
git commit -m "feat: add recent searches api"
```

---

### Task 5: Server-backed recent searches on the search page

**Files:**
- Modify: `src/lib/recent-searches.ts`
- Modify: `src/routes/search.tsx`
- Test: `/tmp/opencode/shots/recent-searches-ui.mjs` (throwaway)

**Interfaces:**
- Consumes: Task 4 endpoints; search filters route from Task 2.
- Produces in `src/lib/recent-searches.ts`:
  - `addRecentTerm(terms: string[], term: string): string[]` (trim, case-insensitive dedupe, cap 8; pure, used by local helpers)
  - `recentSearchesQuery` TanStack `queryOptions` with `queryKey: ["recent-searches"]`, GET `/recent-searches`, returns `{ terms: string[] }`
  - `addServerSearch(term: string): Promise<void>` POST `/recent-searches`
  - `clearServerSearches(): Promise<void>` DELETE `/recent-searches`

- [ ] **Step 1: Write the failing browser test**

Create `/tmp/opencode/shots/recent-searches-ui.mjs`:

```js
import assert from "node:assert/strict";
import { chromium } from "playwright";

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
await p.goto("http://localhost:5173/sign-in");
await p.getByLabel("Email").fill("ava@example.com");
await p.getByLabel("Password").fill("correct-horse");
await p.getByRole("button", { name: /Sign in/ }).click();
await p.waitForURL("http://localhost:5173/");

await p.evaluate(async () => {
  await fetch("/api/recent-searches", { method: "DELETE" });
});
await p.goto("http://localhost:5173/search");
await p.getByLabel("Search videos").fill("lofi beats");
await p.keyboard.press("Enter");
await p.waitForURL(/q=lofi/);
await p.waitForTimeout(400);

const ctx2 = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p2 = await ctx2.newPage();
await p2.goto("http://localhost:5173/sign-in");
await p2.getByLabel("Email").fill("ava@example.com");
await p2.getByLabel("Password").fill("correct-horse");
await p2.getByRole("button", { name: /Sign in/ }).click();
await p2.waitForURL("http://localhost:5173/");
await p2.goto("http://localhost:5173/search");
await p2.getByRole("list", { name: "Recent searches" }).waitFor();
assert.ok(await p2.getByRole("button", { name: "lofi beats" }).count() > 0, "recent search syncs across browsers");

await p2.getByRole("button", { name: "Clear recent searches" }).click();
await p2.waitForTimeout(400);
await p2.reload();
await p2.waitForTimeout(400);
assert.equal(await p2.getByRole("list", { name: "Recent searches" }).count(), 0, "clear persists");
await ctx.close();
await ctx2.close();
await b.close();
console.log("recent searches ui ok");
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd /tmp/opencode/shots && node recent-searches-ui.mjs`
Expected: FAIL (second browser sees no recent search; server not used).

- [ ] **Step 3: Implement local+server helpers**

Refactor `src/lib/recent-searches.ts`:
- Add pure `addRecentTerm(terms, term)` with existing cap/dedupe logic.
- Local `rememberSearch` uses `addRecentTerm(readRecentSearches(), term)` and writes localStorage.
- Use `request` from `./api` for `recentSearchesQuery`, `addServerSearch`, `clearServerSearches`.

- [ ] **Step 4: Wire the search page**

In `src/routes/search.tsx`:
- Keep `const [localRecent, setLocalRecent] = useState(readRecentSearches)` for guests only.
- `const { data: session } = useSession();`
- `const serverRecent = useQuery({ ...recentSearchesQuery(), enabled: Boolean(session) });`
- `const recent = session ? (serverRecent.data?.terms ?? []) : localRecent;`
- On submit: if signed in, optimistically update query cache with `queryClient.setQueryData<{ terms: string[] }>(["recent-searches"], (old) => ({ terms: addRecentTerm(old?.terms ?? [], clean) }))`, then `void addServerSearch(clean).catch(() => queryClient.invalidateQueries({ queryKey: ["recent-searches"] }))`; guest path calls `setLocalRecent(rememberSearch(clean))`. Always navigate preserving filters from Task 2.
- On clear: signed in optimistically sets cache `{ terms: [] }`, calls `clearServerSearches()` and invalidates on failure; guest clears local storage + state.
- Do not block navigation or show a spinner for these writes. Loading server list shows no Recent section until data arrives.

- [ ] **Step 5: Run the test and typecheck**

Run: `cd /tmp/opencode/shots && node recent-searches-ui.mjs`
Expected: `recent searches ui ok`
Run: `cd /home/agil/Projects/muse && npm run typecheck 2>&1 | grep "error TS"`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add src/lib/recent-searches.ts src/routes/search.tsx
git commit -m "feat: sync recent searches for signed-in users"
```

---

### Task 6: Server progress writes, Home resume, and sign-out cleanup

**Files:**
- Create: `src/lib/history.ts`
- Modify: `src/lib/watch-progress.ts`
- Modify: `src/components/player-dock.tsx`
- Modify: `src/components/app-shell.tsx`
- Modify: `src/routes/index.tsx`
- Test: `/tmp/opencode/shots/history-progress.mjs` (throwaway)

**Interfaces:**
- Consumes: Task 3 history API.
- Produces in `src/lib/history.ts`:
  - `HistoryItem = { videoId: string; title: string; channel: string; channelId: string | null; thumbnail: string | null; duration: string | null; positionSeconds: number; durationSeconds: number; updatedAt: number }`
  - `HistoryPage = { items: HistoryItem[]; nextOffset: number | null }`
  - `historyToVideo(item: HistoryItem): Video`
  - `historyQuery()` infinite query, `queryKey: ["history", "list"]`, GET `/history?limit=30&offset=...`
  - `latestHistoryQuery()` query, `queryKey: ["history", "latest"]`, GET `/history?limit=1`
  - `saveServerProgress(video: Video, positionSeconds: number, durationSeconds: number): Promise<void>` (ignores writes with position <= 0, duration <= 0, or duration > 86400; PUTs metadata + position + duration; catches/logs failures so playback is unaffected)
  - `deleteHistoryItem(videoId: string): Promise<void>`
  - `clearHistory(): Promise<void>`
- Produces in `src/lib/watch-progress.ts`: exported `clearWatchProgress()` that removes the `muse-watch` key (safe when storage throws).
- Add `clock(seconds: number): string`? Reuse local helpers in History; no shared export required.

- [ ] **Step 1: Write the failing browser test**

Create `/tmp/opencode/shots/history-progress.mjs`:

```js
import assert from "node:assert/strict";
import { chromium } from "playwright";

const b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
await p.goto("http://localhost:5173/sign-in");
await p.getByLabel("Email").fill("ava@example.com");
await p.getByLabel("Password").fill("correct-horse");
await p.getByRole("button", { name: /Sign in/ }).click();
await p.waitForURL("http://localhost:5173/");
await p.evaluate(async () => {
  await fetch("/api/history", { method: "DELETE" });
  localStorage.removeItem("muse-watch");
});
await p.goto("http://localhost:5173/search?q=lofi");
await p.getByRole("button", { name: /^Play / }).first().click();
await p.waitForTimeout(7000);
const row = await p.evaluate(async () => (await (await fetch("/api/history?limit=1")).json()).items[0]);
assert.ok(row && row.positionSeconds > 0, "server received progress");
assert.equal(await p.evaluate(() => localStorage.getItem("muse-watch")), null, "signed-in writes stay off localStorage");

await p.goto("http://localhost:5173/");
await p.getByRole("region", { name: "Continue watching" }).waitFor();
const ctx2 = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p2 = await ctx2.newPage();
await p2.goto("http://localhost:5173/sign-in");
await p2.getByLabel("Email").fill("ava@example.com");
await p2.getByLabel("Password").fill("correct-horse");
await p2.getByRole("button", { name: /Sign in/ }).click();
await p2.waitForURL("http://localhost:5173/");
await p2.getByRole("region", { name: "Continue watching" }).waitFor();
assert.ok(await p2.getByRole("button", { name: /Continue watching/ }).count() > 0, "second browser resumes");

await p.evaluate(() => localStorage.setItem("muse-watch", JSON.stringify({ video: { id: "dQw4w9WgXcQ", title: "Guest", channel: "", channelId: null, thumbnail: null, duration: null }, positionSeconds: 10, durationSeconds: 100, updatedAt: Date.now() })));
await p.getByRole("button", { name: "Sign out" }).click();
await p.waitForURL(/sign-in/);
assert.equal(await p.evaluate(() => localStorage.getItem("muse-watch")), null, "sign-out clears guest snapshot");
await ctx.close();
await ctx2.close();
await b.close();
console.log("history progress ok");
```

Note: the Continue watching region locator assumes the existing `<section aria-label="Continue watching">` becomes a region via aria-label. If Playwright requires `role=region`, existing section with aria-label already has that role.

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd /tmp/opencode/shots && node history-progress.mjs`
Expected: FAIL (no server progress and no server-backed Continue watching).

- [ ] **Step 3: Implement history client and guest cleanup**

Create `src/lib/history.ts` with the Interfaces. Use `request` from `./api`. `saveServerProgress` must not throw to callers.
Export `clearWatchProgress()` in `src/lib/watch-progress.ts`.

- [ ] **Step 4: Wire dock writes, sign-out cleanup, and Home**

`src/components/player-dock.tsx`:
- Read `const { data: session } = useSession()`; keep a `signedInRef` updated in an effect so the existing interval and unmount effects see current auth.
- Add a local `saveCurrent(video, positionSeconds, durationSeconds)` helper: if `signedInRef.current` call `void saveServerProgress(...)`, else call `saveWatchProgress(...)`.
- Use it in the 5-second tick, on pause/unmount cleanup, and when toggling playback to pause. Keep the `duration > 0 && duration <= 24h` guards. Signed-in iff server write only; guest iff local snapshot only.

`src/components/app-shell.tsx`:
- `signOut` calls `clearWatchProgress()` and removes queries `["history"]` and `["recent-searches"]` in addition to existing removals.
`src/routes/index.tsx`:
- Keep local snapshot for guests. For session, use `latestHistoryQuery` enabled on session; build `resumable` from `historyToVideo(item)` when position < duration - 10; map `updatedAt` from item.
- `showEmpty` includes `!resumable` for signed-in users so history-only accounts do not see "Your library is empty".
- Server loading/errors never break other Home sections.

- [ ] **Step 5: Run the test and typecheck**

Run: `cd /tmp/opencode/shots && node history-progress.mjs`
Expected: `history progress ok`
Run: `cd /home/agil/Projects/muse && npm run typecheck 2>&1 | grep "error TS"`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add src/lib/history.ts src/lib/watch-progress.ts src/components/player-dock.tsx src/components/app-shell.tsx src/routes/index.tsx
git commit -m "feat: sync watch progress and continue watching"
```

---

### Task 7: History page with remove and confirmed clear

**Files:**
- Create: `src/routes/history.tsx`
- Modify: `src/components/app-shell.tsx` (if sidebar link not already added)
- Test: `/tmp/opencode/shots/history-page.mjs` (throwaway)

**Interfaces:**
- Consumes: `historyQuery`, `historyToVideo`, `deleteHistoryItem`, `clearHistory` from Task 6; generated route `/history`.
- Produces: History page route rendered at `/history`; row remove and Clear history with Base UI `AlertDialog` confirmation.

- [ ] **Step 1: Write the failing browser test**

Create `/tmp/opencode/shots/history-page.mjs`:

```js
import assert from "node:assert/strict";
import { chromium } from "playwright";

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
await p.goto("http://localhost:5173/sign-in");
await p.getByLabel("Email").fill("ava@example.com");
await p.getByLabel("Password").fill("correct-horse");
await p.getByRole("button", { name: /Sign in/ }).click();
await p.waitForURL("http://localhost:5173/");
await p.evaluate(async () => {
  await fetch("/api/history", { method: "DELETE" });
  for (const [id, title, pos] of [["histTest001", "First video", 30], ["histTest002", "Second video", 200]]) {
    await fetch(`/api/history/${id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, channel: "Channel", channelId: null, thumbnail: null, duration: "10:00", positionSeconds: pos, durationSeconds: 600 }),
    });
  }
});
await p.goto("http://localhost:5173/history");
await p.getByRole("heading", { name: "History" }).waitFor();
await p.getByText("Second video").waitFor();
await p.getByText("First video").waitFor();

// Clear opens confirm; Cancel keeps both rows.
await p.getByRole("button", { name: "Clear history" }).click();
await p.getByRole("alertdialog").waitFor();
await p.getByRole("button", { name: "Cancel" }).click();
assert.equal(await p.getByText("Second video").count(), 1, "cancel keeps rows");

// Remove one row.
await p.getByRole("button", { name: "Remove Second video from history" }).click();
await p.waitForTimeout(400);
assert.equal(await p.getByText("Second video").count(), 0);
await p.reload();
assert.equal(await p.getByText("Second video").count(), 0, "remove persists");

// Confirm clear.
await p.getByRole("button", { name: "Clear history" }).click();
await p.getByRole("alertdialog").getByRole("button", { name: "Clear history" }).click();
await p.getByText("No watch history yet").waitFor();
await p.reload();
await p.getByText("No watch history yet").waitFor();

const signedOut = await b.newPage();
await signedOut.goto("http://localhost:5173/history");
await signedOut.getByRole("heading", { name: "Sign in to keep history" }).waitFor();
await ctx.close();
await b.close();
console.log("history page ok");
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd /tmp/opencode/shots && node history-page.mjs`
Expected: FAIL (no `/history` route).

- [ ] **Step 3: Implement the History route**

Create `src/routes/history.tsx` matching Liked's layout:
- Title `History` (serif italic). Signed-out view with link to `/sign-in` (`Sign in to keep history`).
- `useInfiniteQuery({ ...historyQuery(), enabled: Boolean(session) })`; flatten items; loading skeleton rows; error alert with Try again; empty copy `No watch history yet` plus helper text.
- Header row with `Clear history` button (hidden when empty) opening `AlertDialog` from `@base-ui/react/alert-dialog`; dialog title asks to clear history, description says it cannot be undone, Cancel and destructive `Clear history` button. On confirm call `clearHistory()`, invalidate `["history"]` on success; show inline error on failure and leave rows.
- Each row: play/resume button (`onClick={() => play(video, finished ? 0 : item.positionSeconds)}`, where `finished = durationSeconds > 0 && positionSeconds >= durationSeconds - 10`), thumbnail, title, channel, progress bar, position/duration text (`clock`), and remove button with accessible name `Remove ${title} from history`. Busy per row; error inline at top or row. On success invalidate `["history"]`; refetch on mount/reload shows persisted state.
- Add sidebar link `/history` in `src/components/app-shell.tsx` with `ClockCounterClockwise` icon and active props like Liked, placed between Liked and Settings.

- [ ] **Step 4: Run the test and typecheck**

Run: `cd /tmp/opencode/shots && node history-page.mjs`
Expected: `history page ok`
Run: `cd /home/agil/Projects/muse && npm run typecheck 2>&1 | grep "error TS"`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add src/routes/history.tsx src/components/app-shell.tsx
git commit -m "feat: add history page"
```

---

### Task 8: Full end-to-end verification sweep

**Files:**
- Test: `/tmp/opencode/shots/final-sweep.mjs` (throwaway)

**Interfaces:**
- Consumes all prior tasks.

- [ ] **Step 1: Write and run the sweep**

Script signs in on one browser, applies a filter and searches a term, plays a video long enough to save server progress, opens History and resumes, opens search empty page to confirm recent search from another context, signs out and confirms guest local snapshot state, and checks no console/page errors. Assert:
- Filter URL keeps filters across new search; Clear filters removes them.
- Continue watching appears on Home from server progress.
- History row shows progress and Remove/Clear work.
- Recent searches sync across contexts and clear persists.
- No console errors.

Run: `cd /tmp/opencode/shots && node final-sweep.mjs`
Expected: `final sweep ok`.

- [ ] **Step 2: Run full typecheck**

Run: `cd /home/agil/Projects/muse && npm run typecheck 2>&1 | grep "error TS"`
Expected: no output.

- [ ] **Step 3: Commit any test fixes (no commit if only throwaway scripts changed)**

If the sweep uncovered product fixes, commit them with `fix: ...`; otherwise leave the tree clean.

---

## Self-review notes

- Spec coverage: filters (Tasks 1-2), watch history/progress/resume (Tasks 3, 6, 7), recent searches (Tasks 4-5), Home suppression/state handling (Task 6), sign-out privacy (Task 6), confirm dialog (Task 7), final browser verification (Task 8).
- Known implementation choices left to builder: exact Base UI Popover/AlertDialog wrapper markup following existing Dialog pattern; filter bar wrap vs horizontal scroll at narrow widths; clock helper can be local to History.
