import { Moon, Sun } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "../lib/auth";
import { useSession } from "../lib/session";
import { saveTheme, themes, type Mode, type Theme } from "../lib/theme";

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
      <h2 className="text-[12px] font-semibold text-ink-soft">Appearance</h2>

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

function ProfileSection({ name, email }: { name: string; email: string }) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(name);
  const [saved, setSaved] = useState(name);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const trimmed = value.trim();
  const disabled = pending || trimmed.length === 0 || trimmed === saved;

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

  return (
    <section>
      <h2 className="text-[12px] font-semibold text-ink-soft">Profile</h2>

      <form onSubmit={save} className="mt-3 flex flex-col gap-2">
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

      <p className="mt-3 text-[13px] text-ink-soft">
        {email}
        <span className="block">Email changes need email delivery, which muse does not have yet.</span>
      </p>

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
        <h2 className="text-[12px] font-semibold text-ink-soft">Sessions</h2>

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

function DeleteSection({ email }: { email: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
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
      navigate({ to: "/sign-in" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete the account.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section>
      <h2 className="text-[12px] font-semibold text-danger">Delete account</h2>

      <p className="mt-2 text-[13px] text-ink-soft">
        This deletes your playlists, likes and sessions. It cannot be undone.
      </p>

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
            className="h-9 w-64 max-w-full rounded-lg border border-line bg-transparent px-3 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          />
        </div>

        <button
          type="button"
          onClick={remove}
          disabled={!armed || pending}
          className="h-9 rounded-lg border border-danger/50 px-4 text-sm font-semibold text-danger transition-colors duration-150 hover:bg-danger/10 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
        >
          Delete account
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

function SettingsPage() {
  const { data: session, isPending } = useSession();

  return (
    <div className="flex min-h-full flex-col px-6 py-8 sm:px-10 sm:py-10">
      <h1 className="font-serif text-4xl italic leading-tight">Settings</h1>

      {isPending && (
        <div role="status" aria-label="Loading settings" className="mt-8 motion-safe:animate-pulse">
          <div className="h-4 w-24 rounded bg-line" />
          <div className="mt-4 h-9 w-64 max-w-full rounded bg-line" />
        </div>
      )}

      {!isPending && !session && (
        <div className="flex flex-1 items-center justify-center py-12">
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
      )}

      {!isPending && session && (
        <div className="mt-8 flex max-w-3xl flex-col gap-10">
          <ProfileSection name={session.user.name} email={session.user.email} />
          <AppearanceSection />
          <SessionsSection currentToken={session.session.token} userId={session.user.id} />
          <DeleteSection email={session.user.email} />
        </div>
      )}
    </div>
  );
}

export const Route = createFileRoute("/settings")({ component: SettingsPage });
