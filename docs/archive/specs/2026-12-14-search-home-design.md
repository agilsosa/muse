# Search and home: channels, paging, suggestions, recent searches

## Intent

Search today answers one page of videos and forgets the term. This work makes search
feel finished: channel results and a channel page, more results as you scroll, suggestions
while typing, and recent searches. Home then becomes a real feed built from what the person
already saved, with a small local watch snapshot that lays the foundation for resume and
history later.

## What exists today

- `/api/search?q=` (`worker/index.ts:19`) validates `q` with Zod and returns
  `{ videos }` from `searchVideos` (`worker/youtube/search.ts`), cached per query for
  5 minutes in a `Map`.
- `Video` (`worker/youtube/types.ts`) has `id`, `title`, `channel`, `thumbnail`, `duration`.
- `src/routes/search.tsx` renders one list of results; each row is one `<button>` that
  plays. A "Search" heading, a form, skeleton, error and empty states are in place.
- `src/lib/search.ts` is the client fetch.
- Home (`src/routes/index.tsx`) lists playlists, with loading, error and empty states.
- Likes (`worker/likes.ts`) store `liked_video` rows without a channel id.
- The player state (video, queue, shuffle) lives in `AppShell`; the dock owns playback
  position and the YouTube iframe.

Verified against `youtubei.js` 18.3: `getSearchSuggestions`, `Search.getContinuation`,
`getChannel().getVideos()` and continuation all work with the existing client.
`getHomeFeed()` returns nothing without YouTube cookies and the `FEtrending` browse call
fails with 400, so YouTube-sourced home rows are not available.

## Goals

1. Search returns channels and videos, with more results as the person scrolls.
2. A channel page lists that channel's videos, with the same infinite scroll.
3. Suggestions appear while typing; recent searches appear on focus and on an empty search page.
4. Home shows continue watching, recently liked, channels you like, and your playlists.
5. Guests can search everything; their home shows a prompt and a few search chips.
6. Laying the foundation for a future cross-device history and resume feature.

## Non-goals

- No subscribing, no YouTube sign-in, no YouTube playlists tab on the channel page.
- No channel search paging: channels appear on the first result page only.
- No cross-device history, no server-side watch progress, no "resume on another device".
- No search result filters (date, duration, type) and no search history across devices.
- No changes to playback besides the saved position used by continuation.

## Anti-goals

- A home page that looks like generic recommendations the person never asked for.
- Suggestion text from the network treated as anything other than plain text.
- New dependencies for infinite scroll or comboboxes.

## Constraints

- `AGENTS.md`: only `worker/youtube/` imports `youtubei.js`; Worker validates input with
  Zod; every user-data query filters by session user id; server data lives in TanStack Query.
- `DESIGN.md`: sentence case, Newsreader italic only for page titles, visible focus rings,
  no identical-card grids with icon/heading/blurb, 150-250ms transitions, no shadows.
- Existing patterns: `useInfiniteQuery` is available with TanStack Query; local storage is
  already used for the theme (`src/lib/theme.ts`).

## Approaches considered

### Search paging

- **A. Cache the `Search` instance per query and page by offset (picked).** On each request
  the Worker looks up (or rebuilds) the feed and walks continuations until it covers the
  requested offset. Response keeps the same shape as likes: `nextOffset`. Pros: no token
  plumbing, one implementation, client stays simple. Cons: a cold isolate re-walks earlier
  pages; page fetches are sequential.
- **B. Stateless continuation token passed by the client.** The library does not expose the
  raw token cleanly; it hides the endpoint inside parsed nodes. Rejected: fragile private
  access for little gain.
- **C. Fetch every page server-side on the first request.** Rejected: unbounded work and
  memory for a long query.

### Suggestions

- **A. Worker proxy to YouTube's suggest endpoint (picked).** `/api/search/suggest?q=`,
  cached for 60 seconds, coerced to plain strings (the API returns a mix of strings and
  `{ text, startIndex }` objects). Debounced 200ms on the client.
- **B. Local-only suggestions from recent searches.** Rejected: no new terms, so it teaches
  nothing.

### Recent searches

- **A. localStorage, last 8, newest first (picked).** Matches the theme pattern, no schema,
  works for guests.
- **B. D1 per user.** Rejected: not requested, and a table plus endpoints for a list the
  browser can keep.

### Channel page

- **A. Header plus that channel's videos with infinite scroll (picked).** Enough for "who is
  this and what do they make".
- **B. Tabs for videos, playlists and shorts.** Rejected: needs YouTube-account features and
  more parsing for no requested payoff.

### Home feed

- **A. Library home (picked).** Continue watching, recently liked, channels you like from
  saved likes, playlists. Guests get the prompt and search chips.
- **B. A plus curated "popular now" rows.** Rejected: generic rows that read like
  recommendations muse cannot stand behind.
- **C. A plus a server-side watch history table and cross-device resume.** Deferred, not
  rejected. Approach A persists a local watch snapshot so that C only replaces the data
  source and adds a table.

## Design

### 1. Worker: search, suggestions, channels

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

Mapping details (`worker/youtube/search.ts`):
- Videos take `channelId` from `video.author.id` when present.
- A channel card takes `id` from `channel.id ?? channel.author.id`, `name` from
  `channel.author.name`, `subscribers` from `channel.subscribers` or
  `channel.subscriber_count`, both stringified defensively.
- Channel cards are collected on offset 0 only.
- Cache shape: `Map<normalizedQuery, { at: number; feed: Search; pages: Video[][]; channels: Channel[] }>`,
  TTL 5 minutes, capped at 50 queries (oldest dropped). Walk `feed.getContinuation()` until
  `pages` cover the requested offset, storing each page. If YouTube runs out, return
  `nextOffset: null`.

`worker/index.ts`:

- `GET /api/search?q=&offset=` -> `{ videos, channels, nextOffset }`. Zod: `q` trimmed
  1-100, `offset` integer 0-500 default 0. Errors keep the existing 400/502 shape.
- `GET /api/search/suggest?q=` -> `{ suggestions: string[] }`. Zod: `q` 1-100. Coerce
  entries to strings, drop empties, dedupe, cap 8. Errors return `{ suggestions: [] }` with
  200: a suggestion failure must never break typing. Cache 60 seconds, capped at 100 queries.

`worker/youtube/channel.ts` (new): `getChannelPage(id, offset)` returns the same
`{ videos, channels: [], nextOffset }`. Cache `Map<id, { at, tab: Channel; pages: Video[][] }>`,
TTL 5 minutes. Header data comes from `metadata` (`title`, `avatar`) with the tab's video
list. A separate `getChannelHeader(id)` is not needed: `/api/channels/:id` returns header and
page 0 together.

`worker/index.ts`: `GET /api/channels/:id?offset=` -> `{ channel: { id, name, thumbnail },
videos, nextOffset }`. Zod id: `/^[\w-]{10,64}$/`. An unknown or unreachable channel returns
404 with `{ error }`. A real channel with no videos returns 200 with its header and an empty
`videos` array, so the page can show "No videos yet".

### 2. Channel ids travel with saved videos

Schema (`worker/db/schema.ts`): add nullable `channelId: text("channel_id")` to
`liked_video` and to `playlist_item`. Run `npm run db:generate`, then `npm run db:local`.
Existing rows keep null, and Home simply skips them when collecting channels.

`worker/likes.ts`:
- PUT accepts optional `channelId` in the body (`/^[\w-]{10,64}$/`).
- The insert becomes an upsert (`onConflictDoUpdate`) that refreshes `title`, `channel`,
  `channelId`, `thumbnail` and `duration` but keeps `createdAt`, so re-liking an old row
  backfills its channel id.
- GET selects and returns `channelId`.

`worker/playlists.ts`: item POST accepts optional `channelId`, stores it, and the playlist
detail query returns it. `src/lib/playlists.ts` carries it on `PlaylistItem`, and `toVideo`
in the playlist and dock paths passes it through.

`src/components/like-button.tsx` and `save-to-playlist.tsx` send `video.channelId` when
present. Likes made from playlist playback therefore carry a channel id too.

### 3. Search page

- `src/lib/search.ts`: `fetchSearch(q, offset, signal)` -> `SearchPage`;
  `fetchSuggestions(q, signal)` -> `string[]`.
- Infinite scroll: `useInfiniteQuery` keyed `["search", q]`, `initialPageParam: 0`,
  `getNextPageParam: (page) => page.nextOffset ?? undefined`. Results are the pages
  flattened.
- A sentinel `div` observed with `IntersectionObserver` loads the next page when visible.
  A visible "Load more" button sits below the results as the accessible fallback; the
  observer clicks it. Both show a "Loading more" state; a page error shows inline with
  "Try again".
- Row structure changes so a channel name can be its own link: the thumbnail and title are
  one play button; the meta line holds the channel as a `Link` to `/channel/$id` when
  `channelId` exists, plain text otherwise, and the duration. Channel cards render first:
  avatar (or an initial circle), name, subscriber text, linking to the channel page.
- `data` with zero videos and zero channels keeps the current empty message.

### 4. Suggestions and recent searches

- `src/lib/recent-searches.ts`: `readRecentSearches()`, `rememberSearch(term)`,
  `clearRecentSearches()`. Key `muse-recent-searches`. Rules: trim, dedupe
  case-insensitively, newest first, max 8, tolerate corrupt values.
- The search form becomes a combobox: `role="combobox"` on the input with
  `aria-expanded`, `aria-controls` and `aria-activedescendant`; a `role="listbox"` of
  options. Arrow keys move, Enter picks the highlighted option (or submits the typed term),
  Escape closes the list. A picked suggestion submits immediately and is remembered.
- The list shows one kind of thing at a time: while the term is empty the list holds recent
  searches; as soon as the person types, it holds suggestions only (200ms debounce, stale
  after 60 seconds). Recent searches also render in the results area when `q` is empty, so
  they are reachable without focusing the field. Recent searches get a "Clear" button.
- On submit the term is remembered and the URL becomes `/search?q=term`. Tabs and the URL
  do not change while paging.

### 5. Channel page

- New route `src/routes/channel.$id.tsx`, worker endpoint above, `useInfiniteQuery` with the
  same paging pattern.
- Header: avatar, `h1` with the channel name, and a "Videos" section heading. No subscribe
  button.
- Rows reuse the search video row (thumbnail, title, channel-free meta with duration) and
  play on click.
- `worker/youtube/channel.ts` lives beside `search.ts`; the route never imports
  `youtubei.js`.

### 6. Home feed

New client module `src/lib/home.ts`:
- `recentLikesQuery()` -> `["likes", "recent"]` calling `/api/likes?limit=30` (signed-in only).
- `favouriteChannels(likes)` -> up to 6 distinct `{ channelId, channel }` in first-seen order,
  skipping rows without a channel id.

`src/routes/index.tsx` renders, in order, only what has content:
1. **Continue watching** (foundation): card with thumbnail, title, channel, a progress bar
   from the watch snapshot; clicking resumes at the saved position. Shown to guests too,
   because the snapshot lives on their device, not in an account. Hidden when there is no
   snapshot or when the position is within 10 seconds of the end.
2. **Recently liked**: up to 6 likes as thumbnail rows/cards, linking to playback.
3. **Channels you like**: chips with an initial circle and the channel name, linking to
   `/channel/$id`.
4. **Your playlists**: the existing section, kept as-is.

Guests see Continue watching when they have a local snapshot, then the existing empty state
plus 4 search chips ("lofi", "live sets", "documentaries", "piano") linking to `/search?q=`.
Signed-in people with nothing saved keep the current "Your library is empty" copy, now with
the same chips.

Rows are horizontal scrollers on narrow screens, not a card grid; each row keeps a heading in
sentence case. Skeleton rows appear while the likes query loads; its error shows a retry
without breaking the rest of the page.

### 7. Watch snapshot foundation for history (C)

`src/lib/watch-progress.ts`:
- `readWatchProgress()` -> `{ video: Video; positionSeconds: number; durationSeconds: number; updatedAt: number } | null`.
- `saveWatchProgress(progress)` and `clearWatchProgress()`. Key `muse-watch`. Validate shape
  and clamp position to `0..durationSeconds`; ignore corrupt values.
- `PlayerDock` writes on the existing one-second tick, throttled to every 5 seconds, plus on
  pause and on unmount. It writes only while a video is loaded and the duration is known.
- `AppShell` gains `play(item, startAt = 0)` and stores `resumeAt` beside `video`; `next`,
  `previous`, `playPlaylist` and `close` reset it to 0. `PlayerDock` receives `resumeAt` and
  uses `loadVideoById(video.id, resumeAt)` for its initial load.
- Home's Continue watching reads the snapshot on mount; clicking calls
  `play(video, positionSeconds)`.

What C changes later: swap `readWatchProgress` for a query, add a `watch_history` table keyed
by user and video, and record positions server-side. The Home section and the dock's
`resumeAt` stay.

## States

Every new surface needs loading, empty, error:
- Search first page: existing skeleton; paging: "Loading more" line and inline retry; end of
  results: nothing (no "you're all caught up" noise).
- Suggestions: silently absent on failure.
- Channel page: skeleton header and rows, retry, "No videos yet" empty.
- Home: skeletons for likes; snapshot row simply absent when empty; playlists unchanged.

## Accessibility

- Combobox follows WAI-ARIA 1.2 with `aria-activedescendant`; Escape returns focus to the
  input and closes the list.
- Channel links are real links, keyboard reachable, with visible focus rings.
- The load-more button is the keyboard fallback for infinite scroll.
- Progress uses a `<progress>` element or `role="progressbar"` with a label.
- Reduced motion: no scroll animations; skeletons respect `motion-safe`.

## Testing (throwaway Playwright in /tmp/opencode/shots)

1. Search "PewDiePie": a channel card appears, links to the channel page with videos.
2. Search a common term, scroll to the sentinel: a second page appends, offsets differ, no
   duplicates; button fallback works.
3. Suggestions: typing shows options, ArrowDown+Enter searches the picked term; Escape closes.
4. Recent searches: submit two terms, reload, focus the field, see both newest first; Clear
   empties them; corrupt localStorage does not crash.
5. Channel page: header, videos, scroll loads more, back returns to search results.
6. Home signed in: continue watching after playing and reloading, recently liked, channels
   from likes, playlists.
7. Home guest: prompt and chips; no account data requested (`/api/likes` not called).
8. Phone 390x844: no horizontal overflow on search, channel page and home.
9. Regressions: settings modal suite, likes smoke, touch smoke.

## My calls (builder may keep or flag)

- localStorage for recent searches and the watch snapshot; no schema for either.
- Channels on the first search page only.
- Channel page shows videos only, no subscriber count in the header.
- Suggestions fail silently.
- Combobox never mixes suggestions with recent searches.
- Guests get Continue watching from their own device.
- Likes from playlists count because `playlist_item` carries a channel id; legacy rows
  without one are skipped until re-liked.
- Home rows: continue watching, recently liked, channels, playlists, in that order.
- No new dependencies; `IntersectionObserver` and `useInfiniteQuery` cover paging.

## What's left to the builder

Task breakdown, exact file list, test-first order, and the commit sequence belong in the plan.
