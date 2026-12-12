import { MagnifyingGlass } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { fetchSearch } from "../lib/search";
import { usePlayer } from "../lib/player";
import { useSession } from "../lib/session";

function SearchPage() {
  const { q } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: session } = useSession();
  const { play } = usePlayer();
  const [term, setTerm] = useState(q);

  useEffect(() => setTerm(q), [q]);

  const results = useQuery({
    queryKey: ["search", q],
    queryFn: ({ signal }) => fetchSearch(q, signal),
    enabled: q.length > 0,
    staleTime: 5 * 60_000,
  });

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (term.trim().length > 0) {
      navigate({ search: { q: term.trim() } });
    }
  }

  return (
    <div className="flex min-h-full flex-col px-6 py-8 sm:px-10 sm:py-10">
      <h1 className="font-serif text-4xl italic leading-tight">Search</h1>

      <form role="search" onSubmit={submit} className="mt-6 flex max-w-3xl gap-2">
        <label htmlFor="search-term" className="sr-only">
          Search videos
        </label>
        <input
          id="search-term"
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Songs, talks, live sets"
          autoComplete="off"
          className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3 text-sm transition-colors duration-150 placeholder:text-ink-soft/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        />
        <button
          type="submit"
          className="flex h-10 items-center gap-2 rounded-lg bg-frame px-4 text-sm font-semibold transition-[filter] duration-150 hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <MagnifyingGlass size={16} aria-hidden />
          Search
        </button>
      </form>

      <div className="mt-8 max-w-3xl flex-1">
        {!q && (
          <p className="text-ink-soft">
            Search by song, artist or talk.
            {!session && " Sign in to keep the videos you like."}
          </p>
        )}

        {q && results.isPending && (
          <ul aria-label="Loading results" className="motion-safe:animate-pulse">
            {[0, 1, 2, 3].map((row) => (
              <li key={row} className="flex gap-4 py-4">
                <div className="aspect-video w-40 shrink-0 rounded-lg bg-line" />
                <div className="flex flex-1 flex-col gap-2 py-1">
                  <div className="h-4 w-3/4 rounded bg-line" />
                  <div className="h-3 w-1/3 rounded bg-line" />
                </div>
              </li>
            ))}
          </ul>
        )}

        {q && results.isError && (
          <div role="alert" className="text-sm">
            <p className="text-danger">{results.error.message}</p>
            <button
              type="button"
              onClick={() => results.refetch()}
              className="mt-3 rounded-lg border border-line px-3 py-1.5 font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Try again
            </button>
          </div>
        )}

        {q && results.data && results.data.length === 0 && (
          <p className="text-ink-soft">No videos found for “{q}”.</p>
        )}

        {q && results.data && results.data.length > 0 && (
          <ul aria-label="Search results" className="divide-y divide-line">
            {results.data.map((video) => (
              <li key={video.id}>
                <button
                  type="button"
                  onClick={() => play(video)}
                  className="flex w-full gap-4 py-4 text-left transition-colors duration-150 hover:bg-ink/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  {video.thumbnail ? (
                    <img
                      src={video.thumbnail}
                      alt=""
                      width={160}
                      height={90}
                      loading="lazy"
                      className="aspect-video w-28 shrink-0 rounded-lg bg-line object-cover sm:w-40"
                    />
                  ) : (
                    <div className="aspect-video w-28 shrink-0 rounded-lg bg-line sm:w-40" />
                  )}
                  <div className="min-w-0 self-center">
                    <p className="line-clamp-2 text-sm font-semibold">{video.title}</p>
                    <p className="mt-1 truncate text-[13px] text-ink-soft">
                      {video.channel}
                      {video.duration && <span> · {video.duration}</span>}
                    </p>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export const Route = createFileRoute("/search")({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" ? search.q : "",
  }),
  component: SearchPage,
});
