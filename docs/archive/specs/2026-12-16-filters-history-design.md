# Search filters, watch history, and server recent searches

## Intent

Search can narrow results with YouTube's filters. Signed-in people get their watch
position and history on every device, plus the same recent searches anywhere. Guests keep
the current local snapshot and local recent searches.

## Goals

1. Search filters for upload date, duration, sort order, features, and result type, kept
   in the URL and included in the cache key.
2. Server-side watch history and progress keyed by user and video, with a History page,
   per-row delete, and Clear history.
3. Continue watching reads server progress when signed in; guests keep `localStorage`.
4. Recent searches stored server-side when signed in, local for guests.

## Non-goals

- No Shorts, playlist, or movie result cards. Type offers All, Videos, Channels only.
- No migration of a guest's local snapshot or recent searches on sign-in.
- No offline queue or conflict resolution: newest write wins per row.
- Signed-in activity is never written to `localStorage`; signing out clears the guest
  snapshot and user query caches.
- No changes to playback besides reading and writing server positions.

## Constraints

- Only `worker/youtube/` imports `youtubei.js`; the Worker validates input with Zod and
  filters every user-data query by the session's user id.
- Server data lives in TanStack Query; generated Drizzle files are not edited by hand.
- No new dependencies. Reuse existing patterns from likes, playlists, and search.
- `DESIGN.md`: sentence case, visible focus rings, 150-250ms transitions, no shadows.

## Approaches considered

### Search filters UI

- **A. Inline filter bar under the search field (picked).** Five compact controls:
  Type, Date, Duration, Sort as single selects; Features as a popover with checkboxes.
  Filters live in the URL. On narrow screens the bar scrolls horizontally. A Clear button
  appears when any filter is active. Filter changes replace the current history entry.
- **B. All filters in one popover behind a Filters button.** Fewer visible controls, but
  hides active filters and adds clicks for common date/duration changes.

### Watch history storage

- **A. One `watch_history` row per user + video, plus `recent_search` (picked).** Upsert
  moves a video to the top; one row serves both Continue watching and History.
- **B. Separate tables for history events and progress.** More rows and joins for no
  benefit; a person only needs the latest position per video.

## Design

### 1. Worker: search filters

`worker/index.ts` validates query params with Zod:

| Param | Values | Default |
|---|---|---|
| `type` | `all`, `video`, `channel` | `all` |
| `date` | `any`, `today`, `week`, `month`, `year` | `any` |
| `duration` | `any`, `short`, `medium`, `long` | `any` |
| `sort` | `relevance`, `popularity` | `relevance` |
| `features` | comma list of `hd`, `4k`, `hdr`, `subtitles`, `live`, `cc`, `3d`, `360`, `vr180`, `location`, `purchased` | empty |

Invalid filter values return 400 with a readable error, matching the existing search
route. The `cc` feature is labelled "Creative Commons" (not captions). `worker/youtube/search.ts` maps these to `youtubei.js` `SearchFilters`:
`type` to `type`, `date` to `upload_date` (`any` omitted), `duration` (`short` ->
`under_three_mins`, `medium` -> `three_to_twenty_mins`, `long` -> `over_twenty_mins`,
`any` omitted), `sort` to `prioritize`, and features to `Feature[]` using the library's
names (`cc` -> `creative_commons`, numbers stay strings). Unknown feature keys are rejected
at the route.

Cache key is the lowercased query plus the canonical filter string. The feed is created
with these filters. Continuations stay attached to that feed. `channels` are returned on
the first page only for `type` `all` or `channel`; `type` `video` returns no channels.
`nextOffset` behavior stays as it is.

### 2. Search UI

`src/lib/search.ts` gains a `SearchFilters` type, defaults, and query-string helpers.
Filters are validated and normalized in the `/search` route's `validateSearch`; unknown
values fall back to defaults. Non-default filters are written to the URL; defaults are
omitted. `fetchSearch` sends all active filters; the infinite query key includes them.
Changing a filter starts at offset 0 (new query key, no manual offset state) and uses
`replace: true` so Back leaves the results page instead of replaying each filter change.
Submitting a new search term keeps the active filters. Clear filters resets every filter
to its default and omits them from the URL.

The filter bar renders only when there is a query, directly under the search field and
above results. Single selects use styled native `<select>` elements like the dock's
speed control. Features uses a Base UI popover with checkboxes, an accessible button
label showing the active count, and a Done/close path. Single selects use native `<select>`
elements styled like the dock's speed control; Features uses a Base UI popover with
checkboxes. Each control has a visible label
or an accessible name. "Clear filters" resets all filters and hides when none are active.
Channels are hidden when `type=video`. Loading, error, empty, and Load more states keep
working; empty-state copy does not mention filters unless needed.

### 3. Worker: history and recent searches

New tables in `worker/db/schema.ts`:

- `watch_history`: `userId` (FK user, cascade), `videoId`, `title`, `channel`,
  `channelId`, `thumbnail`, `duration`, `positionSeconds`, `durationSeconds`,
  `updatedAt` (timestamp_ms). Primary key `(userId, videoId)`, index on
  `(userId, updatedAt)`.
- `recent_search`: `userId` (FK user, cascade), `termKey` (lowercased trimmed term),
  `term`, `searchedAt` (timestamp_ms). Primary key `(userId, termKey)`.

New route modules, mounted under `/api`:

- `worker/history.ts`:
  - `GET /history?limit=&offset=` — session required (401 otherwise), rows newest first,
    returns `{ items, nextOffset }`, limit max 100 default 30. Validate with Zod.
  - `PUT /history/:videoId` — body has video metadata, `positionSeconds` and
    `durationSeconds`. Validate video id shape, finite non-negative numbers,
    `durationSeconds > 0`, clamp position to `0..durationSeconds`, `durationSeconds` max
    24h. Upsert by `(userId, videoId)` updating metadata, position, duration, and
    `updatedAt = Date.now()`. Returns 204. Ignore positions `<= 0` or duration `<= 0`
    (400) so empty writes never create rows.
  - `DELETE /history/:videoId` — delete that user's row, 204 even if absent.
  - `DELETE /history` — delete all rows for the user, 204. The UI asks for confirmation
    in a Base UI alert dialog before calling this.
- `worker/recent-searches.ts`:
  - `GET /recent-searches` — session required, returns `{ terms: string[] }` newest first.
  - `POST /recent-searches` — body `{ term }`, trimmed 1..100 chars. Upsert by
    `(userId, termKey)` with display term and `searchedAt = Date.now()`, then delete the
    user's rows beyond the newest 8.
  - `DELETE /recent-searches` — clear all for the user, 204.

All queries filter by the session user id. `recent_search` and `watch_history` cascade
when the user is deleted.

### 4. Client: history and resume

`src/lib/watch-progress.ts` keeps local read/write/clear for guests. `src/lib/history.ts`
adds types, queries, and writes:

- `historyQuery()` for the History page (infinite, page size 30) and
  `continueWatchingQuery()` fetching the newest row with `limit=1` from `/history`.
- `saveServerProgress(video, positionSeconds, durationSeconds)` PUTs to
  `/history/:videoId`, swallows failures except logging, and is called only when signed
  in. `deleteHistoryItem(videoId)` and `clearHistory()` invalidate history queries.
- A row converts to `Video` like `liked.ts` does.

`PlayerDock` receives whether a session exists (or reads session). Guests keep the
existing local save behavior. Signed-in viewers save only to the server, on the same
5-second throttle and on pause/unmount. Writes use the current video id; late responses
are ignored. No UI spinner for progress writes.

`AppShell` continues to pass `resumeAt`; Home's Continue watching and History's Resume
both call `play(video, positionSeconds)`. The History route `src/routes/history.tsx`:

- Signed out: prompt to sign in, matching Liked's empty prompt.
- Loading: skeleton rows. Error: alert with retry. Empty: calm empty state explaining
  watched videos appear here.
- List rows like Liked: thumbnail, title, channel, progress bar with position/duration
  text, click to resume, and a remove button. A row within 10 seconds of its end starts
  from 0 when clicked and still shows in History. Remove shows an inline error on failure;
  Clear history opens a Base UI alert dialog with Cancel and Clear history, shows an
  error if the delete fails, and invalidates queries on success. Clear history sits beside
  the heading and is hidden when empty.
- Sidebar gains a History link with a clock-style Phosphor icon, between Liked and
  Settings, matching existing links.

Home's Continue watching: signed in uses server history (latest row). If the newest row is
finished (within 10 seconds of end), show nothing rather than scanning older rows. Guests
keep the local snapshot. Loading/error handling on Home keeps the rest of the page usable.
When Continue watching is shown, suppress the "Your library is empty" state even if there
are no likes or playlists.

### 5. Client: recent searches

`src/components/app-shell.tsx` sign-out also calls `clearWatchProgress()` and removes the
`["history"]` and `["recent-searches"]` query caches.

`src/lib/recent-searches.ts` keeps the local functions for guests and adds server calls
(`GET`, `POST`, `DELETE /recent-searches`). The search page uses a query for signed-in
users and falls back to local state for guests. Submitting a search updates local state
optimistically and, when signed in, POSTs the term; clearing updates state and DELETEs
when signed in. Server failures do not block navigating to results; the next fetch shows
the stored list. The list remains capped at 8 and rendered by the existing
`RecentSearches` component.

## States

- Search filters: controls stay usable while results load; invalid URL values normalize to
  defaults; no results and API errors keep the current states.
- History: loading, error with retry, empty, signed-out, per-row busy/remove error, clear
  error, load more.
- Continue watching: server loading shows nothing new (no layout jump), error shows
  nothing rather than breaking Home; guest local behavior unchanged.
- Recent searches: server loading shows empty until loaded; failure falls back to the
  current in-memory list; empty list hides the Recent label.

## Done means

Typecheck passes (`npm run typecheck`), schema migration generated and applied locally
(`npm run db:generate`, `npm run db:local`), search filters work through the URL and pages,
progress saves on a signed-in session and resumes in another browser context, History
remove/clear work, recent searches persist across sessions, and loading/empty/error states
were tried in a browser. No deploy.
