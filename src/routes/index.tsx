import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { playlistTone, playlistsQuery } from "../lib/playlists";
import { useSession } from "../lib/session";

function Home() {
  const { data: session } = useSession();
  const playlists = useQuery({ ...playlistsQuery(), enabled: Boolean(session) });

  return (
    <div className="flex min-h-full flex-col px-6 py-8 sm:px-10 sm:py-10">
      <h1 className="font-serif text-4xl italic leading-tight">Home</h1>

      {session && playlists.isPending && (
        <ul aria-label="Loading playlists" className="mt-8 max-w-3xl motion-safe:animate-pulse">
          {[0, 1].map((row) => (
            <li key={row} className="flex items-center gap-3 py-3">
              <div className="h-4 w-1 rounded-full bg-line" />
              <div className="h-4 w-48 rounded bg-line" />
            </li>
          ))}
        </ul>
      )}

      {session && playlists.isError && (
        <div role="alert" className="mt-8 text-sm">
          <p className="text-danger">{playlists.error.message}</p>
          <button
            type="button"
            onClick={() => playlists.refetch()}
            className="mt-3 rounded-lg border border-line px-3 py-1.5 font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Try again
          </button>
        </div>
      )}

      {session && playlists.data && playlists.data.length > 0 && (
        <section className="mt-8 max-w-3xl">
          <h2 className="text-[12px] font-semibold text-ink-soft">Your playlists</h2>
          <ul className="mt-2 divide-y divide-line">
            {playlists.data.map((item) => (
              <li key={item.id}>
                <Link
                  to="/playlist/$id"
                  params={{ id: item.id }}
                  className="flex items-center gap-3 py-3 text-sm transition-colors duration-150 hover:bg-ink/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  <span
                    aria-hidden
                    className={`h-4 w-1 shrink-0 rounded-full ring-1 ring-ink/25 ring-inset ${playlistTone[item.color] ?? "bg-frame"}`}
                  />
                  <span className="min-w-0 flex-1 truncate font-semibold">{item.name}</span>
                  <span className="text-[12px] tabular-nums text-ink-soft">
                    {item.itemCount} {item.itemCount === 1 ? "video" : "videos"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(!session || (playlists.data && playlists.data.length === 0)) && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="max-w-[38ch]">
            <h2 className="text-base font-semibold">
              {session ? "Your library is empty" : "Nothing saved yet"}
            </h2>
            <p className="mt-2 text-ink-soft">
              {session
                ? "Search to find something to watch, then save it to a playlist. Your playlists show up on this page."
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
      )}
    </div>
  );
}

export const Route = createFileRoute("/")({ component: Home });
