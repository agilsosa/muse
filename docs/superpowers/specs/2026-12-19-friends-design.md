# Friends and live watch-together design

Date: 2026-12-19

## Intent

Add a friends system to muse. Signed-in people can find each other by unique username, send and accept friend requests, remove friends, see which video a friend is watching live, and ask a friend to start a room together using either person's current video.

## Goals

- Unique usernames that can be chosen at sign-up and changed later.
- Friend requests by username, with accept, decline, and cancel.
- Mutual friends list. Either person can remove a friend.
- Live presence: friends see the video another friend currently has open in a player, or that they are in a room, or that they are online/idle. Offline friends show as offline.
- Live room requests from a friend, choosing whose current video starts the room. Requests expire after two minutes and only work while both people are online.
- Accepting a room request creates a normal room, joins the accepter, and brings the requester in as host.

## Non-goals

- No watch history sharing. Presence is live only, never historical.
- No offline notifications, push notifications, or persistent room-request inbox.
- No blocking, reporting, or friend suggestions.
- No group rooms from one request; it is one requester and one friend.
- No syncing of friends or presence to YouTube.

## Constraints

- Follow `DESIGN.md`: neutral panels, sentence case, existing frame controls, no shadows.
- Validate all input with Zod. Every user-data query filters by the session user id.
- Validate friend relationships on every presence read and room request.
- Keep server data in TanStack Query.
- Do not expose emails to other users.
- Existing user and session tables belong to Better Auth. Regenerate Better Auth/Drizzle files instead of hand-editing generated files.
- No new dependency is needed: Better Auth already includes the username plugin.

## Current state

- Accounts have a display `name` and unique `email` only (`worker/db/auth-schema.ts`). `name` is free-form and not unique.
- Rooms use a Durable Object created with `c.env.ROOM.getByName(id).initialize(...)` (`worker/rooms.ts`) and joined by navigating to `/rooms/$id`, which calls `enterRoom`.
- Private watch progress lives in `watch_history`; it is historical and is not used by this feature.
- The app shell owns the solo player state and room session, and renders sidebar/bottom navigation (`src/components/app-shell.tsx`).

## Chosen approach: D1 heartbeat and polling

The app sends a signed-in presence heartbeat every 20 seconds while visible and immediately when the player, room, or page visibility changes. Presence is a row in D1 with a timestamp. A presence row counts as online while its timestamp is at most 90 seconds old. The longer window tolerates browser throttling in hidden tabs (about one timer per minute) without making a hidden tab look offline.

`GET /api/friends` returns friends, presence, friend requests, and room requests in one response. The client polls it every 5 seconds while signed in. This adds no WebSocket, Durable Object, or background Worker.

Alternatives considered:

- Presence Durable Object with WebSockets: instant updates, but adds a new DO class, fan-out, and reconnect handling for little gain over a 5-second poll.
- In-memory Worker presence: not reliable across isolates and misses users outside rooms.

## Usernames

Use Better Auth's `username` plugin in `worker/auth.ts`.

- Canonical `username` is lowercase, unique, 3–24 characters, matching `^[a-z0-9_]+$`.
- `displayUsername` keeps the casing the person typed. UI shows `@displayUsername`; lookup uses lowercase `username`.
- Username is changeable, not immutable. Friendships reference user ids, so changing a username never breaks friendships or requests.
- New sign-ups require a username and pass it to `authClient.signUp.email({ name, email, password, username })`.
- Settings → Profile gets a username field. Save uses Better Auth's update-user endpoint. A taken username produces a readable error.
- Existing accounts have `null` username after migration. They still sign in and use everything else, but the Friends page prompts them to choose a username before adding or accepting friends. Until then they cannot be found or requested by username.
- Map Better Auth username validation/taken errors to plain sentences such as `That username is taken.` and `Use 3 to 24 letters, numbers, or underscores.`

## D1 schema

Add to `worker/db/schema.ts` (and regenerate the Drizzle migration):

- `friendship`
  - `user_id` -> `user.id`, cascade
  - `friend_id` -> `user.id`, cascade
  - `created_at`
  - primary key `(user_id, friend_id)`, index on `friend_id`
  - Store one row in each direction so listing friends is a simple indexed query.
- `friend_request`
  - `from_user_id`, `to_user_id` -> `user.id`, cascade
  - `created_at`
  - primary key `(from_user_id, to_user_id)`, index on `to_user_id`
- `user_presence`
  - `user_id` primary key -> `user.id`, cascade
  - `video_json` nullable text, validated as a `Video` (`videoSchema` from `worker/room-schema.ts`)
  - `in_room` boolean
  - `updated_at` integer milliseconds
- `room_request`
  - `id` text UUID primary key
  - `from_user_id`, `to_user_id` -> `user.id`, cascade
  - `source` text: `sender` or `accepter`
  - `created_at`, `expires_at` integer milliseconds
  - `room_id` nullable text, `accepted_at` nullable integer milliseconds
  - index on `to_user_id` and `from_user_id`

Pending room request: `room_id IS NULL AND expires_at > now`. Accepted notification: `room_id IS NOT NULL AND accepted_at + 300s > now`. Stale rows can be deleted opportunistically when a friends response is built or a request is touched.

## Presence

- Client heartbeat: `PUT /api/friends/presence` with `{ video: Video | null, inRoom: boolean }`. Upsert `user_presence` for the session user with `updated_at = now`.
- Heartbeat runs while signed in: every 20 seconds, immediately when the active video, room, or page visibility changes, and when the page becomes visible. Video is the open solo player's video when no room is active; when in a room, use the room's current playback video (or `null`). `inRoom` is true while the room session is active, even if the room has no video.
- Presence is one row per user, so multiple tabs share it and the latest heartbeat wins. A background tab with a different video can briefly overwrite the active tab's video until that tab's next heartbeat.
- On sign out, best-effort delete presence (`DELETE /api/friends/presence`). Unload does not need a separate handler because the row expires.
- A row is online only when `now - updated_at <= 90000`. Offline or missing rows never expose `video` or `inRoom`.
- Presence is only returned for accepted friends of the session user. No endpoint returns another user's email.

Status shown for a friend:

- Has live video: `Watching <title>` (with channel below if room).
- In a room with no video: `In a room`.
- Otherwise online: `Online`.
- Not fresh: `Offline`.

Paused players still count as the open video; no separate paused state is needed.

## Friends API (`worker/friends.ts`, mounted at `/api/friends`)

All routes require a session (`401` otherwise). All path/body input uses Zod. Reuse `videoSchema` for presence video.

- `GET /` returns:
  - `username`: session user's current username or `null`
  - `friends`: accepted friends with `id`, `name`, `username`, `online`, `video`, `inRoom`
  - `incomingFriendRequests`: pending requests to the session user
  - `outgoingFriendRequests`: pending requests from the session user
  - `incomingRoomRequests`: pending unexpired requests to the session user, with requester summary, `source`, `expiresAt`
  - `outgoingRoomRequests`: pending unexpired requests from the session user, plus accepted ones within the 5-minute notification window, with recipient summary, `source`, `expiresAt`, `roomId`
- `POST /requests` body `{ username }`: trim and lowercase. Must have own username set. Target must exist, not be self, not already a friend, and have no pending request in either direction. Inserts a request and returns `201`. Unknown username returns a generic `No account with that username.`
- `POST /requests/:userId/accept`: `:userId` is the requester. Only the recipient can accept a pending request. In one D1 batch, insert both friendship rows and delete pending requests in both directions. Return the friend summary.
- `DELETE /requests/:userId`: delete a pending request in either direction between the session user and `:userId` (decline incoming or cancel outgoing). Return `204`.
- `DELETE /:userId`: remove both friendship rows and any pending requests between the two users. Return `204`.
- `PUT /presence`: upsert presence. `DELETE /presence`: delete session user's row.
- `POST /room-requests` body `{ friendId, source: "sender" | "accepter" }`: target must be an accepted friend with fresh presence. The session user may have only one outgoing room request that is pending or accepted-but-unacknowledged; another returns `409` with `You already have a room request waiting.` Insert with `id = crypto.randomUUID()`, `expires_at = now + 120000`. Return the request.
- `POST /room-requests/:id/accept`: only the recipient, pending and unexpired. If the requester's presence is no longer fresh, delete the request and return `410` with `That request expired.` Resolve the chosen video at acceptance time from the chosen user's presence (`sender` = requester, `accepter` = session user); if that presence has no video, start with `null`. Create the room with `crypto.randomUUID()` and `c.env.ROOM.getByName(id).initialize({ id, hostId: fromUserId, hostName, video, positionSeconds: 0, playing: video !== null, rate: 1 })`. Delete other pending room requests addressed to the accepter (silent decline). Mark `room_id`, `accepted_at`, and return `{ roomId }`.
- `DELETE /room-requests/:id`: sender cancels a pending request, recipient declines a pending request, or requester acknowledges an accepted request after joining or when already in that room. Return `204`.

Limits and edge cases:

- Room request TTL is 120 seconds. Accepted-room notification window is 5 minutes or until the requester acknowledges it. Presence freshness is 90 seconds.
- Sending a room request while the chosen side is idle is allowed; accepting then opens an empty room.
- The requester client tracks handled request ids in memory and navigates to `/rooms/$roomId` once per accepted request, then acknowledges it with `DELETE` once the room session is active in that room. This prevents repeated navigation on reload or repeated polls.
- If the requester does not come back within 5 minutes, the notification expires; the accepter stays in the created room under normal room cleanup rules.
- If the requester is no longer online when the room is created, acceptance returns `410` and deletes the request.
- A user can receive several pending room requests. The prompt shows one at a time, oldest first; after Accept or Decline the next appears. Accepting one silently drops the remaining pending requests to that user.

## Client design

- Server functions/query options in `src/lib/friends.ts`, query key `["friends"]`, polling 5 seconds only when signed in. Mutations invalidate `["friends"]`; username changes also invalidate `["session"]`.
- Presence heartbeat hook mounted once in `AppShellContent`. It reads solo `video` and the active room snapshot; it runs only for signed-in users.
- Add `/friends` route (`src/routes/friends.tsx`) and a Friends link (UsersThree icon) in desktop sidebar and mobile bottom navigation.
- Friends page, within the main panel and reading as one calm list, not card grids:
  1. Username prompt when the account has no username, linking to Settings → Profile.
  2. Add friend form: username field and `Send request` button with inline error/success.
  3. Incoming friend requests: name, `@username`, Accept and Decline.
  4. Outgoing friend requests: name, `@username`, Cancel.
  5. Friends list: avatar initial, display name, `@username`, live status, a `Watch together` button, and a `Remove` action. Removing asks for inline confirmation (`Remove friend?` with Remove and Cancel) before deleting, with an inline error if it fails.
  6. Clicking `Watch together` on an online friend opens an inline choice: `Use my video` or `Use <name>'s video`, with a note that an idle side opens an empty room. Sending shows `Waiting for <name>…` and a Cancel action. Offline friends have the action disabled. Only one outgoing room request can be waiting at a time.
  7. Loading, error with retry, and empty states for each section.
- Global incoming room request prompt rendered from `AppShellContent`: a compact fixed panel/banner (above bottom navigation on mobile, not covering players) with `"<Name> wants to watch together"`, a line saying `Using your video` or `Using their video`, Accept and Decline. When several are pending, show the oldest; after Accept or Decline, advance to the next remaining request. Accept navigates to the returned room; an error updates the prompt or clears it with a short message. Expired requests disappear on the next poll.
- Accepted outgoing request: when `outgoingRoomRequests` contains an accepted entry with `roomId` that was not handled, navigate to `/rooms/$roomId`, which joins through the existing route. Once that room is active, acknowledge the request with `DELETE /api/friends/room-requests/:id`; if it is already the active room, acknowledge without navigating.
- Sign-up form adds a required Username field on account creation. Settings → Profile adds username edit with `@` prefix and explains it is how friends add you.
- Account menu may show `@username` under display name when set; omit when null.
- Use existing control, panel, focus-ring, and 150–250ms transition styles. Respect reduced motion.

## Files likely touched

- `worker/auth.ts`, `src/routes/sign-in.tsx`, `src/components/settings-dialog.tsx`
- `worker/db/schema.ts`, regenerated `worker/db/auth-schema.ts` and `drizzle/`
- new `worker/friends.ts`, `worker/friends-schema.ts`, mounted in `worker/index.ts`
- new `src/lib/friends.ts`, `src/routes/friends.tsx`, `src/components/room-request-prompt.tsx` (or inside shell)
- `src/components/app-shell.tsx`, `src/lib/room-session.tsx` only if presence/room-request joining needs room state already available there
- integration tests under existing local test pattern for: username uniqueness/change, friend request lifecycle, presence freshness and friend-only visibility, room request expiry/accept with sender vs accepter video, room-request host assignment/empty fallback.

## Verification

- `npm run typecheck`
- `npm run db:generate` then local migration after schema change
- Integration tests for the flows above against the local Worker: use local Node integration scripts against the dev Worker like the existing room/queue checks, with no new test dependency or runner. Do not add a dependency.
- Try in browser: sign-up username, change username, add/accept/remove friend, two-account presence, both room-request source choices, expiry while waiting, idle/empty-room fallback. Browser tooling was previously unavailable; if still unavailable, state that clearly.

## Left to builder

- Exact Drizzle column/table naming style and migration mechanics.
- Whether `GET /api/friends` uses a single joined query or a small set of parallel D1 queries; response shape above is fixed.
- How to word and place the fixed room-request prompt within the existing shell spacing so it stays clear of the floating dock and mobile navigation.
- Test harness details and seed helpers for two signed-in accounts, within the no-new-dependency constraint.
