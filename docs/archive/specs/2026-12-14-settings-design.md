# Settings: profile, appearance, sessions, delete account

Date: 2026-12-14
Status: approved by the user in chat

## Intent

Give a signed-in muse user one place to change their display name, pick the frame color and light/dark mode, see and revoke their sessions, and delete their account. Today the theme controls sit in the sidebar footer and there is no settings surface at all.

## Goals

- One `/settings` page with Profile, Appearance, Sessions and Delete account sections.
- Theme controls move out of the sidebar footer into Appearance.
- Sessions list shows device, IP, last seen and which one is this browser, with revoke per session and "sign out other sessions".
- Account deletion with an explicit typed-email confirmation, instant and irreversible.

## Non-goals

- Email change, password change, password reset, email verification. Email delivery is not configured.
- Avatar or image upload.
- OAuth accounts, session device names beyond a user-agent label.
- Deleting individual playlists or likes from this page.

## Constraints

- Better Auth 1.7.30, already installed. Core endpoints `update-user`, `list-sessions`, `revoke-session`, `revoke-sessions`, `delete-user` are used through `authClient`.
- `deleteUser` is disabled by default; enable it in `worker/auth.ts`.
- Deleting a user cascades to `playlist`, `playlist_item`, `liked_video` through existing foreign keys. Better Auth removes `session` and `account` rows.
- Theme values live in `localStorage` (`src/lib/theme.ts`); the app applies them in `app-shell.tsx`.
- Sessions require a session; guests visiting `/settings` go to `/sign-in`.
- `DESIGN.md` wins over any design skill. Server data goes in TanStack Query.

## Approaches considered

1. **One settings page, four sections.** One route, four headings. Chosen: smallest surface, everything fits one screen on desktop, one nav link.
2. **Tabbed sub-routes** (`/settings/profile`, `/settings/sessions`, ...): more routes and more nav state for the same content.
3. **Two pages**, settings plus a separate sessions page: splits account data that is read together.

Theme controls on both the sidebar and settings was offered; the user asked for the sidebar copy to be removed, so they move.

## Design

- `src/routes/settings.tsx`: guarded page. No session renders a sign-in prompt with a link, matching the Liked page.
- Sidebar: a Settings nav link with a gear icon, only when signed in, after Liked. The frame-color group and dark-mode button leave the sidebar. Name, email and sign out stay.
- Profile: name input (`1..60` after trim) and Save, calling `authClient.updateUser({ name })`, then invalidate `["session"]`. Email shown read-only with a note that email change needs email delivery.
- Appearance: same four frame swatches and the light/dark toggle, now on this page. No theme context is added: the settings page reads the applied values from `document.documentElement.dataset` and writes with `saveTheme`. The sidebar keeps no theme state or controls. Same local storage keys and behavior.
- Sessions: TanStack Query key `["sessions"]` calling `authClient.listSessions()`. Rows: device/OS label from the user agent (fallback: the raw string in `title`), IP, last active (`updatedAt`), "This device" badge when the token matches the current session. Revoke per row, and "Sign out other sessions" calling `revokeSessions()`. Every action invalidates `["sessions"]`. Errors show in the section with a retry.
- Delete account: danger zone. Typed email must match before the button enables. `authClient.deleteUser()` then clear the query cache, then go to `/sign-in`. Failure keeps the page and shows the error.
- Loading, empty and error states for sessions, and an error state for profile save and delete.

## Verification

- `npm run typecheck`.
- Playwright: move theme, switch color, reload keeps it; rename shows in the sidebar; two sessions list, revoke one, other stays signed in; delete on a throwaway account, then its email cannot sign in; guest sees the prompt.
- Delete test uses a new account, not `ava@example.com`.
