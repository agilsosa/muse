import { Link, createFileRoute } from "@tanstack/react-router";
import { useSession } from "../lib/session";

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

      {session && <div className="mt-8 flex max-w-3xl flex-col gap-10" />}
    </div>
  );
}

export const Route = createFileRoute("/settings")({ component: SettingsPage });
