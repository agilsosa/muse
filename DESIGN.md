# muse design

## Idea
A calm, studio-grade YouTube interface with persistent uninterrupted playback, native watch rooms, and ambient friend presence. Familiar to any YouTube user within a minute, without algorithmic clutter or harsh chrome.

## Layout
- Full-bleed neutral surface hierarchy (`bg-canvas`, `bg-sidebar`, `bg-surface`, `bg-elevated`) separated by crisp 1px `--border-subtle` hairlines. No outer tinted frame.
- **Desktop (`>= 900px`):**
  - Top bar (`52px`) with sidebar toggle, global search bar, active room pill, and account menu.
  - Collapsible left sidebar (`240px` expanded / `64px` icon rail): Home, Library, Friends, Playlists, and collapsible online Friends presence.
  - **Solo Watch stage:** Centered Cinema-first vertical layout (`max-w-6xl`, 16:9 video capped at `75dvh`) with merged channel/action bar, compact collapsible description, optional collapsible playlist queue, and a responsive Related Videos grid below.
  - **Room stage:** 16:9 video stage + metadata/actions (including Pause-to-Draw trigger) on the left (`1fr`), paired with a `360px` right panel (Chat, Queue, People, and future Activities).
  - **Mini-player:** Navigating away from Watch/Room docks the same YouTube IFrame into a user-chosen corner (`bottom-right`, `bottom-left`, or `top-right`) without reloading.
- **Mobile (`< 900px`):**
  - Watch / Room pins the full-width 16:9 video at the top while metadata/tabs scroll below.
  - Browsing away docks the player into an in-flow pinned top strip (`200px` wide 16:9 video + controls) above content so it never covers lists or the bottom nav bar.
  - Bottom navigation bar (`56px` + safe area) with icons and short labels.

## Color & Customization
All colors live in semantic CSS variables (`src/styles.css`) driven by orthogonal `<html>` attributes:
- `data-mode`: `light` | `dark` (resolved from `system` | `light` | `dark`)
- `data-surface`: `warm` (Warm Studio default) | `crisp` (Neutral Crisp) | `midnight` (deep dark)
- `data-accent`: curated OKLCH-tuned accessible accents (`terracotta`, `amber`, `sage`, `teal`, `cobalt`, `plum`, `mono`) with guaranteed >= 4.5:1 `--accent-fg`
- `data-density`: `comfortable` | `compact`

Components never use raw hex values. Media/fullscreen surfaces use `--player-bg` and `--player-fg`.

## Typography
- **Instrument Sans Variable** for all UI, headings, and wordmark.
- Sentence case everywhere. Tabular numerals (`tabular-nums`) for timestamps, durations, and counts.
- Page title (`h1`): `24px`, weight `600`, tight tracking (`-0.025em`).
- Video title: `20px`, weight `600`, tracking (`-0.015em`).
- Body: `14px`, weights `400` and `600`. Meta: `12px`.

## Shape, Elevation & Motion
- Radii: `12px` (`--radius-lg`) for stages/dialogs/cards, `8px` (`--radius-md`) for controls/thumbnails, `6px` (`--radius-sm`) for badges/chips.
- Flat by default; soft shadow (`--shadow-float`) only on true floating layers (desktop mini-player, popovers, dialogs).
- Transitions of `150–200ms` (`[0.2, 0, 0, 1]`). Always respect `prefers-reduced-motion`.

## Do not
- Purple-blue gradients, neon glow, glassmorphism (`backdrop-blur`)
- Uniform card grids with soft shadows everywhere
- All-caps eyebrow labels, emoji as icons, gradient text
- Overlays drawn on top of the YouTube iframe

## Always
- Visible focus ring (`outline-accent`), full keyboard navigation
- Text contrast >= 4.5:1 across all surface × mode × accent combinations
- Single stable YouTube IFrame mount across all navigation and solo ↔ room transitions
