import { Moon, Sun } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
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
              className="size-[18px] rounded-full bg-frame ring-1 ring-ink/20 ring-inset transition-transform duration-150 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-pressed:ring-2 aria-pressed:ring-ink aria-pressed:ring-offset-2 aria-pressed:ring-offset-panel"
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
            className="h-9 w-64 max-w-full rounded-lg border border-line bg-transparent px-3 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          />
          <button
            type="submit"
            disabled={disabled}
            className="h-9 rounded-lg bg-frame px-4 text-sm font-semibold transition-[filter] duration-150 hover:brightness-95 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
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

function SettingsPage() {
  const { data: session } = useSession();

  return (
    <div className="flex min-h-full flex-col px-6 py-8 sm:px-10 sm:py-10">
      <h1 className="font-serif text-4xl italic leading-tight">Settings</h1>

      {!session && (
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

      {session && (
        <div className="mt-8 flex max-w-3xl flex-col gap-10">
          <ProfileSection name={session.user.name} email={session.user.email} />
          <AppearanceSection />
        </div>
      )}
    </div>
  );
}

export const Route = createFileRoute("/settings")({ component: SettingsPage });
