# Muse UI Redesign Plan

> **Status:** Proposal (awaiting approval before implementation)
> **Scope:** Complete layout, persistent player, rooms/friends integration, visual identity, token/customization architecture, and targeted backend metadata/invite additions.

---

## 1. Executive Summary

This redesign moves **muse** from a Zen Browser-inspired floating-dock layout to a **Unified Watch Stage + Persistent Mini-Player** architecture built on a **Warm Studio** default theme with safe, token-driven user customization.

Key shifts:
1. **One player, never reloaded:** Merge `PlayerDock` and `RoomDock` into a single `PersistentPlayerHost` mounted at the app-shell level. Solo playback, Watch view, Theater mode, Mini-player, and Watch Rooms all drive the **same** YouTube IFrame instance without reparenting or restarting playback.
2. **Rooms as a mode, Friends as ambient presence:** Starting or joining a room expands a live Room side-panel (Chat, Queue, People, and a future Activities slot) directly beside the active player. Online friends and what they're watching live in a collapsible sidebar section (and quick mobile drawer) with 1-click invite/join.
3. **Mobile-native persistent flow:** On `< 900px`, the Watch/Room view pins the 16:9 video at the top while metadata/chat/queue scroll below; browsing away docks the player into an in-flow pinned top bar so it never overlaps lists or navigation.
4. **Distinctive, customizable, zero AI-slop visual system:** Drop the outer Zen tinted frame and `Newsreader` italic headings. Move to full-bleed warm neutral surfaces, crisp 1px borders, `Instrument Sans`, OKLCH-tuned semantic tokens, and a small internal Base UI primitive layer.

---

## 2. Layout Concepts & Recommendation

### Concept A: Unified Watch Stage + Slot-Synced Mini-Player *(Recommended)*

A YouTube-familiar primary watch stage paired with a persistent mini-player that stays alive across all routes—and seamlessly morphs into a Room when friends join.

```text
DESKTOP — WATCH STAGE (Solo or Room)
┌──────────────┬───────────────────────────────────────────────────────────┐
│ muse      [≡]│  [ Search YouTube...                      ]  [●] [@you]   │
├──────────────┼───────────────────────────────────────┬───────────────────┤
│ Home         │                                       │ Up Next / Queue   │
│ Search       │                                       │ ───────────────── │
│ Library      │         16:9 YOUTUBE STAGE            │ [Chat|Queue|Ppl]  │
│ Friends   (2)│         (Single stable iframe)        │  (in Room mode)   │
│              │                                       │                   │
│ PLAYLISTS    ├───────────────────────────────────────┤ • Video / Msg 1   │
│ ▏ Lo-fi   12 │ [▶] ───●────────── 04:12 / 18:30 [⚙⛶] │ • Video / Msg 2   │
│ ▏ Synth    8 ├───────────────────────────────────────┤ • Video / Msg 3   │
│              │ Video Title                           │                   │
│ FRIENDS (2)  │ Channel Name · 124K views · 2w ago    │                   │
│ ● Alex       │ [Like] [Save] [Start Room / Invite]   │                   │
│   Watching…  │ Description (expandable)…             │ [Send message…]   │
│ ● Sam        │                                       │                   │
└──────────────┴───────────────────────────────────────┴───────────────────┘

DESKTOP — BROWSING WITH PERSISTENT MINI-PLAYER (Home / Search / Library / Friends)
┌──────────────┬───────────────────────────────────────────────────────────┐
│ muse      [≡]│  [ Search YouTube...                      ]  [●] [@you]   │
├──────────────┼───────────────────────────────────────────────────────────┤
│ Home         │  Home / Search / Library / Friends                        │
│ ...          │  ...normal full-width browsing content...                 │
│              │                                                           │
│ FRIENDS (2)  │                                    ┌────────────────────┐ │
│ ● Alex       │                                    │ [Back] [Room]  [×] │ │
│   Watching…  │                                    │  16:9 MINI VIDEO   │ │
│              │                                    │ [▶] ───●──── [🔊]  │ │
└──────────────┴────────────────────────────────────┴────────────────────┘
                                                    (User-chosen corner)
```

- **Full view (`/watch?v=...`):** 2-column stage on desktop (16:9 player + controls + metadata/description on the left; Playlist Queue / Related Videos on the right).
- **Theater mode:** Stage spans full width of main canvas; metadata + related/queue stack below.
- **In-room (`/rooms/$id` or clicking "Start room" / inviting a friend):** Same player stage stays put; right panel becomes the Room panel (Chat, Queue, People, future Games/Activities) with host controls and invite button in the stage header.
- **Mini state (navigating anywhere else):** Player shrinks smoothly to a corner mini-player (configurable: bottom-right, bottom-left, top-right) with title, play/pause, room status dot + unread count, "Return to stage" button, and close.
- **Navigation:** Persistent left rail (`240px`, collapsible to `64px` icon rail) + compact top bar with a global search input (so search is always 1 click or `/` away from anywhere).

**Trade-offs:**
- *Pros:* Instantly familiar to any YouTube user; gives solo videos a real full-size stage; clean room transition; browsing gets 100% of the viewport width.
- *Cons:* Requires slot-based geometry syncing so the single iframe moves between Watch Stage, Theater, Room, and Mini-player without DOM reparenting.

---

### Concept B: Persistent Split-Workspace (Resizable Right Stage)

The app is permanently a 2-pane workspace on desktop whenever something plays: browsing on the left (`55%`), player + room panel on the right (`45%`), with a toggle to expand the player to full-width theater.

- **Trade-offs:**
  - *Pros:* Zero mental mode switch between browsing and watching; you can search/browse while watching at medium size without shrinking to a mini-player.
  - *Cons:* Feels cramped on 1280–1440px laptops (especially when a sidebar + browsing list + video + room chat all compete for horizontal space); closely resembles the right-dock approach you already tried and disliked.

---

### Concept C: Persistent Top Theater Drawer

A collapsible player band lives at the top of the main content area above `<Outlet />`. In Watch/Room mode it fills the viewport height; when browsing, it collapses to a `240px`-tall horizontal strip with video on the left and active queue/chat on the right.

- **Trade-offs:**
  - *Pros:* Simplest DOM structure (player never leaves document flow, zero `fixed` overlap).
  - *Cons:* Eats significant vertical space while browsing search results or long playlists; awkward on shorter laptop screens (768–900px tall).

---

### Recommendation: **Concept A (Unified Watch Stage + Slot-Synced Mini-Player)**

Concept A gives video the prominence it deserves in Watch/Room mode, gives browsing the full canvas when exploring, makes Room mode feel like a natural expansion of watching, and maps cleanly to a YouTube-native mobile experience.

---

## 3. Technical Approach for Uninterrupted Persistent Playback

### The Core Browser Constraint
In all major browsers, **moving an `<iframe>` to a different parent DOM node reloads it**, interrupting playback and losing buffer/state. Therefore, the YouTube IFrame **must stay in one permanent DOM parent for the entire lifetime of playback**, regardless of route or mode.

### Architecture: Single `PersistentPlayerHost` + `PlayerSlot` Geometry Sync

```mermaid
flowchart TD
    Root["__root.tsx"] --> Shell["AppShell (never unmounts on app routes)"]
    Shell --> Store["UnifiedPlayerProvider (solo + room state)"]
    Store --> Layout["Shell Grid (Sidebar + TopBar + Main Outlet)"]
    Store --> Host["PersistentPlayerHost (fixed layer, 1 YT iframe)"]

    Layout --> Watch["/watch -> renders WatchStageSlot"]
    Layout --> Room["/rooms/$id -> renders RoomStageSlot"]
    Layout --> Browse["/, /search, /library, /friends -> no stage slot"]
    Layout --> MobileSlot["MobileMiniSlot (in-flow top strip on <900px)"]

    Watch -. "registers DOM rect" .-> Host
    Room -. "registers DOM rect" .-> Host
    MobileSlot -. "registers DOM rect" .-> Host
    Browse -. "falls back to corner mini-player" .-> Host
```

1. **Unified Player Controller (`src/lib/player-session.tsx`):**
   - Replaces the split between `PlayerProvider` ([player.tsx](file:///home/agil/Projects/muse/src/lib/player.tsx)) and `RoomSessionProvider` ([room-session.tsx](file:///home/agil/Projects/muse/src/lib/room-session.tsx))'s separate players.
   - Owns **one** `useYouTubePlayer` instance and switches its *control driver* between:
     - `mode: "solo"` — local transport, playlist queue, watch history tracking.
     - `mode: "room"` — WebSocket-synced transport (`RoomSession`), drift correction (`2s`), shared queue, host permissions.
   - **Solo → Room handoff:** When a user clicks "Start a room" or accepts a friend invite using their current video, the controller keeps the current `YT.Player` alive, connects the WebSocket, and switches the driver from `solo` to `room`. Zero iframe reload, zero audio gap.
2. **Slot Registration (`PlayerSlot`):**
   - Any layout that wants to host the video (Watch Stage, Theater Stage, Room Stage, Mobile Pinned Top Strip) renders `<PlayerSlot id="watch-stage" />`—an empty, aspect-ratio-sized placeholder in normal document flow.
   - `<PlayerSlot>` registers its `HTMLElement` ref with the player context.
   - `PersistentPlayerHost` observes that slot element with `ResizeObserver` + scroll/resize listeners (`rAF`-throttled) and positions the single video container (`position: fixed`, `transform: translate3d(x, y, 0)`, explicit `width`/`height`) directly over the slot.
   - **Eliminating scroll jank:**
     - On **desktop Watch/Room**, the stage column uses a sticky/independent scroll layout (or `scroll` listener updates transform synchronously in `rAF`), keeping the player locked tightly to its slot.
     - On **mobile Watch/Room**, the video slot is `sticky top-0` (just like the YouTube mobile app), so it doesn't even move when the user scrolls descriptions, chat, or queue below!
     - On **mobile Browsing (Mini-mode)**, `AppShell` renders `<MobileMiniSlot />` in normal flow at the top of the main column (above `<Outlet />`), so the mini-player pushes content down instead of covering it.
3. **Handling `/sign-in`:**
   - Currently [__root.tsx](file:///home/agil/Projects/muse/src/routes/__root.tsx#L17-L19) unmounts `AppShell` on `/sign-in`, killing playback.
   - **Fix:** Keep `AppShell` mounted or open Sign-In as a clean route inside the shell (with sidebar hidden) so even signing in mid-video doesn't interrupt playback.

### Direct Trade-Offs & Policy Conflicts to Call Out

- **YouTube `200×200` minimum embed rule vs. Mobile Mini-Player:**
  - `AGENTS.md` (and YouTube's embed policy) states the player should never be smaller than `200×200` and never hidden.
  - On a `375px` phone screen, a `200×200` box is huge. **Practical compromise:** In mobile mini-mode (pinned top bar), render the 16:9 video at `200px` wide × `112.5px` tall on the left (`>= 200px` width, matching YouTube mobile web's own mini-player) with title + play/pause + return/close controls in the remaining `175px` on the right. On desktop mini-mode, default to `320×180` (or `356×200` if strict `200px` height is desired).
- **No overlays drawn over the YouTube iframe:**
  - The current `RoomPlayer` draws an "Autoplay is paused" overlay *over* the iframe ([room-player.tsx](file:///home/agil/Projects/muse/src/components/room-player.tsx#L180)).
  - **Fix:** Move autoplay-blocked notices and room status banners into the control strip *below* the iframe so nothing ever covers the YouTube video surface.
- **Native Picture-in-Picture (PiP):**
  - YouTube's IFrame API does not expose `HTMLVideoElement.requestPictureInPicture()`. Cross-tab OS PiP is not possible without browser-level controls; our in-app persistent mini-player handles all in-app multitasking.

---

## 4. Rooms & Friends Integration

Rooms and Friends become first-class, ambient parts of the shell rather than isolated pages.

### Friends: Ambient Presence + 1-Click Social Actions
1. **Desktop Sidebar "Friends" Section (collapsible):**
   - Shows online friends first (up to ~6 visible, with "View all" → `/friends`), each with a subtle status indicator:
     - **Watching:** *"Alex · Watching Lofi Beats…"* (truncated)
     - **In a room:** *"Sam · In a room"*
     - **Online:** *"Jamie · Online"*
   - Hover/focus (or tap on mobile) reveals quick actions: **Watch together** (opens inline popover: *Use my video* / *Use their video* / *Invite to my current room* if you're already in one).
2. **Mobile Friends Access:**
   - Top bar includes a compact Friends pill/icon with an online count badge (plus incoming invite dot) that opens a bottom sheet / drawer so you can see who's watching or invite someone *without leaving the Watch view*.
3. **Full `/friends` Page:**
   - Remains the hub for adding friends by `@username`, managing incoming/outgoing friend requests, viewing offline friends, and removing friends.

### Rooms: A Mode of Watching, Not a Detour
1. **Seamless entry points:**
   - From the **Watch Stage action bar:** `Watch with friends` button → opens a popover to either *Invite an online friend* (sends room request or invites them into your newly-created/current room) or *Copy room link* (starts room immediately).
   - From **Friends sidebar / drawer:** 1-click *Watch together*.
   - From **Shared link (`/rooms/$id`):** Opens directly in Room mode.
2. **Room Side-Panel Architecture (built for future Games/Activities):**
   - On desktop Watch Stage, the right-hand `360px` column switches seamlessly from **Solo** (`Up Next` / `Playlist Queue`) to **Room** (`Chat` | `Queue` | `People` | future `Activities` tab).
   - **Fix existing chat bug:** Remove the `.slice(-8)` truncation in [room-dock.tsx](file:///home/agil/Projects/muse/src/components/room-dock.tsx#L100) so the full buffered room chat (`ROOM_MAX_MESSAGES`) is scrollable.
   - **Host controls & permissions:** Live cleanly inside the `People` tab + a subtle host badge in the Room header (`Copy invite`, `Invite friend`, `Leave`, `End room`).
   - **Incoming room invites (`RoomRequestAlerts`):** Upgrade from a layout-shifting top banner into a crisp, non-blocking floating toast in the top-right (or top of mobile viewport) with `Join` / `Decline`, so it never jumps the page while you're clicking something.
3. **Small Backend Additions (per 10A):**
   - `POST /api/friends/room-requests` (or extend existing endpoint): Support `roomId` so a user already in a room can invite a friend directly into that *existing* room instead of only creating a new one.
   - `GET /api/videos/:id` (in `worker/youtube/`): Fetch richer video metadata from InnerTube (`description`, `viewCount`, `publishedText`, `related: Video[]`) with short-lived caching and graceful fallback when InnerTube omits fields.

---

## 5. Key Screens & Responsive Behavior

### Desktop (`>= 900px`)
- **Persistent Top Bar (`52px`):** Sidebar collapse toggle, centered global Search bar (with recent search dropdown & `/` shortcut), active Room pill (if in a room while browsing away), and Account menu.
- **Left Sidebar (`240px` expanded / `64px` collapsed):**
  - Primary nav: `Home`, `Library` (`Liked` & `History` as quick sub-links or tabs), `Friends`. (Search is in the top bar, keeping nav focused!)
  - `Playlists` section (scrollable, with color dot + count).
  - `Friends online` section (collapsible, shows online status + what they're watching).
- **Home (`/`):**
  - *Continue Watching* (featured horizontal card with resume progress bar).
  - *Friends Watching Now* (if any friends are online & watching—1-click "Watch together" or play same video).
  - *Recently Liked* (clean 3–4 column responsive video grid, not a cramped horizontal scroll).
  - *Your Playlists* & *Channels You Like*.
  - *Empty / Guest state:* Clean welcome prompt with curated search chips and non-intrusive sign-in CTA.
- **Watch (`/watch?v=<id>`):**
  - Left column (`1fr`): 16:9 `PlayerSlot` → custom `PlayerControls` bar → Video title, channel row (avatar, name, link to `/channel/$id`), metadata (`views · date`), primary action bar (`Like`, `Save`, `Watch with friends`, `Theater`) → collapsible Description card.
  - Right column (`360px`): If playing from a playlist, shows interactive **Playlist Queue** (reorder/jump/shuffle/repeat) above **Up Next / Related Videos** (from InnerTube).
- **Room (`/rooms/$id`):**
  - Identical left column stage (player + room-aware controls + current video title/channel/actions), with a compact Room header strip above (`Host · N watching · Invite · Leave / End`).
  - Right column (`360px`): Room panel with `Chat`, `Queue` (with inline `RoomVideoPicker`), `People` (host permissions), and reserved space for future `Activities`.
- **Search (`/search?q=...`):**
  - Uses the global top search bar (pre-filled with `q`). Filter bar sits cleanly below the page header. Results show channel strip + spacious video rows with hover actions (`Play`, `Save`, `Add to room queue` when in a room!).
- **Library (`/library`), Liked (`/liked`), History (`/history`), Playlist (`/playlist/$id`), Channel (`/channel/$id`):**
  - Unified header layout, consistent video row/grid components, clean skeleton loaders, and inline retryable error states.
- **Settings:**
  - Always opens as a consistent `Dialog` (or dedicated `/settings` layout) with `Profile`, `Appearance & Layout`, `Sessions`, and `Account`—no more inconsistent redirect-to-home when closing `/settings`.

### Mobile & Narrow Width (`< 900px`)

```text
MOBILE — WATCH / ROOM VIEW               MOBILE — BROWSING WITH MINI-PLAYER
┌──────────────────────────────┐         ┌──────────────────────────────┐
│ [←]  muse         [🔍] [👥2] │         │ muse             [🔍] [👥2]  │
├──────────────────────────────┤         ├──────────────────────────────┤
│                              │         │ ┌──────────────┐ Title…      │
│      16:9 STICKY VIDEO       │         │ │ 200×112 VID  │ [▶] [⤢] [×] │
│      (Never scrolls away)    │         │ └──────────────┘ (In-flow)   │
├──────────────────────────────┤         ├──────────────────────────────┤
│ [▶] ───●──────── 04:12 [⛶]  │         │                              │
├──────────────────────────────┤         │  Scrollable Home / Search /  │
│ Video Title                  │         │  Library / Friends content   │
│ Channel · 124K views         │         │  (Never covered by player!)  │
│ [Like] [Save] [Room]         │         │                              │
├──────────────────────────────┤         │                              │
│ [Up Next] [Description]      │         │                              │
│ (or [Chat] [Queue] [People]) │         │                              │
│ ...scrollable tab body...    │         ├──────────────────────────────┤
│                              │         │ [Home] [Search] [Lib] [Frds] │
└──────────────────────────────┘         └──────────────────────────────┘
```

- **Bottom Nav (`56px` + `env(safe-area-inset-bottom)`):** 4 items with **icons AND short labels** (`Home`, `Search`, `Library`, `Friends`)—fixing the current icon-only ambiguity. Hidden in fullscreen and compact in Watch/Room view (back button returns to previous route and docks player to top mini-bar).
- **Sticky Watch/Room Video:** Full-width 16:9 stays pinned at top while metadata, related videos, or Room tabs (`Chat`, `Queue`, `People`) scroll smoothly underneath.
- **In-Flow Mini-Player:** When browsing away on mobile, the video docks into a pinned top bar above `<Outlet />` (never floating over lists or bottom nav). Tapping the title/expand returns to Watch/Room view.

---

## 6. Look & Feel: Visual Direction

### Aesthetic: **Warm Studio** (Default Theme, Built for Future Customization)
- **What we drop from Zen:** The outer tinted gradient frame (`frameSurface`), sidebar sitting on a colored gradient, muted pastel primary buttons (`bg-frame`), and `Newsreader` italic on every `h1`.
- **What we keep & elevate:** Warm, calm, paper-and-charcoal neutral surfaces (easier on the eyes than YouTube's harsh `#ffffff` / `#0f0f0f`), crisp 1px borders, restraint, and zero visual clutter.
- **How it differs from YouTube:** Calm, distraction-free chrome; no algorithmic clutter, no harsh red-on-pitch-black glare, no oversized pill soup; social presence and rooms feel woven into the studio rather than bolted on.
- **How it avoids the generic "AI-generated" look:**
  - No purple/indigo gradients, no neon glows, no frosted glassmorphism (`backdrop-blur`), no uniform cards with heavy drop shadows, no all-caps mono eyebrow labels, no emoji icons.
  - Visual hierarchy comes from **surface tonal stepping** (`bg-canvas` → `bg-surface` → `bg-elevated`), **hairline borders**, **disciplined typography**, and a **single purposeful accent color** reserved strictly for primary actions, active states, and progress indicators.

### Typography (Per 8B)
- **Primary UI & Display Font:** **`Instrument Sans`** (`@fontsource-variable/instrument-sans`) — clean geometric-humanist sans with distinctive, confident proportions that stands apart from Inter/Roboto/System defaults. *(Requires approval to add `@fontsource-variable/instrument-sans` and remove `@fontsource-variable/figtree` + `@fontsource-variable/newsreader`.)*
- **Wordmark:** Lowercase `muse` set in `Instrument Sans` weight `700`, tight tracking (`-0.04em`), paired with a minimal 16px custom geometric mark.
- **Type Scale (tokenised, sentence case everywhere):**
  - Page title (`h1`): `24px` (`1.5rem`), weight `600`, tracking `-0.025em`, line-height `1.2`
  - Video stage title: `20px` (`1.25rem`), weight `600`, tracking `-0.015em`, line-height `1.3`
  - Section heading (`h2`): `14px` (`0.875rem`), weight `600`, `--text-secondary`
  - Body / row title: `14px` (`0.875rem`), weight `400` / `600`, line-height `1.45`
  - Meta / timestamps / badges: `12px` (`0.75rem`), `font-variant-numeric: tabular-nums`

### Shape, Density, Motion & Iconography
- **Shape language:** Crisp, purposeful radii—`12px` (`--radius-lg`) for video stage/dialogs/cards, `8px` (`--radius-md`) for buttons/inputs/thumbnails, `6px` (`--radius-sm`) for compact badges/chips, `9999px` only for avatars, status dots, and range sliders.
- **Elevation:** Flat by default using 1px `--border-subtle` + subtle surface contrast. Soft shadow (`--shadow-float`) used *only* on true floating layers (desktop mini-player, popovers, dialogs, drag ghost).
- **Motion:** Fast, functional transitions (`150ms` hover/state, `200ms` panel/drawer transitions, `[0.2, 0, 0, 1]` easing). Full `prefers-reduced-motion` compliance. Use `motion` only where layout/presence animation adds clarity (drawer/popover/stage transitions).
- **Iconography:** Keep `@phosphor-icons/react`—consistent `regular` stroke weight for inactive states, `fill` for active nav/liked/play states.

---

## 7. Design Token & Customization Architecture

All UI components consume semantic CSS variables only (zero raw hex, zero hardcoded `bg-black`/`text-white` outside the dedicated `--player-*` media surface tokens).

### Token Layers (`src/styles.css`)

```css
/* 1. Surface Theme Tokens (driven by data-surface="warm|crisp|midnight" + data-mode="light|dark") */
--bg-canvas: ...;        /* Main app background */
--bg-sidebar: ...;       /* Navigation rail / secondary pane */
--bg-surface: ...;       /* Cards, inputs, room panel */
--bg-elevated: ...;      /* Popovers, dialogs, floating mini-player */
--bg-hover: ...;         /* Subtle interactive hover fill */
--bg-active: ...;        /* Selected nav/tab fill */

/* 2. Text & Border Tokens */
--text-primary: ...;     /* >= 7:1 contrast on canvas/surface */
--text-secondary: ...;   /* >= 4.5:1 contrast */
--text-muted: ...;       /* Secondary metadata / placeholders */
--border-subtle: ...;    /* Hairline structural dividers */
--border-strong: ...;    /* Inputs, interactive borders */

/* 3. Accent Tokens (driven by data-accent="terracotta|amber|sage|cobalt|violet|rose") */
--accent: ...;           /* Primary button, active indicator, seek fill */
--accent-hover: ...;     /* Computed via color-mix(in oklch, var(--accent) 88%, var(--text-primary)) */
--accent-subtle: ...;    /* Soft tint for selected pills/tabs */
--accent-fg: ...;        /* Guaranteed >= 4.5:1 text color on --accent */

/* 4. Semantic & Media Tokens */
--danger: ...;
--danger-fg: ...;
--status-online: ...;
--player-bg: #0c0c0d;    /* Dedicated cinema surface for video & fullscreen controls */
--player-fg: ...;

/* 5. Density Tokens (driven by data-density="comfortable|compact") */
--space-page-x: ...;     /* 32px comfortable / 20px compact */
--space-row-y: ...;      /* 10px comfortable / 6px compact */
--control-h-md: ...;     /* 36px comfortable / 32px compact */
--control-h-sm: ...;     /* 32px comfortable / 28px compact */
```

### What Users Can Customize vs. What Stays Fixed

| Customizable (Stored in `localStorage`, extensible for future sync) | Fixed (Protects visual coherence & legibility) |
|---|---|
| **Color Mode:** System / Light / Dark | Typography family (`Instrument Sans`) & type scale hierarchy |
| **Surface Palette:** Warm Studio *(default)*, Neutral Crisp, Midnight (true dark) | Core layout grammar (sidebar + top bar + watch stage) |
| **Accent Color:** 6–8 curated OKLCH accents (Terracotta, Amber, Sage, Teal, Cobalt, Plum, Rose, Monochrome) | Minimum contrast guarantees (`>= 4.5:1` text, `>= 3:1` UI) |
| **Density:** Comfortable *(default)* / Compact | Border radius system & elevation hierarchy |
| **Layout Prefs:** Default sidebar (expanded/collapsed), Default watch mode (standard/theater), Desktop mini-player corner (bottom-right / bottom-left / top-right) | Video aspect ratio (16:9) & minimum embed dimensions |

*Future-proofing:* Because surfaces (`data-surface`), mode (`data-mode`), accent (`data-accent`), and density (`data-density`) are orthogonal attributes on `<html>`, adding a future custom OKLCH hue slider or user-synced preferences requires zero component changes.

### Accessibility Baselines
- **Contrast:** Every `(surface × mode)` and `(accent × accent-fg)` pair verified to `>= 4.5:1` for text and `>= 3:1` for borders/icons/focus rings.
- **Focus States:** Universal `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]` built into the internal UI primitives.
- **Keyboard:** Global `/` focuses search, `Space`/`k` play/pause, `f` fullscreen, `t` theater mode, `m` mute, `Esc` closes popovers/dialogs. Fix the `absolute inset-0` stretched-button pattern in video rows to use clean interactive card semantics.
- **Reduced Motion:** All CSS transitions and `motion` animations honor `prefers-reduced-motion: reduce`.

---

## 8. Phased Migration Plan

Each phase leaves the app fully runnable and passing `npm run typecheck`.

### Phase 1: Design Tokens, Typography & UI Primitives (~2–3 days)
- **Goal:** Establish the new visual foundation and eliminate duplicated inline button/input styles without breaking existing layouts yet.
- **Work:**
  - Swap font packages to `@fontsource-variable/instrument-sans` (after dependency approval).
  - Replace [styles.css](file:///home/agil/Projects/muse/src/styles.css) with the full layered token system (`data-mode`, `data-surface`, `data-accent`, `data-density`).
  - Expand [theme.ts](file:///home/agil/Projects/muse/src/lib/theme.ts) into `src/lib/preferences.ts` (mode, surface, accent, density, sidebar/theater/mini-player prefs) with flash-free `initPreferences()` in `main.tsx`.
  - Create small internal primitive components in `src/components/ui/`: `Button`, `IconButton`, `Input`, `Badge`, `Surface`, `Skeleton`.
  - Update [DESIGN.md](file:///home/agil/Projects/muse/DESIGN.md) to reflect the new design system.
- **Validate:** `npm run typecheck`; visual check of all 3 surface themes × light/dark × 6+ accents × comfortable/compact density in Settings.

### Phase 2: App Shell & Persistent Unified Player Engine (~3–4 days)
- **Goal:** Ship the single uninterrupted YouTube IFrame architecture + new responsive shell (top bar, collapsible sidebar, mobile bottom nav, in-flow mobile mini-player).
- **Work:**
  - Build `src/lib/player-session.tsx` unifying solo playback and room WebSocket playback onto one `useYouTubePlayer` controller.
  - Build `src/components/player-slot.tsx` and `src/components/persistent-player-host.tsx` (slot measurement, desktop corner mini-player, mobile pinned top strip, fullscreen, theater toggle, no iframe overlays).
  - Refactor [app-shell.tsx](file:///home/agil/Projects/muse/src/components/app-shell.tsx) to the new full-bleed layout (top bar with global search, collapsible left rail, mobile bottom nav with labels, `<MobileMiniSlot />`).
  - Keep `AppShell` alive across `/sign-in` (or render sign-in cleanly without unmounting the player).
  - Retire [player-dock.tsx](file:///home/agil/Projects/muse/src/components/player-dock.tsx) and [room-player.tsx](file:///home/agil/Projects/muse/src/components/room-player.tsx) once verified.
- **Validate:** `npm run typecheck`; browser test matrix:
  - Play video → navigate Home → Search → Library → Friends → Settings → back to Watch: verify **zero audio/video hiccup** and same iframe DOM node.
  - Solo playback → click "Start room": verify video continues uninterrupted into Room mode.
  - Resize desktop ↔ mobile (`< 900px`): verify mini-player switches cleanly to pinned top strip and never covers lists/buttons.

### Phase 3: Watch Stage & Richer Video Metadata (~2–3 days)
- **Goal:** Give solo watching a true YouTube-upgrade stage with descriptions, stats, queue, and related videos.
- **Work:**
  - **Backend:** Add `worker/youtube/video.ts` + `GET /api/videos/:id` endpoint in [worker/index.ts](file:///home/agil/Projects/muse/worker/index.ts) returning `{ description, viewCount, publishedText, related: Video[] }` with defensive InnerTube parsing + cache.
  - **Frontend:** Add `src/routes/watch.tsx` (`/watch?v=...`) and `src/lib/video-detail.ts` (TanStack Query).
  - Render Watch Stage (`PlayerSlot`, `PlayerControls`, metadata, expandable description, Like/Save/Start Room/Theater actions, right-hand Playlist Queue + Related Videos).
  - Update video click handlers across Home, Search, Library, Liked, History, Playlist, and Channel to play + navigate to `/watch?v=...` (with option to stay on page if desired, or play directly into Watch).
- **Validate:** `npm run typecheck`; browser check of Watch view in standard, theater, fullscreen, and mobile sticky-top modes; test missing-field InnerTube fallback and error/retry states.

### Phase 4: Native Rooms & Ambient Friends Integration (~2–3 days)
- **Goal:** Make Rooms and Friends feel woven into the core product.
- **Work:**
  - **Backend:** Extend `POST /api/friends/room-requests` in [worker/friends.ts](file:///home/agil/Projects/muse/worker/friends.ts) to optionally invite a friend directly into an *active* `roomId`.
  - **Frontend:**
    - Refactor [room-dock.tsx](file:///home/agil/Projects/muse/src/components/room-dock.tsx) into `src/components/room-panel.tsx` (mounted in the right-hand Watch Stage column on `/rooms/$id`, with full scrollable chat—removing the 8-message cap—Queue, People, and clean tab structure for future Activities).
    - Add collapsible **Friends Online** section to the desktop sidebar and a **Friends Sheet** button to the mobile top bar, showing live "Watching …" status + 1-click invite.
    - Add **Invite friend** picker directly inside the Watch Stage / Room header.
    - Upgrade [room-request-prompt.tsx](file:///home/agil/Projects/muse/src/components/room-request-prompt.tsx) into a non-blocking floating invite toast.
- **Validate:** `npm run typecheck`; two-browser-session test (two accounts): verify presence updates, 1-click invite from sidebar, inviting into an *existing* room, uninterrupted playback when joining, full scrollable chat, and mobile room tabs below sticky video.

### Phase 5: Core Pages, Customization UI & Polish (~2–3 days)
- **Goal:** Bring every remaining route up to the new visual bar and expose full user customization.
- **Work:**
  - Redesign [index.tsx](file:///home/agil/Projects/muse/src/routes/index.tsx) (Home: Continue Watching, Friends Watching Now, Recently Liked grid, Playlists, Channels), [search.tsx](file:///home/agil/Projects/muse/src/routes/search.tsx), [library.tsx](file:///home/agil/Projects/muse/src/routes/library.tsx), [liked.tsx](file:///home/agil/Projects/muse/src/routes/liked.tsx), [history.tsx](file:///home/agil/Projects/muse/src/routes/history.tsx), [playlist.$id.tsx](file:///home/agil/Projects/muse/src/routes/playlist.$id.tsx), [channel.$id.tsx](file:///home/agil/Projects/muse/src/routes/channel.$id.tsx), [friends.tsx](file:///home/agil/Projects/muse/src/routes/friends.tsx), and [sign-in.tsx](file:///home/agil/Projects/muse/src/routes/sign-in.tsx).
  - Unify [video-row.tsx](file:///home/agil/Projects/muse/src/components/video-row.tsx) + new `VideoCard` component (fixing the stretched-button accessibility pattern and adding "Add to room queue" quick action when in a room).
  - Expand `Appearance & Layout` tab in [settings-dialog.tsx](file:///home/agil/Projects/muse/src/components/settings-dialog.tsx) with all customization controls, and fix [settings.tsx](file:///home/agil/Projects/muse/src/routes/settings.tsx) close behavior.
  - Run an accessibility + contrast + mobile viewport audit (`375px`, `768px`, `1280px`, `1440px`).
- **Validate:** `npm run typecheck`, visual pass across all routes in light/dark/midnight + comfortable/compact + mobile/desktop, plus optional unit tests (Vitest) for `preferences.ts`, `player-session` state transitions, and InnerTube video-detail parser.

---

## 9. File-Level Impact Summary

| Action | Files |
|---|---|
| **Create** | `src/lib/preferences.ts`, `src/lib/player-session.tsx`, `src/lib/video-detail.ts`, `src/components/ui/{button,icon-button,input,badge,surface,skeleton}.tsx`, `src/components/player-slot.tsx`, `src/components/persistent-player-host.tsx`, `src/components/room-panel.tsx`, `src/components/friends-sidebar.tsx`, `src/components/video-card.tsx`, `src/routes/watch.tsx`, `worker/youtube/video.ts` |
| **Refactor** | `src/styles.css`, `src/main.tsx`, `src/routes/__root.tsx`, `src/components/app-shell.tsx`, `src/components/player-controls.tsx`, `src/components/room-request-prompt.tsx`, `src/components/settings-dialog.tsx`, `src/components/video-row.tsx`, `src/routes/{index,search,library,liked,history,friends,playlist.$id,channel.$id,rooms.$id,settings,sign-in}.tsx`, `worker/index.ts`, `worker/friends.ts`, `DESIGN.md` |
| **Delete / Retire** | `src/lib/theme.ts` (replaced by `preferences.ts`), `src/lib/player.tsx` (merged into `player-session.tsx`), `src/components/player-dock.tsx` & `src/components/room-player.tsx` & `src/components/room-dock.tsx` (replaced by `persistent-player-host.tsx` + `room-panel.tsx`) |

---

## 10. Risks, Open Questions & Effort Estimate

### Key Risks
1. **Slot-sync scroll/resize jitter:** If `PersistentPlayerHost` lags behind scroll on Watch/Room pages, the video can appear to "swim" by 1 frame. **Mitigation:** Keep the video stage in a sticky/non-scrolling header on mobile and a clean sticky/split column on desktop, plus `ResizeObserver` + synchronous `rAF` transform updates.
2. **InnerTube fragility for video details:** YouTube's `getBasicInfo` / `getInfo` shapes change without notice. **Mitigation:** Strict Zod/defensive parsing in `worker/youtube/video.ts`, short-lived Worker cache, and graceful UI degradation (Watch page works completely even if description/related fail to load).
3. **Mobile keyboard + Room chat:** On iOS/Android, opening the virtual keyboard shrinks `visualViewport` while the sticky 16:9 video is pinned at top. **Mitigation:** Collapse the sticky mobile video height gracefully (or allow collapsing it to the `112px` mini-strip) while typing in Room chat.

### Small Decisions to Confirm Before Phase 1 Implementation
1. **Font dependency:** Approve adding `@fontsource-variable/instrument-sans` (and removing `@fontsource-variable/figtree` + `@fontsource-variable/newsreader`)?
2. **Click-to-play behavior:** When you click a video in Search or Home, should it always navigate to `/watch?v=...` (YouTube-style), or should clicking play while already browsing have a secondary "play in mini-player" action? *(Recommendation: default click opens `/watch?v=...`, with a hover/context button for "Add to queue" when in a room or playlist.)*

### Rough Effort Estimate
- **Phase 1 (Tokens, Font, Primitives):** 2–3 days
- **Phase 2 (Shell + Unified Persistent Player):** 3–4 days
- **Phase 3 (Watch Stage + Video Metadata API):** 2–3 days
- **Phase 4 (Native Rooms + Ambient Friends):** 2–3 days
- **Phase 5 (Remaining Pages, Customization UI, Polish):** 2–3 days
- **Total:** ~11–16 focused dev days (can be shipped incrementally phase by phase).
