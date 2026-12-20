import { ClockCounterClockwise, Heart } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { PlaylistCover } from "../components/playlist-cover";
import { playlistTone, playlistsQuery } from "../lib/playlists";
import { useSession } from "../lib/session";

function LibraryPage() {
  const { data: session } = useSession();
  const playlists = useQuery({ ...playlistsQuery(), enabled: Boolean(session) });

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-6 py-8 sm:px-10 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-serif text-4xl italic leading-tight">Library</h1>

        {session && (
          <Link
            to="/history"
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-line px-3 text-sm font-semibold text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <ClockCounterClockwise size={16} aria-hidden />
            History
          </Link>
        )}
      </div>

      {!session && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="max-w-[38ch]">
            <h2 className="text-base font-semibold">Sign in to use your library</h2>
            <p className="mt-2 text-ink-soft">
              Playlists, likes and watch history live in muse with your account. Browse and watch
              without one.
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
        <div className="mt-8 flex-1">
          <Link
            to="/liked"
            className="-mx-2 flex items-center gap-3 rounded-lg p-2 transition-colors duration-150 hover:bg-ink/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-lg bg-frame text-ink"
            >
              <Heart size={18} weight="fill" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">Liked videos</span>
              <span className="block truncate text-[12px] text-ink-soft">Videos you liked</span>
            </span>
          </Link>

          <section aria-label="Playlists" className="mt-8">
            <h2 className="text-[12px] font-semibold text-ink-soft">Playlists</h2>

            {playlists.isPending && (
              <ul
                aria-label="Loading playlists"
                className="mt-3 grid grid-cols-2 gap-4 motion-safe:animate-pulse sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]"
              >
                {[0, 1, 2, 3].map((card) => (
                  <li key={card}>
                    <div className="aspect-square w-full rounded-lg bg-line" />
                    <div className="mt-2 h-4 w-3/4 rounded bg-line" />
                    <div className="mt-1 h-3 w-1/3 rounded bg-line" />
                  </li>
                ))}
              </ul>
            )}

            {playlists.isError && (
              <div role="alert" className="mt-3 text-sm">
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

            {playlists.isSuccess && playlists.data.length === 0 && (
              <p className="mt-3 text-sm text-ink-soft">Save a video to make your first playlist.</p>
            )}

            {playlists.data && playlists.data.length > 0 && (
              <ul className="-mx-2 mt-2 grid grid-cols-2 gap-1 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
                {playlists.data.map((item) => (
                  <li key={item.id}>
                    <Link
                      to="/playlist/$id"
                      params={{ id: item.id }}
                      className="flex h-full flex-col rounded-lg p-2 transition-colors duration-150 hover:bg-ink/[0.04] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
                    >
                      <PlaylistCover
                        thumbnails={item.thumbnails}
                        color={item.color}
                        className="w-full"
                      />
                      <span className="mt-2 flex items-center gap-1.5">
                        <span
                          aria-hidden
                          className={`h-3 w-1 shrink-0 rounded-full ring-1 ring-ink/25 ring-inset ${playlistTone[item.color] ?? "bg-frame"}`}
                        />
                        <span className="min-w-0 truncate text-sm font-semibold">{item.name}</span>
                      </span>
                      <span className="mt-0.5 text-[12px] tabular-nums text-ink-soft">
                        {item.itemCount} {item.itemCount === 1 ? "video" : "videos"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export const Route = createFileRoute("/library")({ component: LibraryPage });
