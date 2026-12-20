import { Dialog } from "@base-ui/react/dialog";
import { Tabs } from "@base-ui/react/tabs";
import { Moon, Sun, X } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient, mapUsernameError } from "../lib/auth";
import { useSession } from "../lib/session";
import { saveTheme, themes, type Mode, type Theme } from "../lib/theme";

export const settingsTabIds = ["profile", "appearance", "sessions", "account"] as const;

export type SettingsTab = (typeof settingsTabIds)[number];

const tabs: { id: SettingsTab; label: string }[] = [
  { id: "profile", label: "Profile" },
  { id: "appearance", label: "Appearance" },
  { id: "sessions", label: "Sessions" },
  { id: "account", label: "Account" },
];

function AppearanceSection() {
  const [theme, setTheme] = useState<Theme>(
    () => (document.documentElement.dataset.theme as Theme) ?? "coral",
  );
  const [mode, setMode] = useState<Mode>(
    () => (document.documentElement.dataset.mode as Mode) ?? "light",
  );

  function pickTheme(next: Theme) {
    setTheme(next);
    saveTheme(next, mode);
  }

  function toggleMode() {
    const next = mode === "dark" ? "light" : "dark";
    setMode(next);
    saveTheme(theme, next);
  }

  return (
    <section>
      <h2 className="text-[12px] font-semibold text-ink-soft">Frame color</h2>

      <div className="mt-3 flex items-center gap-3">
        <div role="group" aria-label="Frame color" className="flex items-center gap-2">
          {themes.map((item) => (
            <button
              key={item.id}
              type="button"
              data-theme={item.id}
              aria-label={`${item.label} frame`}
              aria-pressed={theme === item.id}
              onClick={() => pickTheme(item.id)}
              className={`size-[18px] rounded-full ${item.tone} ring-1 ring-ink/20 ring-inset transition-transform duration-150 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-pressed:ring-2 aria-pressed:ring-ink aria-pressed:ring-offset-2 aria-pressed:ring-offset-panel`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={toggleMode}
          aria-label={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          className="grid size-8 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {mode === "dark" ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
        </button>
      </div>
    </section>
  );
}

function ProfileSection({
  name,
  email,
  username,
  displayUsername,
}: {
  name: string;
  email: string;
  username?: string | null;
  displayUsername?: string | null;
}) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(name);
  const [saved, setSaved] = useState(name);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const initialUsername = displayUsername ?? username ?? "";
  const [usernameValue, setUsernameValue] = useState(initialUsername);
  const [savedUsername, setSavedUsername] = useState(initialUsername);
  const [usernamePending, setUsernamePending] = useState(false);
  const [usernameMessage, setUsernameMessage] = useState<string | null>(null);
  const [usernameError, setUsernameError] = useState<string | null>(null);

  const trimmed = value.trim();
  const disabled = pending || trimmed.length === 0 || trimmed === saved;

  const trimmedUsername = usernameValue.trim();
  const usernameDisabled =
    usernamePending || trimmedUsername.length === 0 || trimmedUsername === savedUsername;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;

    setPending(true);
    setMessage(null);
    setError(null);

    try {
      const result = await authClient.updateUser({ name: trimmed });
      if (result.error) throw new Error(result.error.message);
      setSaved(trimmed);
      setMessage("Name saved.");
      await queryClient.invalidateQueries({ queryKey: ["session"] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your name.");
    } finally {
      setPending(false);
    }
  }

  async function saveUsername(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (usernameDisabled) return;

    if (!/^[A-Za-z0-9_]{3,24}$/.test(trimmedUsername)) {
      setUsernameError("Use 3 to 24 letters, numbers, or underscores.");
      setUsernameMessage(null);
      return;
    }

    setUsernamePending(true);
    setUsernameMessage(null);
    setUsernameError(null);

    try {
      const result = await authClient.updateUser({
        username: trimmedUsername.toLowerCase(),
        displayUsername: trimmedUsername,
      });
      if (result.error) {
        const mapped = mapUsernameError(result.error.message, result.error.code);
        throw new Error(mapped ?? result.error.message ?? "Could not save your username.");
      }
      setSavedUsername(trimmedUsername);
      setUsernameMessage("Username saved.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["session"] }),
        queryClient.invalidateQueries({ queryKey: ["friends"] }),
      ]);
    } catch (cause) {
      setUsernameError(
        cause instanceof Error ? cause.message : "Could not save your username.",
      );
    } finally {
      setUsernamePending(false);
    }
  }

  return (
    <section className="flex flex-col gap-6">
      <div>
        <form onSubmit={save} className="flex flex-col gap-2">
          <label htmlFor="display-name" className="text-sm font-semibold">
            Display name
          </label>
          <div className="flex gap-2">
            <input
              id="display-name"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              maxLength={60}
              autoComplete="name"
              className="h-9 w-64 min-w-0 max-w-full rounded-lg border border-line bg-transparent px-3 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            />
            <button
              type="submit"
              disabled={disabled}
              className="h-9 shrink-0 whitespace-nowrap rounded-lg bg-frame px-4 text-sm font-semibold transition-[filter] duration-150 hover:brightness-95 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Save name
            </button>
          </div>
        </form>

        {message && (
          <p role="status" className="mt-2 text-[13px] text-ink-soft">
            {message}
          </p>
        )}

        {error && (
          <p role="alert" className="mt-2 text-[13px] text-danger">
            {error}
          </p>
        )}
      </div>

      <div>
        <form onSubmit={saveUsername} className="flex flex-col gap-2">
          <label htmlFor="profile-username" className="text-sm font-semibold">
            Username
          </label>
          <div className="flex gap-2">
            <div className="flex h-9 w-64 min-w-0 max-w-full items-center rounded-lg border border-line bg-transparent px-3 text-sm transition-colors duration-150 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink">
              <span aria-hidden className="select-none text-ink-soft">
                @
              </span>
              <input
                id="profile-username"
                value={usernameValue}
                onChange={(event) => setUsernameValue(event.target.value)}
                minLength={3}
                maxLength={24}
                autoComplete="username"
                className="min-w-0 flex-1 bg-transparent pl-0.5 text-sm outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={usernameDisabled}
              className="h-9 shrink-0 whitespace-nowrap rounded-lg bg-frame px-4 text-sm font-semibold transition-[filter] duration-150 hover:brightness-95 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Save username
            </button>
          </div>
        </form>

        <p className="mt-2 text-[13px] text-ink-soft">
          Friends use your username to find and add you.
        </p>

        {usernameMessage && (
          <p role="status" className="mt-2 text-[13px] text-ink-soft">
            {usernameMessage}
          </p>
        )}

        {usernameError && (
          <p role="alert" className="mt-2 text-[13px] text-danger">
            {usernameError}
          </p>
        )}
      </div>

      <p className="text-[13px] text-ink-soft">
        {email}
        <span className="block">Email changes need email delivery, which muse does not have yet.</span>
      </p>
    </section>
  );
}

function describeAgent(userAgent?: string | null) {
  if (!userAgent) return "Unknown device";

  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /Firefox\//.test(userAgent)
      ? "Firefox"
      : /Chrome\//.test(userAgent)
        ? "Chrome"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : null;

  const os = /Windows/.test(userAgent)
    ? "Windows"
    : /Android/.test(userAgent)
      ? "Android"
      : /iPhone|iPad|iPod/.test(userAgent)
        ? "iOS"
        : /Mac OS X/.test(userAgent)
          ? "macOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : null;

  if (!browser && !os) return "Unknown device";
  return [browser, os].filter(Boolean).join(" on ");
}

function SessionsSection({ currentToken, userId }: { currentToken: string; userId: string }) {
  const queryClient = useQueryClient();
  const sessions = useQuery({
    queryKey: ["sessions", userId],
    queryFn: async () => {
      const result = await authClient.listSessions();
      if (result.error) throw new Error(result.error.message);
      return result.data ?? [];
    },
  });
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function revoke(token: string) {
    setPending(token);
    setError(null);

    try {
      const result = await authClient.revokeSession({ token });
      if (result.error) throw new Error(result.error.message);
      await queryClient.invalidateQueries({ queryKey: ["sessions"] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not revoke the session.");
    } finally {
      setPending(null);
    }
  }

  async function revokeOthers() {
    setPending("all");
    setError(null);

    try {
      const result = await authClient.revokeOtherSessions();
      if (result.error) throw new Error(result.error.message);
      await queryClient.invalidateQueries({ queryKey: ["sessions"] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign out the sessions.");
    } finally {
      setPending(null);
    }
  }

  const rows = [...(sessions.data ?? [])].sort(
    (a, b) => Number(b.token === currentToken) - Number(a.token === currentToken),
  );

  return (
    <section>
      <div className="flex flex-wrap items-center gap-3">
        {rows.length > 1 && (
          <button
            type="button"
            onClick={revokeOthers}
            disabled={pending !== null}
            className="h-8 rounded-lg border border-line px-3 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Sign out other sessions
          </button>
        )}
      </div>

      {sessions.isPending && (
        <ul aria-label="Loading sessions" className="mt-3 motion-safe:animate-pulse">
          {[0, 1].map((row) => (
            <li key={row} className="flex flex-col gap-2 border-t border-line py-3">
              <div className="h-4 w-40 rounded bg-line" />
              <div className="h-3 w-64 rounded bg-line" />
            </li>
          ))}
        </ul>
      )}

      {sessions.isError && (
        <div role="alert" className="mt-3 text-sm">
          <p className="text-danger">{sessions.error.message}</p>
          <button
            type="button"
            onClick={() => sessions.refetch()}
            className="mt-2 rounded-lg border border-line px-3 py-1.5 font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Try again
          </button>
        </div>
      )}

      {sessions.isSuccess && rows.length === 0 && (
        <p className="mt-3 text-[13px] text-ink-soft">No active sessions.</p>
      )}

      {rows.length > 0 && (
        <ul aria-label="Active sessions" className="mt-3 divide-y divide-line">
          {rows.map((item) => (
            <li key={item.token} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <span className="truncate" title={item.userAgent ?? "Unknown device"}>
                    {describeAgent(item.userAgent)}
                  </span>
                  {item.token === currentToken && (
                    <span className="shrink-0 rounded-full bg-ink/5 px-2 py-0.5 text-[11px] font-semibold text-ink-soft">
                      This device
                    </span>
                  )}
                </p>
                <p className="mt-0.5 truncate text-[12px] text-ink-soft">
                  Last active {new Date(item.updatedAt).toLocaleString()} ·{" "}
                  {item.ipAddress || "Unknown IP"}
                </p>
              </div>

              {item.token !== currentToken && (
                <button
                  type="button"
                  onClick={() => revoke(item.token)}
                  disabled={pending !== null}
                  className="h-8 shrink-0 rounded-lg border border-line px-3 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  Revoke session
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {rows.length === 1 && (
        <p className="mt-3 text-[13px] text-ink-soft">No other sessions.</p>
      )}

      {error && (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

function DeleteSection({ email, onDeleted }: { email: string; onDeleted: () => void }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const armed = value.trim().toLowerCase() === email.trim().toLowerCase();

  async function remove() {
    if (!armed || pending) return;

    setPending(true);
    setError(null);

    try {
      const result = await authClient.deleteUser({});
      if (result.error) throw new Error(result.error.message);
      queryClient.clear();
      onDeleted();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete the account.");
    } finally {
      setPending(false);
    }
  }

  function cancel() {
    setConfirming(false);
    setValue("");
    setError(null);
  }

  return (
    <section>
      <h2 className="text-[12px] font-semibold text-danger">Delete account</h2>

      <p className="mt-2 text-[13px] text-ink-soft">
        This deletes your playlists, likes and sessions. It cannot be undone.
      </p>

      {!confirming && (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="mt-3 h-9 rounded-lg border border-danger/50 px-4 text-sm font-semibold text-danger transition-colors duration-150 hover:bg-danger/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
        >
          Delete account
        </button>
      )}

      {confirming && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="delete-email" className="text-sm font-semibold">
              Type your email to confirm
            </label>
            <input
              id="delete-email"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              autoComplete="off"
              autoFocus
              className="h-9 w-64 max-w-full rounded-lg border border-line bg-transparent px-3 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            />
          </div>

          <button
            type="button"
            onClick={remove}
            disabled={!armed || pending}
            className="h-9 rounded-lg bg-danger px-4 text-sm font-semibold text-panel transition-[filter] duration-150 hover:brightness-110 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
          >
            Permanently delete account
          </button>

          <button
            type="button"
            onClick={cancel}
            disabled={pending}
            className="h-9 rounded-lg border border-line px-4 text-sm font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Cancel
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

function SettingsBody({
  onClose,
  initialTab,
}: {
  onClose: () => void;
  initialTab?: SettingsTab;
}) {
  const navigate = useNavigate();
  const { data: session, isPending } = useSession();

  if (isPending) {
    return (
      <div role="status" aria-label="Loading settings" className="px-6 py-5 motion-safe:animate-pulse sm:px-8">
        <div className="h-4 w-24 rounded bg-line" />
        <div className="mt-4 h-9 w-64 max-w-full rounded bg-line" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex flex-1 items-center justify-center px-6 py-10 sm:px-8">
        <div className="max-w-[38ch]">
          <h2 className="text-base font-semibold">Settings need an account</h2>
          <p className="mt-2 text-ink-soft">
            Sign in to change your profile, the theme and your sessions.
          </p>
          <Link
            to="/sign-in"
            className="mt-4 inline-flex h-9 items-center rounded-lg bg-frame px-4 text-sm font-semibold transition-[filter] duration-150 hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <Tabs.Root
      defaultValue={initialTab ?? "profile"}
      className="flex min-h-0 flex-1 flex-col"
    >
      <Tabs.List
        aria-label="Settings sections"
        className="flex shrink-0 gap-1 overflow-x-auto px-4 py-1 sm:px-6"
      >
        {tabs.map((tab) => (
          <Tabs.Tab
            key={tab.id}
            value={tab.id}
            className="shrink-0 rounded-lg px-3 py-2 text-[13px] font-semibold text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink data-active:bg-frame-active data-active:text-ink"
          >
            {tab.label}
          </Tabs.Tab>
        ))}
      </Tabs.List>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 sm:px-8">
        <Tabs.Panel value="profile">
          <ProfileSection
            name={session.user.name}
            email={session.user.email}
            username={session.user.username}
            displayUsername={session.user.displayUsername}
          />
        </Tabs.Panel>
        <Tabs.Panel value="appearance">
          <AppearanceSection />
        </Tabs.Panel>
        <Tabs.Panel value="sessions">
          <SessionsSection currentToken={session.session.token} userId={session.user.id} />
        </Tabs.Panel>
        <Tabs.Panel value="account">
          <DeleteSection
            email={session.user.email}
            onDeleted={() => {
              onClose();
              navigate({ to: "/sign-in" });
            }}
          />
        </Tabs.Panel>
      </div>
    </Tabs.Root>
  );
}

export function SettingsDialog({
  open,
  onClose,
  initialTab,
}: {
  open: boolean;
  onClose: () => void;
  initialTab?: SettingsTab;
}) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 bg-black/40 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed inset-x-0 bottom-0 top-0 flex flex-col overflow-hidden bg-panel transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 wide:inset-auto wide:left-1/2 wide:top-1/2 wide:max-h-[min(80dvh,640px)] wide:w-[min(92vw,760px)] wide:-translate-x-1/2 wide:-translate-y-1/2 wide:rounded-xl">
          <div className="flex shrink-0 items-center justify-between px-6 py-4 sm:px-8">
            <Dialog.Title className="font-serif text-2xl italic">Settings</Dialog.Title>
            <Dialog.Close
              aria-label="Close settings"
              className="grid size-8 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <X size={18} aria-hidden />
            </Dialog.Close>
          </div>

          <SettingsBody onClose={onClose} initialTab={initialTab} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
