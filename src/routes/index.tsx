import { Link, createFileRoute } from "@tanstack/react-router";
import { useSession } from "../lib/session";

function Home() {
  const { data: session } = useSession();

  return (
    <div className="flex min-h-full flex-col px-6 py-8 sm:px-10 sm:py-10">
      <h1 className="font-serif text-4xl italic leading-tight">Home</h1>

      <div className="flex flex-1 items-center justify-center py-12">
        <div className="max-w-[38ch]">
          <h2 className="text-base font-semibold">
            {session ? "Your library is empty" : "Nothing saved yet"}
          </h2>
          <p className="mt-2 text-ink-soft">
            {session
              ? "Videos you like and playlists you make will show up here. The search that fills it comes next."
              : "Browse and watch without an account. Sign in when you want to like videos and build playlists."}
          </p>
          {!session && (
            <Link
              to="/sign-in"
              className="mt-4 inline-flex h-9 items-center rounded-lg bg-frame px-4 text-sm font-semibold transition-[filter] duration-150 hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/")({ component: Home });
