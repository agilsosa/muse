# Search and Home Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make search complete (channel results and channel pages, infinite scroll, typing suggestions, recent searches) and turn Home into a library feed that also lays the local watch-progress foundation for a future history feature.

**Architecture:** All YouTube access stays in `worker/youtube/`, which caches feeds per query and pages by offset; the Worker exposes `/api/search`, `/api/search/suggest` and `/api/channels/:id`. The client pages with `useInfiniteQuery`, renders shared video rows, a WAI-ARIA combobox, and a Home feed built from local data plus a localStorage watch snapshot.

**Tech Stack:** Hono + Zod + Drizzle/D1 in `worker/`, React + TanStack Router/Query + Tailwind v4 in `src/`, Playwright throwaway scripts in `/tmp/opencode/shots`.

**Spec:** `docs/superpowers/specs/2026-12-14-search-home-design.md`

## Global Constraints

- `npm run typecheck` must pass before any task is called done (`wrangler types && vite build && tsc --noEmit`).
- No new dependencies.
- Only `worker/youtube/` imports `youtubei.js`.
- Validate every Worker input with Zod; every user-data query filters by the session user id.
- `DESIGN.md`: Newsreader italic for page titles only; sentence case; visible focus rings; 150-250ms transitions; no raw hex in components; no identical-card grids of icon + heading + blurb; no shadows.
- Client server data lives in TanStack Query, never in `useState` + effects.
- Generated files are not hand-edited: `routeTree.gen.ts`, `worker-configuration.d.ts`, `worker/db/auth-schema.ts`, `drizzle/`.
- Schema changes: `npm run db:generate` then `npm run db:local`.
- Dev server: `nohup npm run dev > /tmp/opencode/dev.log 2>&1 &`, then `curl -s -o /dev/null -w "%{http_code}" http://localhost:5173` must print 200.
- Tests are throwaway Playwright scripts in `/tmp/opencode/shots` using `node:assert/strict`; that directory has its own `package.json` with `playwright` installed. Headless Chromium needs `chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] })` for playback tests.
- Local account for scripts: `ava@example.com` / `correct-horse`. Never delete it.
- Commit once per task, message in the style `feat: ...` or `fix: ...`.

## Review Focus

1. Search continuation that returns non-video nodes (channel shelves, shorts) must not crash, duplicate, or stall `nextOffset`; paging must reach an end.
2. A like stored before this change has a null channel id; Home must skip it and never render "undefined" or a broken channel link.
3. A guest with a local watch snapshot must see Continue watching, get no `/api/likes` request, and see no account data.
4. An unknown channel id must show a 404 message, while a real channel with no videos must show "No videos yet" — no endless spinner either way.
5. If the suggestion endpoint fails or is slow, typing and Enter-to-search must still work, with no unhandled rejection or stuck dropdown.

## File Structure

- `worker/youtube/types.ts` — `Video`, `Channel`, `SearchPage` types shared by the Worker client and UI.
- `worker/youtube/search.ts` — search paging cache, suggestions proxy, mapping.
- `worker/youtube/channel.ts` — channel header + videos paging cache.
- `worker/channels.ts` — `/api/channels/:id` route.
- `worker/index.ts` — `/api/search`, `/api/search/suggest`.
- `src/lib/search.ts` — search page fetch, suggestions fetch.
- `src/lib/channels.ts` — channel infinite query.
- `src/lib/recent-searches.ts` — localStorage recent terms.
- `src/lib/watch-progress.ts` — localStorage watch snapshot.
- `src/lib/home.ts` — recent likes query, favourite channel derivation.
- `src/components/video-row.tsx` — shared play row with optional channel link.
- `src/components/load-more.tsx` — IntersectionObserver trigger plus accessible button.
- `src/components/search-field.tsx` — combobox with suggestions and recent searches.
- `src/components/recent-searches.tsx` — recent list used by the field and the empty page.
- `src/routes/search.tsx`, `src/routes/channel.$id.tsx`, `src/routes/index.tsx` — pages.
- `src/components/app-shell.tsx`, `src/components/player-dock.tsx` — resume position, snapshot writes.
- `src/lib/likes.ts`, `src/lib/playlists.ts`, `src/components/like-button.tsx` — channel id pass-through.

---

### Task 1: Search API with channels, paging and suggestions

**Files:**
- Modify: `worker/youtube/types.ts`
- Modify: `worker/youtube/search.ts`
- Modify: `worker/index.ts`
- Test: `/tmp/opencode/shots/search-api.mjs`

**Interfaces:**
- Consumes: `getClient()` from `worker/youtube/client.ts`.
- Produces:
  - `Video` gains `channelId: string | null`.
  - `Channel = { id: string; name: string; subscribers: string | null; thumbnail: string | null }`.
  - `SearchPage = { videos: Video[]; channels: Channel[]; nextOffset: number | null }`.
  - `searchPage(query: string, offset: number): Promise<SearchPage>`.
  - `suggestQueries(query: string): Promise<string[]>`.
  - `GET /api/search?q=&offset=` -> `SearchPage`; `GET /api/search/suggest?q=` -> `{ suggestions: string[] }`.

- [ ] **Step 1: Write the failing API test**

Create `/tmp/opencode/shots/search-api.mjs`:

```js
import assert from "node:assert/strict";

const base = "http://localhost:5173";

const first = await (await fetch(`${base}/api/search?q=PewDiePie`)).json();
assert.ok(first.videos.length > 0, "first page has videos");
assert.ok(first.channels.length >= 1, "a name query returns a channel");
assert.equal(first.nextOffset, 20);
assert.equal(typeof first.channels[0].id, "string");
assert.equal(typeof first.channels[0].name, "string");
assert.ok("channelId" in first.videos[0]);

const second = await (await fetch(`${base}/api/search?q=PewDiePie&offset=20`)).json();
assert.ok(second.videos.length > 0, "second page has videos");
const ids = new Set(first.videos.map((video) => video.id));
assert.equal(second.videos.some((video) => ids.has(video.id)), false, "no duplicates across pages");
assert.ok(second.nextOffset === null || second.nextOffset > 20);

const suggestions = await (await fetch(`${base}/api/search/suggest?q=lofi`)).json();
assert.ok(Array.isArray(suggestions.suggestions));
assert.ok(suggestions.suggestions.length > 0, "suggestions are non-empty");
assert.ok(suggestions.suggestions.every((item) => typeof item === "string" && item.length > 0));

const blank = await fetch(`${base}/api/search?q=`);
assert.equal(blank.status, 400);
const badOffset = await fetch(`${base}/api/search?q=lofi&offset=-1`);
assert.equal(badOffset.status, 400);

console.log("search api ok");
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `node /tmp/opencode/shots/search-api.mjs`
Expected: FAIL (`first.channels` undefined or `nextOffset` undefined).

- [ ] **Step 3: Implement the Worker side**

`worker/youtube/types.ts`:

```ts
export type Video = {
  id: string;
  title: string;
  channel: string;
  channelId: string | null;
  thumbnail: string | null;
  duration: string | null;
};

export type Channel = {
  id: string;
  name: string;
  subscribers: string | null;
  thumbnail: string | null;
};

export type SearchPage = {
  videos: Video[];
  channels: Channel[];
  nextOffset: number | null;
};
```

`worker/youtube/search.ts`: replace `searchVideos` with the following. Import `type { Search }` from `youtubei.js`. The paging walk is the part the test does not determine:

```ts
const pageSize = 20;
type Entry = { at: number; feed: Search; pool: Video[]; ids: Set<string>; channels: Channel[] };
const cache = new Map<string, Entry>();
const ttl = 5 * 60_000;

export async function searchPage(query: string, offset: number): Promise<SearchPage> {
  const key = query.trim().toLowerCase();
  let entry = cache.get(key);
  if (!entry || Date.now() - entry.at > ttl) {
    const feed = await (await getClient()).search(query);
    const pool: Video[] = [];
    const ids = new Set<string>();
    for (const video of feed.videos.map(toVideo)) {
      if (!video || ids.has(video.id)) continue;
      ids.add(video.id);
      pool.push(video);
    }
    entry = {
      at: Date.now(),
      feed,
      pool,
      ids,
      channels: feed.channels.map(toChannel).filter((c): c is Channel => c !== null),
    };
    if (cache.size >= 50) cache.delete(cache.keys().next().value!);
    cache.set(key, entry);
  }

  while (entry.pool.length < offset + pageSize && entry.feed.has_continuation) {
    entry.feed = await entry.feed.getContinuation();
    for (const video of entry.feed.videos.map(toVideo)) {
      if (!video || entry.ids.has(video.id)) continue;
      entry.ids.add(video.id);
      entry.pool.push(video);
    }
  }

  const videos = entry.pool.slice(offset, offset + pageSize);
  const nextOffset =
    videos.length === 0
      ? null
      : offset + pageSize < entry.pool.length || entry.feed.has_continuation
        ? offset + pageSize
        : null;

  return { videos, channels: offset === 0 ? entry.channels : [], nextOffset };
}
```

Video ids are deduped as pages are appended, so a continuation that repeats a video does not produce a duplicate result. Page size is 20; a query yielding no more pages returns `nextOffset: null`.

Mapping helpers:

- `toVideo` takes `channelId: (item as RawVideo).author?.id ?? null`, everything else as today.
- `toChannel(item)` reads `author?.id ?? id` for the id (return null when absent), `author?.name ?? ""`, `(subscribers ?? subscriber_count)?.toString() ?? null`, `author?.thumbnails?.[0]?.url ?? null`.

Suggestions:

```ts
const suggestCache = new Map<string, { at: number; items: string[] }>();

export async function suggestQueries(query: string): Promise<string[]> {
  const key = query.trim().toLowerCase();
  const hit = suggestCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.items;

  try {
    const raw = await (await getClient()).getSearchSuggestions(query);
    const items = [...new Set(raw.map(toSuggestion).filter((s): s is string => Boolean(s)))].slice(0, 8);
    if (suggestCache.size >= 100) suggestCache.delete(suggestCache.keys().next().value!);
    suggestCache.set(key, { at: Date.now(), items });
    return items;
  } catch {
    return [];
  }
}
```

`toSuggestion(item: unknown): string | null` returns the trimmed string for `typeof item === "string"`, and for an object with a string `text` property returns that trimmed text; otherwise null.

`worker/index.ts`:

```ts
const searchSchema = z.object({
  q: z.string().trim().min(1).max(100),
  offset: z.coerce.number().int().min(0).max(500).default(0),
});

const suggestQuerySchema = z.object({ q: z.string().trim().min(1).max(100) });

app.get("/search", async (c) => {
  const parsed = searchSchema.safeParse({ q: c.req.query("q"), offset: c.req.query("offset") });
  if (!parsed.success) return c.json({ error: "Enter a search term of 1 to 100 characters." }, 400);
  try {
    return c.json(await searchPage(parsed.data.q, parsed.data.offset));
  } catch (error) {
    console.error("search failed", error);
    return c.json({ error: "Search is unavailable right now. Try again." }, 502);
  }
});

app.get("/search/suggest", async (c) => {
  const parsed = suggestQuerySchema.safeParse({ q: c.req.query("q") });
  if (!parsed.success) return c.json({ suggestions: [] });
  return c.json({ suggestions: await suggestQueries(parsed.data.q) });
});
```

Order matters: register `/search/suggest` before `/search` is not required (Hono matches exact paths), but keep the suggest route first for clarity.

- [ ] **Step 4: Run typecheck**

Run: `npm run typecheck 2>&1 | grep -c "error TS"`
Expected: `0`

- [ ] **Step 5: Run the API test and make sure it passes**

Run: `node /tmp/opencode/shots/search-api.mjs`
Expected: `search api ok`

- [ ] **Step 6: Commit**

```bash
git add worker/youtube/types.ts worker/youtube/search.ts worker/index.ts
git commit -m "feat: search returns channels and pages"
```

---

### Task 2: Channel API and channel page

**Files:**
- Create: `worker/youtube/channel.ts`
- Create: `worker/channels.ts`
- Modify: `worker/index.ts`
- Create: `src/lib/channels.ts`
- Create: `src/components/load-more.tsx`
- Create: `src/components/video-row.tsx`
- Create: `src/routes/channel.$id.tsx`
- Test: `/tmp/opencode/shots/channel-page.mjs`

**Interfaces:**
- Consumes: `Video` from Task 1, `getClient()`, `usePlayer()`, `useSession()`.
- Produces:
  - `channelPage(id: string, offset: number): Promise<ChannelPage | null>` with
    `ChannelPage = { channel: { id: string; name: string; thumbnail: string | null }; videos: Video[]; nextOffset: number | null }`.
  - `GET /api/channels/:id?offset=` -> `ChannelPage`; unknown -> 404 `{ error: "Channel not found." }`.
  - `channelQuery(id: string)` — infinite query options, key `["channel", id]`.
  - `<VideoRow video showChannel? />` renders an `<li>`; plays via `usePlayer()`; channel name is a `Link` to `/channel/$id` when `channelId` exists.
  - `<LoadMore hasMore loading error onLoad />` — auto-triggers on visibility and renders a button fallback.

- [ ] **Step 1: Write the failing channel page test**

Create `/tmp/opencode/shots/channel-page.mjs`:

```js
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = "http://localhost:5173";
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

const search = await (await fetch(`${base}/api/search?q=PewDiePie`)).json();
const id = search.channels[0].id;

const api = await (await fetch(`${base}/api/channels/${id}`)).json();
assert.equal(typeof api.channel.name, "string");
assert.ok(api.channel.name.length > 0);
assert.ok(api.videos.length > 0);
assert.ok("channelId" in api.videos[0]);

const unknown = await fetch(`${base}/api/channels/UCaaaaaaaaaaaaaaaaaaaaaa`);
assert.equal(unknown.status, 404);

await page.goto(`${base}/channel/${id}`);
await page.getByRole("heading", { level: 1 }).waitFor();
assert.equal((await page.getByRole("heading", { level: 1 }).innerText()).length > 0, true);
assert.ok((await page.locator("main li").count()) >= 5);
console.log("channel page renders: ok");

const before = await page.locator("main li").count();
const more = page.getByRole("button", { name: "Load more" });
if (await more.count()) {
  await more.click();
  await page.waitForTimeout(2000);
  assert.ok((await page.locator("main li").count()) > before, "more videos append");
}
console.log("channel paging: ok");

await page.route("**/api/channels/UCempty*", (route) =>
  route.fulfill({
    json: { channel: { id: "UCempty", name: "Empty Channel", thumbnail: null }, videos: [], nextOffset: null },
  }),
);
await page.goto(`${base}/channel/UCempty`);
await page.getByText("No videos yet").waitFor();
console.log("empty channel: ok");

assert.deepEqual(errors, []);
await browser.close();
console.log("channel page ok");
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `node /tmp/opencode/shots/channel-page.mjs`
Expected: FAIL at `api.channel.name` (404 body has no `channel`).

- [ ] **Step 3: Implement `worker/youtube/channel.ts`**

Same offset walk as Task 1 with a `Map<string, { at: number; tab: Channel; pool: Video[]; channel: ChannelHeader }>` (TTL 5 minutes, cap 50). Load with:

```ts
const root = await (await getClient()).getChannel(id);
const tab = await root.getVideos();
const channel = {
  id,
  name: root.metadata.title ?? "Channel",
  thumbnail: root.metadata.avatar?.[0]?.url ?? null,
};
```

`getChannel` throwing means unknown: return null. An empty `tab.videos` is valid: return the header with `videos: []`, `nextOffset: null`. Continuation: `entry.tab = await entry.tab.getContinuation()` typed as `Channel`. Page size 20, same slicing and id dedupe as Task 1.

- [ ] **Step 4: Implement the route and mount it**

`worker/channels.ts`:

```ts
const idSchema = z.string().regex(/^[\w-]{10,64}$/);
const offsetSchema = z.coerce.number().int().min(0).max(500).default(0);

channels.get("/:id", async (c) => {
  const id = idSchema.safeParse(c.req.param("id"));
  const offset = offsetSchema.safeParse(c.req.query("offset"));
  if (!id.success || !offset.success) return c.json({ error: "Channel not found." }, 404);

  try {
    const page = await channelPage(id.data, offset.data);
    if (!page) return c.json({ error: "Channel not found." }, 404);
    return c.json(page);
  } catch (error) {
    console.error("channel failed", error);
    return c.json({ error: "This channel is unavailable right now. Try again." }, 502);
  }
});
```

Mount in `worker/index.ts`: `app.route("/channels", channels);`

- [ ] **Step 5: Implement `src/lib/channels.ts`**

```ts
export type ChannelHeader = { id: string; name: string; thumbnail: string | null };
export type ChannelPageData = { channel: ChannelHeader; videos: Video[]; nextOffset: number | null };

export function channelQuery(id: string) {
  return infiniteQueryOptions({
    queryKey: ["channel", id],
    queryFn: async ({ pageParam, signal }) =>
      request<ChannelPageData>(`/channels/${id}?offset=${pageParam}`, { signal }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    staleTime: 5 * 60_000,
  });
}
```

- [ ] **Step 6: Implement `VideoRow` and `LoadMore`**

`src/components/video-row.tsx`: an `<li>` with a thumbnail play button, a title play button, and a meta line. Both buttons call `play(video)`; give the thumbnail button `aria-label={`Play ${video.title}`}`. The title button is a plain text button. In the meta line, when `showChannel` (default true) and `video.channelId` exists, render `<Link to="/channel/$id" params={{ id: video.channelId }} className="transition-colors duration-150 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">{video.channel}</Link>`; otherwise plain text. Append ` · {duration}`.

`src/components/load-more.tsx`: when `hasMore` is false return null. Otherwise a wrapper `div` with a ref observed by `IntersectionObserver` (created in an effect keyed on `[hasMore, loading, onLoad]`), calling `onLoad` when intersecting. Inside, render either the error branch (`role="alert"`, message, "Try again" button calling `onLoad`) or `<button type="button" disabled={loading} onClick={onLoad}>{loading ? "Loading more…" : "Load more"}</button>`, styled like the existing Try again buttons.

- [ ] **Step 7: Implement `src/routes/channel.$id.tsx`**

```tsx
const { id } = Route.useParams();
const query = useInfiniteQuery(channelQuery(id));
const header = query.data?.pages[0]?.channel;
const videos = query.data?.pages.flatMap((page) => page.videos) ?? [];
```

Render: container like other pages; loading skeleton header + 4 rows; error `role="alert"` with "Try again" calling `refetch`; `h1` with `header.name`; avatar `<img>` when `thumbnail` else an initial circle; "Videos" `h2`; `<ul aria-label="Channel videos">` of `VideoRow` with `showChannel={false}`; empty state "No videos yet"; `<LoadMore>` wired to `hasNextPage`, `isFetchingNextPage`, error message and `fetchNextPage`.

- [ ] **Step 8: Run typecheck, then the test**

Run: `npm run typecheck 2>&1 | grep -c "error TS"`
Expected: `0`

Run: `node /tmp/opencode/shots/channel-page.mjs`
Expected: `channel page ok`

- [ ] **Step 9: Commit**

```bash
git add worker/youtube/channel.ts worker/channels.ts worker/index.ts src/lib/channels.ts src/components/load-more.tsx src/components/video-row.tsx src/routes/channel.\$id.tsx
git commit -m "feat: channel pages with videos"
```

---

### Task 3: Search UI with channels and infinite scroll

**Files:**
- Modify: `src/lib/search.ts`
- Modify: `src/routes/search.tsx`
- Test: `/tmp/opencode/shots/search-ui.mjs`

**Interfaces:**
- Consumes: `SearchPage`/`Channel` types via `worker/youtube/types`; `VideoRow`; `LoadMore`; `useInfiniteQuery`.
- Produces: `fetchSearch(query: string, offset: number, signal: AbortSignal): Promise<SearchPage>`; the search page keeps `?q=` and never rewrites the URL while paging.

- [ ] **Step 1: Write the failing UI test**

Create `/tmp/opencode/shots/search-ui.mjs`:

```js
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = "http://localhost:5173";
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

await page.goto(`${base}/search?q=PewDiePie`);
const channel = page.getByRole("link", { name: /PewDiePie/ }).first();
await channel.waitFor();
console.log("channel card: ok");

const rows = page.locator("main ul[aria-label='Search results'] li");
await rows.first().waitFor();
const before = await rows.count();
assert.ok(before >= 10);

const more = page.getByRole("button", { name: "Load more" });
await more.click();
await page.waitForTimeout(2500);
const after = await rows.count();
assert.ok(after > before, `expected more results, got ${before} -> ${after}`);
assert.equal(new URL(page.url()).searchParams.get("q"), "PewDiePie");
console.log("paging: ok");

const firstPlay = page.getByRole("button", { name: /^Play / }).first();
await firstPlay.click();
await page.getByRole("complementary", { name: "Video dock" }).waitFor();
console.log("play row: ok");

const channelLink = page.locator("main ul[aria-label='Search results'] li a").first();
await channelLink.click();
await page.waitForURL(/\/channel\//);
await page.getByRole("heading", { level: 1 }).waitFor();
console.log("channel link: ok");

assert.deepEqual(errors, []);
await browser.close();
console.log("search ui ok");
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `node /tmp/opencode/shots/search-ui.mjs`
Expected: FAIL (no channel card / no Load more button).

- [ ] **Step 3: Update `src/lib/search.ts`**

```ts
export async function fetchSearch(query: string, offset: number, signal: AbortSignal): Promise<SearchPage> {
  const response = await fetch(
    `/api/search?q=${encodeURIComponent(query)}&offset=${offset}`,
    { signal },
  );
  const body = (await response.json()) as Partial<SearchPage> & { error?: string };
  if (!response.ok || !body.videos) throw new Error(body.error ?? "Search failed. Try again.");
  return { videos: body.videos, channels: body.channels ?? [], nextOffset: body.nextOffset ?? null };
}
```

Re-export `Video`, `Channel` and `SearchPage` types from `../../worker/youtube/types`.

- [ ] **Step 4: Rewrite the search results section**

Keep the heading and form. Replace the single `useQuery` with:

```tsx
const results = useInfiniteQuery({
  queryKey: ["search", q],
  queryFn: ({ pageParam, signal }) => fetchSearch(q, pageParam, signal),
  initialPageParam: 0,
  getNextPageParam: (last) => last.nextOffset ?? undefined,
  enabled: q.length > 0,
  staleTime: 5 * 60_000,
});
const videos = results.data?.pages.flatMap((page) => page.videos) ?? [];
const channels = results.data?.pages[0]?.channels ?? [];
```

Render order: channel cards (avatar image or initial circle, name, subscriber text, `Link` to `/channel/$id`, row styled like a result), then `<ul aria-label="Search results">` of `<VideoRow>`, then `<LoadMore hasMore={Boolean(results.hasNextPage)} loading={results.isFetchingNextPage} error={results.isFetchNextPageError ? "Could not load more results." : null} onLoad={() => results.fetchNextPage()} />`.

States: first-page loading keeps the skeleton; `results.isError` shows the existing alert + retry (`results.refetch()`); empty when `videos.length === 0 && channels.length === 0` shows "No videos found for “q”." The channel cards list is `aria-label="Search channels"`.

- [ ] **Step 5: Run typecheck, then the test**

Run: `npm run typecheck 2>&1 | grep -c "error TS"`
Expected: `0`

Run: `node /tmp/opencode/shots/search-ui.mjs`
Expected: `search ui ok`

- [ ] **Step 6: Commit**

```bash
git add src/lib/search.ts src/routes/search.tsx
git commit -m "feat: search shows channels and loads more"
```

---

### Task 4: Suggestions and recent searches

**Files:**
- Create: `src/lib/recent-searches.ts`
- Create: `src/components/recent-searches.tsx`
- Create: `src/components/search-field.tsx`
- Modify: `src/routes/search.tsx`
- Test: `/tmp/opencode/shots/search-suggest.mjs`

**Interfaces:**
- Consumes: `suggestQueries` Worker route; `fetchSuggestions(query, signal)` client function.
- Produces:
  - `readRecentSearches(): string[]`, `rememberSearch(term: string): string[]`, `clearRecentSearches(): void`. Key `muse-recent-searches`, max 8, newest first, case-insensitive dedupe, corrupt values ignored.
  - `<SearchField initial recent onSubmit onClearRecent />` — combobox with `role="combobox"`, `aria-expanded`, `aria-controls="search-suggestions"`, `aria-activedescendant`; Arrow keys move, Enter picks or submits, Escape closes.
  - `<RecentSearches terms onPick onClear />` — `<ul>` of term buttons plus a Clear button when terms exist.

- [ ] **Step 1: Write the failing test**

Create `/tmp/opencode/shots/search-suggest.mjs`:

```js
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = "http://localhost:5173";
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

await page.goto(`${base}/search`);
const input = page.getByRole("combobox", { name: "Search videos" });

await input.fill("lofi");
const list = page.getByRole("listbox", { name: "Search suggestions" });
await list.waitFor({ timeout: 10000 });
assert.ok((await list.getByRole("option").count()) > 0, "suggestions appear");
await page.keyboard.press("Escape");
assert.equal(await list.count(), 0, "escape closes the list");
await page.keyboard.press("ArrowDown");
await page.keyboard.press("Enter");
await page.waitForURL(/q=/);
const picked = new URL(page.url()).searchParams.get("q");
assert.ok(picked && picked.length > 0);
console.log("suggestion picked:", picked);

await page.goto(`${base}/search`);
await page.getByRole("list", { name: "Recent searches" }).waitFor();
assert.equal(await page.getByRole("button", { name: picked, exact: true }).count(), 1);

await input.fill("piano");
await page.keyboard.press("Enter");
await page.waitForURL(/q=piano/);
await page.goto(`${base}/search`);
const recent = page.getByRole("list", { name: "Recent searches" });
const labels = await recent.getByRole("button").allInnerTexts();
assert.equal(labels[0], "piano");
assert.ok(labels.includes(picked));
console.log("recent order: ok");

await page.getByRole("button", { name: "Clear recent searches" }).click();
assert.equal(await page.getByRole("list", { name: "Recent searches" }).count(), 0);

await page.evaluate(() => localStorage.setItem("muse-recent-searches", "{not json"));
await page.reload();
assert.equal(await page.getByText("Search by song, artist or talk.").first().isVisible(), true);
console.log("corrupt storage tolerated: ok");

await page.route("**/api/search/suggest*", (route) => route.abort());
await input.fill("guitar");
await page.waitForTimeout(600);
await page.keyboard.press("Enter");
await page.waitForURL(/q=guitar/);
console.log("suggest failure does not block: ok");

assert.deepEqual(errors, []);
await browser.close();
console.log("suggest and recent ok");
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `node /tmp/opencode/shots/search-suggest.mjs`
Expected: FAIL (no `combobox` role / no listbox).

- [ ] **Step 3: Implement `src/lib/recent-searches.ts`**

```ts
const key = "muse-recent-searches";
const max = 8;

export function readRecentSearches(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === "string").slice(0, max) : [];
  } catch {
    return [];
  }
}

export function rememberSearch(term: string): string[] {
  const clean = term.trim();
  if (!clean) return readRecentSearches();
  const next = [clean, ...readRecentSearches().filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, max);
  localStorage.setItem(key, JSON.stringify(next));
  return next;
}

export function clearRecentSearches() {
  localStorage.removeItem(key);
}
```

- [ ] **Step 4: Implement `RecentSearches` and `SearchField`**

`RecentSearches`: render nothing when `terms.length === 0`. Otherwise `<div>` with `<p>Recent</p>`, `<ul aria-label="Recent searches">` of `<li><button type="button" onClick={() => onPick(term)}>{term}</button></li>`, and `<button type="button" aria-label="Clear recent searches" onClick={onClear}>Clear</button>`.

`SearchField`:
- Local state: `term` (init `initial`), `debounced`, `active` index, `open`.
- `useEffect(() => { const id = setTimeout(() => setDebounced(term.trim()), 200); return () => clearTimeout(id); }, [term])`.
- `useQuery({ queryKey: ["suggest", debounced], queryFn: ({ signal }) => fetchSuggestions(debounced, signal), enabled: debounced.length > 0, staleTime: 60_000, retry: false })`.
- Items: when `term.trim().length > 0`, suggestion strings; when empty, the `recent` prop. Each item gets `id={`search-option-${index}`}`.
- Input attributes: `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded={open}`, `aria-controls="search-suggestions"`, `aria-activedescendant={open && items.length ? `search-option-${active}` : undefined}`, `autoComplete="off"`.
- Keyboard: ArrowDown/ArrowUp open the list and move the active index (wrapping), Escape closes and clears the active index, Enter picks the active item when open, otherwise submits the typed term.
- Picking or submitting calls `onSubmit(termToUse)`; the parent remembers and navigates.
- The listbox renders only while `open` and `items.length > 0`: `<ul role="listbox" id="search-suggestions" aria-label={term.trim() ? "Search suggestions" : "Recent search options"}>` with `<li role="option" aria-selected={index === active}>` buttons. The empty-term label differs from the page's `Recent searches` list so the two never share an accessible name. Clicking an option picks it. `onMouseDown` must `preventDefault` so the input keeps focus.
- Blur closes the dropdown after a short `setTimeout(…, 100)`; the component clears that timeout on unmount.
- The Search button stays as today and submits the trimmed term.

`fetchSuggestions` in `src/lib/search.ts`:

```ts
export async function fetchSuggestions(query: string, signal: AbortSignal): Promise<string[]> {
  const response = await fetch(`/api/search/suggest?q=${encodeURIComponent(query)}`, { signal });
  const body = (await response.json().catch(() => ({}))) as { suggestions?: string[] };
  return Array.isArray(body.suggestions) ? body.suggestions : [];
}
```

- [ ] **Step 5: Wire the search page**

In `src/routes/search.tsx`:

```tsx
const [recent, setRecent] = useState(readRecentSearches);

function submit(term: string) {
  const clean = term.trim();
  if (!clean) return;
  setRecent(rememberSearch(clean));
  navigate({ search: { q: clean } });
}
```

Replace the inline `<form>` input with `<SearchField initial={q} recent={recent} onSubmit={submit} onClearRecent={() => { clearRecentSearches(); setRecent([]); }} />`. Keep a `<form role="search" onSubmit={...}>` wrapper so Enter works for screen readers; `SearchField` calls the same `submit`.

Below the field, when `!q`, render `<RecentSearches terms={recent} onPick={submit} onClear={...} />` above the existing hint copy. Keep the hint paragraph.

- [ ] **Step 6: Run typecheck, then the test**

Run: `npm run typecheck 2>&1 | grep -c "error TS"`
Expected: `0`

Run: `node /tmp/opencode/shots/search-suggest.mjs`
Expected: `suggest and recent ok`

- [ ] **Step 7: Commit**

```bash
git add src/lib/recent-searches.ts src/lib/search.ts src/components/recent-searches.tsx src/components/search-field.tsx src/routes/search.tsx
git commit -m "feat: search suggestions and recent searches"
```

---

### Task 5: Channel ids on likes and playlist items

**Files:**
- Modify: `worker/db/schema.ts`
- Create: `drizzle/` migration via `npm run db:generate`
- Modify: `worker/likes.ts`
- Modify: `worker/playlists.ts`
- Modify: `src/lib/likes.ts`
- Modify: `src/lib/playlists.ts`
- Modify: `src/components/like-button.tsx`
- Test: `/tmp/opencode/shots/channel-ids.mjs`

**Interfaces:**
- Produces: `LikedVideo.channelId: string | null` and `PlaylistItem.channelId: string | null`; both `toVideo` helpers pass `channelId` through; likes PUT upserts and backfills.

- [ ] **Step 1: Write the failing test**

Create `/tmp/opencode/shots/channel-ids.mjs`:

```js
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = "http://localhost:5173";
const email = `channel-ids-${Date.now()}@example.com`;
const password = "correct-horse";
const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();

const signUp = await context.request.post(`${base}/api/auth/sign-up/email`, {
  data: { email, password, name: "Channel Ids" },
  headers: { origin: base },
});
assert.equal(signUp.status(), 200);

const videoId = "dQw4w9WgXcQ";
const channelId = "UCuAXFkgsw1L7xaCfnd5JJOw";

const created = await context.request.post(`${base}/api/playlists`, {
  data: { name: "Ids", color: "coral" },
  headers: { origin: base },
});
const playlist = (await created.json()).playlist;

const saved = await context.request.post(`${base}/api/playlists/${playlist.id}/items`, {
  data: { id: videoId, title: "Ids", channel: "Rick Astley", channelId },
  headers: { origin: base },
});
assert.equal(saved.status(), 200);

const detail = await (await context.request.get(`${base}/api/playlists/${playlist.id}`)).json();
assert.equal(detail.playlist.items[0].channelId, channelId);

await context.request.put(`${base}/api/likes/${videoId}`, {
  data: { title: "Ids", channel: "Rick Astley" },
  headers: { origin: base },
});
await context.request.put(`${base}/api/likes/${videoId}`, {
  data: { title: "Ids", channel: "Rick Astley", channelId },
  headers: { origin: base },
});

const likes = await (await context.request.get(`${base}/api/likes?videoId=${videoId}&limit=1`)).json();
assert.equal(likes.likes.length, 1);
assert.equal(likes.likes[0].channelId, channelId, "second like backfills the channel id");
console.log("channel ids ok");
await browser.close();
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `node /tmp/opencode/shots/channel-ids.mjs`
Expected: FAIL (`channelId` undefined, or the item insert rejected).

- [ ] **Step 3: Migrate the schema**

Add to `worker/db/schema.ts`:

- `likedVideo`: `channelId: text("channel_id")`
- `playlistItem`: `channelId: text("channel_id")`

Both nullable, no default. Then:

Run: `npm run db:generate && npm run db:local`
Expected: a new migration file under `drizzle/` and migrations applied locally.

- [ ] **Step 4: Update the Worker**

`worker/likes.ts`:
- `videoSchema` gains `channelId: z.string().regex(/^[\w-]{10,64}$/).nullable().optional()`.
- The insert becomes:

```ts
.insert(likedVideo)
.values({ userId, videoId: videoId.data, title: ..., channel: ..., channelId: parsed.data.channelId ?? null, thumbnail: ..., duration: ..., createdAt: new Date() })
.onConflictDoUpdate({
  target: [likedVideo.userId, likedVideo.videoId],
  set: {
    title: parsed.data.title,
    channel: parsed.data.channel,
    channelId: parsed.data.channelId ?? null,
    thumbnail: parsed.data.thumbnail ?? null,
    duration: parsed.data.duration ?? null,
  },
});
```

- GET selects `channelId` in the rows.

`worker/playlists.ts`: `videoSchema` gains the same `channelId` field; the item insert stores `channelId: parsed.data.channelId ?? null`. `GET /:id` already uses `select()`, so the column flows through.

- [ ] **Step 5: Update the client libs**

`src/lib/likes.ts`: `LikedVideo` gains `channelId: string | null`; `toVideo` sets it; `likeVideo` sends `channelId: video.channelId ?? null`.

`src/lib/playlists.ts`: `PlaylistItem` gains `channelId: string | null`; `toVideo` sets it. `addPlaylistItem` already spreads `video`, which now includes `channelId`.

`src/components/like-button.tsx` needs no edit if `likeVideo` handles it; verify.

- [ ] **Step 6: Run typecheck, then the test**

Run: `npm run typecheck 2>&1 | grep -c "error TS"`
Expected: `0`

Run: `node /tmp/opencode/shots/channel-ids.mjs`
Expected: `channel ids ok`

- [ ] **Step 7: Commit**

```bash
git add worker/db/schema.ts drizzle worker/likes.ts worker/playlists.ts src/lib/likes.ts src/lib/playlists.ts
git commit -m "feat: keep channel ids on likes and saved videos"
```

---

### Task 6: Watch snapshot and Continue watching

**Files:**
- Create: `src/lib/watch-progress.ts`
- Modify: `src/components/player-dock.tsx`
- Modify: `src/components/app-shell.tsx`
- Modify: `src/routes/index.tsx`
- Test: `/tmp/opencode/shots/watch-resume.mjs`

**Interfaces:**
- Consumes: `Video`, `play`, `usePlayer`.
- Produces:
  - `WatchProgress = { video: Video; positionSeconds: number; durationSeconds: number; updatedAt: number }`.
  - `readWatchProgress(): WatchProgress | null`, `saveWatchProgress(input: Omit<WatchProgress, "updatedAt">): void`, `clearWatchProgress(): void`. Key `muse-watch`.
  - `PlayerDock` prop `resumeAt: number`.
  - `play(video: Video, startAt?: number)` in `AppShell`.
  - Home Continue watching card.

- [ ] **Step 1: Write the failing test**

Create `/tmp/opencode/shots/watch-resume.mjs`:

```js
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = "http://localhost:5173";
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });

// guest, so no account data is involved
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

await page.goto(`${base}/search?q=PewDiePie`);
await page.getByRole("button", { name: /^Play / }).first().click();
await page.getByRole("complementary", { name: "Video dock" }).waitFor();
const seek = page.getByRole("slider", { name: "Seek" });
await seek.waitFor();
await page.waitForTimeout(12000);

const snapshot = await page.evaluate(() => JSON.parse(localStorage.getItem("muse-watch") ?? "null"));
assert.ok(snapshot, "watch snapshot written");
assert.ok(snapshot.positionSeconds >= 5, `position ${snapshot.positionSeconds}`);
assert.ok(snapshot.video.id);
assert.equal(await page.request.get(`${base}/api/likes`).then((r) => r.status()), 401);
console.log("snapshot: ok");

await page.getByRole("button", { name: "Close player" }).click();
await page.goto(`${base}/`);
const card = page.getByRole("button", { name: /Continue watching/ });
await card.waitFor();
await card.click();
await page.getByRole("complementary", { name: "Video dock" }).waitFor();
const resumed = Number(await page.getByRole("slider", { name: "Seek" }).inputValue());
assert.ok(resumed >= snapshot.positionSeconds - 3, `resumed at ${resumed}`);
console.log("resume: ok");

await page.getByRole("button", { name: "Close player" }).click();
await page.evaluate((saved) => {
  const next = { ...saved, positionSeconds: saved.durationSeconds - 5 };
  localStorage.setItem("muse-watch", JSON.stringify(next));
}, snapshot);
await page.goto(`${base}/`);
await page.waitForTimeout(500);
assert.equal(await page.getByRole("button", { name: /Continue watching/ }).count(), 0, "finished title hidden");
console.log("finished hidden: ok");

assert.deepEqual(errors, []);
await browser.close();
console.log("watch resume ok");
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `node /tmp/opencode/shots/watch-resume.mjs`
Expected: FAIL (`snapshot` is null).

- [ ] **Step 3: Implement `src/lib/watch-progress.ts`**

```ts
import type { Video } from "./search";

export type WatchProgress = {
  video: Video;
  positionSeconds: number;
  durationSeconds: number;
  updatedAt: number;
};

const key = "muse-watch";

export function readWatchProgress(): WatchProgress | null {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null") as WatchProgress | null;
    if (!raw || typeof raw !== "object") return null;
    if (!raw.video || typeof raw.video.id !== "string" || !raw.video.title) return null;
    if (!Number.isFinite(raw.positionSeconds) || !Number.isFinite(raw.durationSeconds)) return null;
    if (raw.durationSeconds <= 0) return null;
    return { ...raw, positionSeconds: Math.max(0, Math.min(raw.positionSeconds, raw.durationSeconds)) };
  } catch {
    return null;
  }
}

export function saveWatchProgress(input: Omit<WatchProgress, "updatedAt">) {
  if (!input.video.id || !(input.durationSeconds > 0) || !(input.positionSeconds > 0)) return;
  localStorage.setItem(key, JSON.stringify({ ...input, updatedAt: Date.now() }));
}

export function clearWatchProgress() {
  localStorage.removeItem(key);
}
```

- [ ] **Step 4: Write the snapshot from the dock and resume**

`src/components/player-dock.tsx`:
- Signature: `PlayerDock({ video, resumeAt, onClose }: { video: Video; resumeAt: number; onClose: () => void })`.
- Add refs: `resumeRef` (updated in an effect from `resumeAt`), `timeRef`, `durationRef`, `lastSaved`, `videoRef` (updated from `video`).
- `onReady` loads `playerRef.current?.loadVideoById(latestId.current, resumeRef.current || undefined)`.
- In the existing 500ms interval, after reading `nextDuration`/`nextTime`, update `timeRef`/`durationRef`; when `Date.now() - lastSaved.current >= 5000` and `!live && nextDuration > 0 && nextTime > 0`, call `saveWatchProgress({ video: videoRef.current, positionSeconds: nextTime, durationSeconds: nextDuration })` and set `lastSaved.current = Date.now()`.
- Add a cleanup effect keyed on `[video.id]` that saves the latest refs once (guarding duration > 0, position > 0, and the 24h live check). Keep it separate from the player-destroy effect.
- Do not save when `error` is set.

`src/components/app-shell.tsx`:
- Add `const [resumeAt, setResumeAt] = useState(0);`.
- `function play(item: Video, startAt = 0) { setQueue(null); setIndex(0); setResumeAt(startAt); setVideo(item); }`.
- `setResumeAt(0)` in `playPlaylist` (both branches), `syncPlaylist` (`setVideo(...)` branches), `next`, `previous`, `close`.
- Render `<PlayerDock video={video} resumeAt={resumeAt} onClose={() => setVideo(null)} />`.

- [ ] **Step 5: Add the Continue watching card to Home**

In `src/routes/index.tsx` add, above playlists:

```tsx
const [watch] = useState(readWatchProgress);
const resumable = watch && watch.durationSeconds > 0 && watch.positionSeconds < watch.durationSeconds - 10 ? watch : null;
```

When `resumable`, render a section with `<h2>Continue watching</h2>` and a single card: thumbnail, title, channel, `<progress aria-label="Watch progress" value={positionSeconds} max={durationSeconds} />`, and the position as `mm:ss of mm:ss`. The card is a `<button type="button">` that calls `play(resumable.video, resumable.positionSeconds)`; put "Continue watching" in its accessible name (`aria-label={`Continue watching ${video.title}`}`). Use `formatTime`-style helper inline or import one; the dock's `formatTime` is module-local, so write a small local `clock(seconds)`.

- [ ] **Step 6: Run typecheck, then the test**

Run: `npm run typecheck 2>&1 | grep -c "error TS"`
Expected: `0`

Run: `node /tmp/opencode/shots/watch-resume.mjs`
Expected: `watch resume ok`

- [ ] **Step 7: Commit**

```bash
git add src/lib/watch-progress.ts src/components/player-dock.tsx src/components/app-shell.tsx src/routes/index.tsx
git commit -m "feat: resume from a local watch snapshot"
```

---

### Task 7: Home feed

**Files:**
- Create: `src/lib/home.ts`
- Modify: `src/routes/index.tsx`
- Test: `/tmp/opencode/shots/home-feed.mjs`

**Interfaces:**
- Consumes: `LikedVideo`/`LikesPage` from `src/lib/likes.ts`; `VideoRow`; `play`; `usePlayer`.
- Produces:
  - `recentLikesQuery()` — `queryOptions` key `["likes", "recent"]`, `GET /likes?limit=30`, `staleTime: 30_000`.
  - `favouriteChannels(likes: LikedVideo[], limit = 6): { channelId: string; channel: string }[]` — distinct by `channelId`, skip null ids, first-seen order.

- [ ] **Step 1: Write the failing test**

Create `/tmp/opencode/shots/home-feed.mjs`:

```js
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = "http://localhost:5173";
const email = `home-feed-${Date.now()}@example.com`;
const password = "correct-horse";
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

const signUp = await context.request.post(`${base}/api/auth/sign-up/email`, {
  data: { email, password, name: "Home Feed" },
  headers: { origin: base },
});
assert.equal(signUp.status(), 200);

const seed = [
  { id: "dQw4w9WgXcQ", title: "Feed One", channel: "Rick Astley", channelId: "UCuAXFkgsw1L7xaCfnd5JJOw" },
  { id: "9bZkp7q19f0", title: "Feed Two", channel: "PSY", channelId: "UCrDkAvwZum-UTjHmzDI2iIw" },
  { id: "kJQP7kiw5Fk", title: "Feed Legacy", channel: "Luis Fonsi" },
];
for (const video of seed) {
  const response = await context.request.put(`${base}/api/likes/${video.id}`, {
    data: { title: video.title, channel: video.channel, channelId: video.channelId },
    headers: { origin: base },
  });
  assert.equal(response.status(), 200);
}

await page.goto(`${base}/`);
const liked = page.getByRole("region", { name: "Recently liked" });
await liked.waitFor();
assert.equal(await liked.getByText("Feed One").count(), 1);
assert.equal(await liked.getByText("Feed Legacy").count() >= 1, true);

const channels = page.getByRole("region", { name: "Channels you like" });
await channels.waitFor();
assert.equal(await channels.getByRole("link", { name: /Rick Astley/ }).count(), 1);
assert.equal(await channels.getByText("undefined").count(), 0);
assert.equal(await channels.getByText("Luis Fonsi").count(), 0, "legacy like without a channel id is skipped");
console.log("signed-in home: ok");

const guest = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const guestPage = await guest.newPage();
let accountCalls = 0;
guestPage.on("request", (request) => {
  if (request.url().includes("/api/likes") || request.url().includes("/api/playlists")) accountCalls += 1;
});
await guestPage.goto(`${base}/`);
await guestPage.getByRole("link", { name: "lofi" }).waitFor();
assert.equal(accountCalls, 0, "guest home requests no account data");
await guestPage.getByRole("link", { name: "lofi" }).click();
await guestPage.waitForURL(/\/search\?q=lofi/);
console.log("guest home: ok");

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(500);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);

assert.deepEqual(errors, []);
await browser.close();
console.log("home feed ok");
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `node /tmp/opencode/shots/home-feed.mjs`
Expected: FAIL (no "Recently liked" region).

- [ ] **Step 3: Implement `src/lib/home.ts`**

```ts
export const recentLikesQuery = () =>
  queryOptions({
    queryKey: ["likes", "recent"],
    queryFn: async ({ signal }) => request<LikesPage>("/likes?limit=30", { signal }),
    staleTime: 30_000,
  });

export function favouriteChannels(likes: LikedVideo[], limit = 6) {
  const seen = new Set<string>();
  const channels: { channelId: string; channel: string }[] = [];
  for (const like of likes) {
    if (!like.channelId || seen.has(like.channelId)) continue;
    seen.add(like.channelId);
    channels.push({ channelId: like.channelId, channel: like.channel });
    if (channels.length === limit) break;
  }
  return channels;
}
```

- [ ] **Step 4: Rebuild Home**

In `src/routes/index.tsx`:

- Keep the `h1` and the snapshot card from Task 6.
- `const likes = useQuery({ ...recentLikesQuery(), enabled: Boolean(session) });`
- Video list for playback: `const recent = (likes.data?.likes ?? []).slice(0, 6).map(toVideo);`
- Sections, each `<section aria-label="…">` with an `h2` in the existing 12px semibold soft style:
  1. `Continue watching` (Task 6).
  2. `Recently liked` — only when `recent.length > 0`; a horizontal scroller (`flex gap-3 overflow-x-auto pb-1`) of compact cards (`w-56 shrink-0`) with a thumbnail play button (aspect-video, 8px radius), title (line-clamp-2, 13-14px semibold) and channel/duration line. Use `aria-label={`Play ${video.title}`}` on the thumbnail button, `play(video)` on click. While `likes.isPending` show two skeleton cards; on `likes.isError` show `role="alert"` with a "Try again" button calling `likes.refetch()`.
  3. `Channels you like` — when `favouriteChannels(likes.data?.likes ?? []).length > 0`: chips of `<Link to="/channel/$id">` with an initial circle and the channel name. Skip rows whose channel id is null (the helper does).
  4. `Your playlists` — keep the existing list, heading and states.
- Guest state: when no session and no resumable snapshot and no playlists, keep the "Nothing saved yet" copy and add `<ul aria-label="Search ideas">` of 4 chips: lofi, live sets, documentaries, piano, each `<Link to="/search" search={{ q: term }}>`. Render the same chips for a signed-in person whose library is empty. Style chips as 8px-radius bordered controls with visible focus.
- Do not fetch likes for guests (`enabled: Boolean(session)`).

- [ ] **Step 5: Run typecheck, then the test**

Run: `npm run typecheck 2>&1 | grep -c "error TS"`
Expected: `0`

Run: `node /tmp/opencode/shots/home-feed.mjs`
Expected: `home feed ok`

- [ ] **Step 6: Commit**

```bash
git add src/lib/home.ts src/routes/index.tsx
git commit -m "feat: home feed from your library"
```

---

### Task 8: Full pass, screenshots and regressions

**Files:**
- Test: `/tmp/opencode/shots/settings-*.mjs`, `likes-pagination-ui.mjs`, `touch-drag.mjs`, plus screenshots under `/tmp/opencode/shots/`.

- [ ] **Step 1: Run every new script**

Run each and expect the final "ok" line:

```bash
cd /tmp/opencode/shots && for f in search-api channel-page search-ui search-suggest channel-ids watch-resume home-feed; do printf '%s: ' "$f"; node $f.mjs > $f.log 2>&1 && tail -1 $f.log || { echo FAIL; tail -6 $f.log; }; done
```

- [ ] **Step 2: Run the regression scripts**

Run the settings suite (`settings-modal`, `settings-inplace`, `settings-shell`, `settings-profile`, `settings-theme`, `settings-sessions`, `settings-delete`, `settings-full`, `settings-fresh`, `settings-swatches`, `settings-switch-account`, `settings-review`), `likes-pagination-ui.mjs` and `touch-drag.mjs`. If any settings script is missing (the folder is throwaway), recreate a smoke version that signs in, opens the dialog from the gear, switches all four tabs, closes with Esc and checks the URL is `/`; note the recreation in the ledger.

- [ ] **Step 3: Screenshots**

Capture at 1440x900 and 390x844, light and dark for: `/search?q=lofi`, a channel page, and `/` signed in with likes. Add the phone dock open on Home. Review each against `DESIGN.md` (focus, radius, spacing, overflow, contrast).

- [ ] **Step 4: Final typecheck**

Run: `npm run typecheck 2>&1 | grep -c "error TS"`
Expected: `0`

- [ ] **Step 5: Commit any test-driven fixes, then record the ledger row**

Use the executing-plans ledger format; note the `/tmp` recreation risk if the regression scripts had to be rebuilt.
