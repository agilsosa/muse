import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { LoadMore } from "../components/load-more";
import { RecentSearches } from "../components/recent-searches";
import { SearchField } from "../components/search-field";
import { VideoRow } from "../components/video-row";
import { clearRecentSearches, readRecentSearches, rememberSearch } from "../lib/recent-searches";
import { fetchSearch, uniqueVideos } from "../lib/search";
import { useSession } from "../lib/session";

function SearchPage() {
  const { q } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: session } = useSession();
  const [recent, setRecent] = useState(readRecentSearches);

  const results = useInfiniteQuery({
    queryKey: ["search", q],
    queryFn: ({ pageParam, signal }) => fetchSearch(q, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    enabled: q.length > 0,
    staleTime: 5 * 60_000,
  });

  const videos = uniqueVideos(results.data?.pages.flatMap((page) => page.videos) ?? []);
  const channels = results.data?.pages[0]?.channels ?? [];

  function submit(value: string) {
    const clean = value.trim();
    if (!clean) return;
    setRecent(rememberSearch(clean));
    navigate({ search: { q: clean } });
  }

  function clearRecent() {
    clearRecentSearches();
    setRecent([]);
  }

  return (
    <div className="flex min-h-full flex-col px-6 py-8 sm:px-10 sm:py-10">
      <h1 className="font-serif text-4xl italic leading-tight">Search</h1>

      <SearchField initial={q} recent={recent} onSubmit={submit} />

      <div className="mt-8 max-w-3xl flex-1">
        {!q && (
          <>
            <RecentSearches terms={recent} onPick={submit} onClear={clearRecent} />
            <p className={recent.length > 0 ? "mt-6 text-ink-soft" : "text-ink-soft"}>
              Search by song, artist or talk.
              {!session && " Sign in to keep the videos you like."}
            </p>
          </>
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

        {q && results.data && videos.length === 0 && channels.length === 0 && (
          <p className="text-ink-soft">No videos found for “{q}”.</p>
        )}

        {q && channels.length > 0 && (
          <ul aria-label="Search channels" className="divide-y divide-line">
            {channels.map((channel) => (
              <li key={channel.id}>
                <Link
                  to="/channel/$id"
                  params={{ id: channel.id }}
                  className="flex items-center gap-4 py-4 transition-colors duration-150 hover:bg-ink/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  {channel.thumbnail ? (
                    <img
                      src={channel.thumbnail}
                      alt=""
                      width={48}
                      height={48}
                      loading="lazy"
                      className="size-12 shrink-0 rounded-full bg-line object-cover"
                    />
                  ) : (
                    <div
                      aria-hidden
                      className="grid size-12 shrink-0 place-items-center rounded-full bg-frame text-base font-semibold"
                    >
                      {channel.name.charAt(0)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{channel.name}</p>
                    {channel.subscribers && (
                      <p className="mt-1 truncate text-[13px] text-ink-soft">{channel.subscribers}</p>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {q && videos.length > 0 && (
          <ul aria-label="Search results" className="divide-y divide-line">
            {videos.map((video) => (
              <VideoRow key={video.id} video={video} />
            ))}
          </ul>
        )}

        {q && results.data && (
          <LoadMore
            hasMore={Boolean(results.hasNextPage)}
            loading={results.isFetchingNextPage}
            error={results.isFetchNextPageError ? "Could not load more results." : null}
            onLoad={() => results.fetchNextPage()}
          />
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
