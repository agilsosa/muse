# Settings modal — design

## Intent

Settings work better as a lightweight overlay than a destination. The user
wants to change a name, theme, session or account without leaving the page
they are on, and four stacked sections read better as tabs than as a long
scroll.

## Goals

- Open settings from the sidebar gear (bottom bar on phone) over the current
  page, without navigating away from it.
- Four tabs: Profile, Appearance, Sessions, Account.
- Close with Esc, backdrop click or a close button; focus returns to the gear.
- Keep `/settings` as a real URL so deep links still work. A link can choose
  the tab with `?tab=`.
- Phone: full-height sheet with tabs along the top.
- Deleting the account closes the modal and lands on `/sign-in`.
- Guests never see account data: the deep link shows the sign-in prompt inside
  the modal.

## Non-goals

- Changing any behaviour inside the four sections.
- Nested settings pages or new settings.
- URL updates while switching tabs (only the deep-link entry point reads
  `?tab=`).

## Approaches considered

1. **Route-only modal.** Keep the gear as a link; `/settings` renders the
   dialog. Smallest diff, but closing lands on Home even when settings was
   opened from Search or Liked.
2. **App-level modal with a route for deep links.** The app shell owns the open
   state and renders the dialog. The gear opens it in place; `/settings` opens
   the same dialog on load. Chosen: keeps the page behind the modal and keeps
   links working, at the cost of one state value in the shell.
3. **Unrouted modal only.** Drop `/settings`. Rejected: breaks existing links
   and the route convention.

## Decisions

- Base UI `Dialog` and `Tabs` (already installed) provide focus trap, Esc,
  backdrop click and arrow-key tabs.
- `src/routes/settings.tsx` keeps the four section components; the dialog moves
  to `src/components/settings-dialog.tsx`. The route becomes a thin opener.
- Tab state is local. `?tab=` is read once when the route opens the dialog;
  switching tabs does not rewrite the URL.
- Gear is a button in the shell, not a link. Deep link closes with
  `navigate({ to: "/" })`; gear-opened closes in place.
- Delete keeps its typed-email confirmation and calls `onClose` before
  navigating to `/sign-in`.

## Left to the builder

- Exact dialog sizing and tab styling, within `DESIGN.md`.
- Whether the backdrop uses the existing frame tint or a neutral dim.
