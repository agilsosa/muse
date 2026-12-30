# Settings Modal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the settings page into a tabbed modal that opens over the current page, while keeping `/settings` links working.

**Architecture:** One `SettingsDialog` component owns Base UI `Dialog` + `Tabs` and renders the four existing sections, each moved into a tab panel. The `/settings` route renders it for deep links; the app shell renders the same component from a gear button with local open state. Delete closes the dialog before navigating.

**Tech Stack:** React 19, TanStack Router, Base UI (`Dialog`, `Tabs`), Tailwind v4, existing TanStack Query code.

**Spec:** `docs/superpowers/specs/2026-12-14-settings-modal-design.md`

## Global Constraints

- No new dependencies. Use `@base-ui/react` `Dialog` and `Tabs`.
- Keep the four sections' behaviour unchanged: profile name, theme, sessions, delete.
- Guests never see account data; `/settings` shows the sign-in prompt inside the modal.
- `npm run typecheck` must pass before a task is done.
- Tests are throwaway Playwright scripts in `/tmp/opencode/shots`, written with `node:assert/strict`.
- Follow `DESIGN.md`: 12px panel radius, 8px controls, 150–250ms transitions, visible focus, no shadows.

## Review Focus

- Back button and deep links: `/settings?tab=sessions` must open that tab; Esc must leave `/` when the URL opened the dialog.
- Gear-opened modal must not change the URL or lose the page behind it.
- Focus: closing returns to the gear; tabs are arrow-key operable.
- Phone: the dialog must fill the height without horizontal overflow, tabs still reachable.
- Delete: modal must be gone before `/sign-in` renders; a second tab must not crash.

---

### Task 1: Tabbed dialog rendered by the `/settings` route

**Files:**
- Create: `src/components/settings-dialog.tsx`
- Modify: `src/routes/settings.tsx` (move the four sections; route becomes a thin opener)
- Test: `/tmp/opencode/shots/settings-modal.mjs`

**Interfaces:**
- Produces:
  - `export type SettingsTab = "profile" | "appearance" | "sessions" | "account"`
  - `export function SettingsDialog({ open, onClose, initialTab }: { open: boolean; onClose: () => void; initialTab?: SettingsTab }): JSX.Element`
- Consumes: `useSession`, `authClient`, `saveTheme`, `themes`, `useQueryClient` as today.

- [ ] **Step 1: Write the failing test** `/tmp/opencode/shots/settings-modal.mjs`

Sign in as `ava@example.com` / `correct-horse`, then assert:

```js
await page.goto(`${base}/settings`);
const dialog = page.getByRole("dialog");
await dialog.waitFor();
assert.equal(await dialog.getByRole("tab").count(), 4);
assert.equal(await dialog.getByRole("tab", { name: "Profile" }).getAttribute("aria-selected"), "true");
assert.equal(await dialog.getByLabel("Display name").isVisible(), true);

await dialog.getByRole("tab", { name: "Sessions" }).click();
assert.equal(await dialog.getByRole("list", { name: "Active sessions" }).count(), 1);
assert.equal(await dialog.getByLabel("Display name").count(), 0);

await page.goto(`${base}/settings?tab=sessions`);
await page.getByRole("dialog").waitFor();
assert.equal(await page.getByRole("tab", { name: "Sessions" }).getAttribute("aria-selected"), "true");

await page.keyboard.press("Escape");
await page.waitForURL(`${base}/`);
assert.equal(await page.getByRole("dialog").count(), 0);

// guest deep link: prompt inside the dialog, no account fields
await browser.newContext().then(async (guest) => {
  const guestPage = await guest.newPage();
  await guestPage.goto(`${base}/settings`);
  await guestPage.getByRole("dialog").waitFor();
  await guestPage.getByRole("heading", { name: "Settings need an account" }).waitFor();
  assert.equal(await guestPage.getByLabel("Display name").count(), 0);
});
```

Phone check at `390x844`: dialog bounding box height is at least 800, `document.documentElement.scrollWidth <= innerWidth`, four tabs visible.

- [ ] **Step 2: Run it and confirm it fails**

Run: `node /tmp/opencode/shots/settings-modal.mjs`
Expected: FAIL, `getByRole('dialog')` times out (page has no dialog yet).

- [ ] **Step 3: Create `src/components/settings-dialog.tsx`**

Move `ProfileSection`, `AppearanceSection`, `SessionsSection`, `DeleteSection` and `describeAgent` from `src/routes/settings.tsx` unchanged, except:
- `DeleteSection` gains an `onDeleted: () => void` prop and calls `onDeleted()` instead of `navigate({ to: "/sign-in" })`; it no longer imports `useNavigate`.
- Export `SettingsTab` and `SettingsDialog` with the interface above.

Structure:

```tsx
<Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
  <Dialog.Portal>
    <Dialog.Backdrop className="fixed inset-0 bg-ink/40 transition-opacity duration-200" />
    <Dialog.Popup className="fixed inset-x-0 bottom-0 top-0 flex flex-col overflow-hidden bg-panel p-0 wide:inset-auto wide:left-1/2 wide:top-1/2 wide:h-[min(80dvh,640px)] wide:w-[min(92vw,760px)] wide:-translate-x-1/2 wide:-translate-y-1/2 wide:rounded-xl">
      <div className="flex items-center justify-between px-6 py-4 sm:px-8">
        <Dialog.Title className="font-serif text-2xl italic">Settings</Dialog.Title>
        <Dialog.Close aria-label="Close settings" className="grid size-8 place-items-center rounded-lg text-ink-soft hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
          <X size={18} aria-hidden />
        </Dialog.Close>
      </div>
      <Tabs.Root defaultValue={initialTab ?? "profile"} className="flex min-h-0 flex-1 flex-col">
        <Tabs.List aria-label="Settings sections" className="flex gap-1 overflow-x-auto px-4 sm:px-6">
          {tabs.map((tab) => (
            <Tabs.Tab key={tab.id} value={tab.id} className="...">
              {tab.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 sm:px-8">
          <Tabs.Panel value="profile">...</Tabs.Panel>
          <Tabs.Panel value="appearance">...</Tabs.Panel>
          <Tabs.Panel value="sessions">...</Tabs.Panel>
          <Tabs.Panel value="account">...</Tabs.Panel>
        </div>
      </Tabs.Root>
    </Dialog.Popup>
  </Dialog.Portal>
</Dialog.Root>
```

- Signed-in panels render the moved sections. `initialTab` only sets the starting tab.
- `sessions` panel passes `currentToken` and `userId` from `useSession()`.
- `account` panel renders `DeleteSection email onDeleted={() => { onClose(); navigate({ to: "/sign-in" }); }}` — keep `useNavigate` here, not in `DeleteSection`.
- Guest branch: heading `Settings need an account`, the existing copy and Sign in link; no tabs.
- Loading branch: the existing `role="status" aria-label="Loading settings"` skeleton.
- Phone sizing comes from the classes above; desktop gets a centered panel.

- [ ] **Step 4: Make `src/routes/settings.tsx` a thin opener**

```tsx
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SettingsDialog, type SettingsTab } from "../components/settings-dialog";

const tabs = ["profile", "appearance", "sessions", "account"] as const;

function SettingsRoute() {
  const navigate = useNavigate();
  const { tab } = Route.useSearch();
  return (
    <SettingsDialog
      open
      initialTab={tab}
      onClose={() => navigate({ to: "/" })}
    />
  );
}

export const Route = createFileRoute("/settings")({
  validateSearch: (search: Record<string, unknown>): { tab?: SettingsTab } => ({
    tab: tabs.includes(search.tab as SettingsTab) ? (search.tab as SettingsTab) : undefined,
  }),
  component: SettingsRoute,
});
```

Route renders only the dialog; the backdrop covers the shell.

- [ ] **Step 5: Run typecheck and the test**

Run: `npm run typecheck` — expect no `error TS`.
Run: `node /tmp/opencode/shots/settings-modal.mjs` — expect `settings modal ok`.
Screenshot `/tmp/opencode/shots/settings-modal-light.png` and `/tmp/opencode/shots/settings-modal-phone.png`; check against `DESIGN.md`.

- [ ] **Step 6: Commit**

```bash
git add src/components/settings-dialog.tsx src/routes/settings.tsx
git commit -m "feat: render settings as a tabbed dialog"
```

---

### Task 2: Open the dialog in place from the shell

**Files:**
- Modify: `src/components/app-shell.tsx` (gear link becomes a button; dialog state)
- Test: `/tmp/opencode/shots/settings-inplace.mjs`

**Interfaces:**
- Consumes: `SettingsDialog` from Task 1.
- Produces: no new exports; shell-local `settingsOpen` state.

- [ ] **Step 1: Write the failing test** `/tmp/opencode/shots/settings-inplace.mjs`

```js
// signed in, on the liked page
await page.goto(`${base}/liked`);
await page.getByRole("button", { name: "Settings" }).click();
await page.getByRole("dialog").waitFor();
assert.equal(new URL(page.url()).pathname, "/liked");
assert.equal(await page.getByRole("tab", { name: "Profile" }).isVisible(), true);

await page.keyboard.press("Escape");
await page.waitForTimeout(200);
assert.equal(await page.getByRole("dialog").count(), 0);
assert.equal(new URL(page.url()).pathname, "/liked");
assert.equal(await page.getByRole("button", { name: "Settings" }).evaluate((el) => el === document.activeElement), true);
```

Also assert the bottom-bar gear opens it at `390x844`, and that `/settings` deep links still open it (from Task 1).

- [ ] **Step 2: Run it and confirm it fails**

Run: `node /tmp/opencode/shots/settings-inplace.mjs`
Expected: FAIL, `getByRole('button', { name: 'Settings' })` finds no button (gear is a link).

- [ ] **Step 3: Implement in `src/components/app-shell.tsx`**

- Add `const [settingsOpen, setSettingsOpen] = useState(false);`.
- Replace the Settings `<Link>` with:

```tsx
<button
  type="button"
  onClick={() => setSettingsOpen(true)}
  aria-label="Settings"
  className="flex items-center gap-3 rounded-lg px-3 py-2 text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
>
  <Gear size={18} weight="regular" aria-hidden />
  <span className="hidden text-sm font-semibold wide:inline">Settings</span>
</button>
```

- Render `<SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />` beside the layout, inside the shell.
- Delete flow already closes the dialog through `onDeleted`, then navigates to `/sign-in`; verify the shell dialog does not stay mounted over the sign-in page.

- [ ] **Step 4: Run typecheck and the test**

Run: `npm run typecheck` — no `error TS`.
Run: `node /tmp/opencode/shots/settings-inplace.mjs` — expect `settings in place ok`.
Run: `node /tmp/opencode/shots/settings-modal.mjs` — still green.

- [ ] **Step 5: Commit**

```bash
git add src/components/app-shell.tsx
git commit -m "feat: open settings over the current page"
```

---

### Task 3: Full pass and regressions

**Files:**
- Modify: `/tmp/opencode/shots/settings-profile.mjs`, `settings-theme.mjs`, `settings-sessions.mjs`, `settings-delete.mjs`, `settings-full.mjs`, `settings-fresh.mjs`, `settings-swatches.mjs`, `settings-switch-account.mjs`, `settings-shell.mjs`
- Test: same scripts

- [ ] **Step 1: Update each script for the dialog**

Every script that loads `/settings` must wait for `getByRole("dialog")`, then click the owning tab before asserting: Profile default, `Appearance` tab, `Sessions` tab, `Account` tab. `settings-shell.mjs` now opens the gear button and asserts no theme controls in the sidebar while the dialog is closed.

- [ ] **Step 2: Run every settings script**

Run each with `node`; all exit 0. Expected final lines: `profile ok`, `appearance ok`, `sessions ok`, `delete ok`, `settings full ok`, `old session still works: ok`, `theme picks preview: ok`, `switch account ok`, `settings shell ok`.

- [ ] **Step 3: Run the regression scripts**

Run: `node /tmp/opencode/shots/likes-pagination-ui.mjs` and `node /tmp/opencode/shots/touch-drag.mjs`.
Expected: both exit 0 with `errors: none`.

- [ ] **Step 4: Screenshot pass**

Capture light, dark and phone (`390x844`) with a tab open, plus the phone dialog scrolled to the Account tab. Check: no horizontal overflow, dialog height fits, tabs scroll rather than wrap, focus ring visible on the gear and the active tab.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "test: settings modal full pass"
```

(Only if tracked files changed; test scripts live in `/tmp`.)
