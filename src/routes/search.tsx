import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Button, Skeleton } from "../components/ui";
import { LoadMore } from "../components/load-more";
import { RecentSearches } from "../components/recent-searches";
import { SearchField } from "../components/search-field";
import { SearchFiltersBar } from "../components/search-filters";
import { VideoRow } from "../components/video-row";
import {
  addRecentTerm,
  addServerSearch,
  clearRecentSearches,
  clearServerSearches,
  readRecentSearches,
  recentSearchesQuery,
  rememberSearch,
} from "../lib/recent-searches";
import { useSession } from "../lib/session";
import { fetchSearch, uniqueVideos } from "../lib/search";
import {
  fromSearchFilters,
  parseSearchRoute,
  toSearchFilters,
} from "../lib/search-filters";

function SearchPage() {
  const search = Route.useSearch();
  const { q } = search;
  const filters = toSearchFilters(search);
  const navigate = Route.useNavigate();
  const reduceMotion = useReducedMotion();
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const [localRecent, setLocalRecent] = useState(readRecentSearches);
  const serverRecent = useQuery({ ...recentSearchesQuery(), enabled: Boolean(session) });
  const recent = session ? (serverRecent.data?.terms ?? []) : localRecent;

  const results = useInfiniteQuery({
    queryKey: ["search", q, filters],
    queryFn: ({ pageParam, signal }) => fetchSearch(q, pageParam, filters, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    enabled: q.length > 0,
    staleTime: 5 * 60_000,
  });

  // Drop invalid or non-canonical params from the URL, since validateSearch keeps raw keys.
  useEffect(() => {
    if (!q) return;
    const extra = fromSearchFilters(filters);
    const canonical: Record<string, string> = { q };
    for (const [key, value] of Object.entries(extra)) {
      if (value !== undefined) canonical[key] = value;
    }
    const params = new URLSearchParams(window.location.search);
    const keys = [...params.keys()];
    const dirty =
      keys.length !== Object.keys(canonical).length ||
      keys.some((key) => params.get(key) !== canonical[key]);
    if (dirty) navigate({ search: { q, ...extra }, replace: true });
  });

  const videos = uniqueVideos(results.data?.pages.flatMap((page) => page.videos) ?? []);
  const channels = results.data?.pages[0]?.channels ?? [];

  function submit(value: string) {
    const clean = value.trim();
    if (!clean) return;

    if (session) {
      queryClient.setQueryData<{ terms: string[] }>(["recent-searches"], (old) => ({
        terms: addRecentTerm(old?.terms ?? [], clean),
      }));
      void addServerSearch(clean).catch(() =>
        queryClient.invalidateQueries({ queryKey: ["recent-searches"] }),
      );
    } else {
      setLocalRecent(rememberSearch(clean));
    }

    navigate({ search: { q: clean, ...fromSearchFilters(filters) } });
  }

  function changeFilters(next: typeof filters) {
    navigate({ search: { q, ...fromSearchFilters(next) }, replace: true });
  }

  function clearRecent() {
    if (session) {
      queryClient.setQueryData<{ terms: string[] }>(["recent-searches"], { terms: [] });
      void clearServerSearches().catch(() =>
        queryClient.invalidateQueries({ queryKey: ["recent-searches"] }),
      );
      return;
    }

    clearRecentSearches();
    setLocalRecent([]);
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-[var(--space-page-x)] py-[var(--space-page-y)]">
      {q && (
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-primary">
            Results for “{q}”
          </h1>
        </div>
      )}

      {!q && (
        <motion.div
          layout={!reduceMotion}
          transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
          className="my-auto flex w-full max-w-xl flex-col items-center gap-6 self-center"
        >
          <SearchField initial={q} recent={recent} onSubmit={submit} large />
          <RecentSearches terms={recent} onPick={submit} onClear={clearRecent} />
        </motion.div>
      )}

      {q && (
        <div className="w-full">
          <SearchFiltersBar value={filters} onChange={changeFilters} />
        </div>
      )}

      {q && (
        <div className="mt-6 flex-1">
          {results.isPending && (
            <ul aria-label="Loading results" className="flex flex-col gap-3">
              {[0, 1, 2, 3].map((row) => (
                <li key={row} className="flex gap-4 py-2">
                  <Skeleton className="aspect-video w-40 shrink-0" />
                  <div className="flex flex-1 flex-col gap-2 py-1">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                </li>
              ))}
            </ul>
          )}

          {results.isError && (
            <div role="alert" className="text-sm">
              <p className="text-danger">{results.error.message}</p>
              <Button size="sm" variant="secondary" onClick={() => results.refetch()} className="mt-3">
                Try again
              </Button>
            </div>
          )}

          {results.data && videos.length === 0 && channels.length === 0 && (
            <p className="text-sm text-secondary">No videos found for “{q}”.</p>
          )}

          {channels.length > 0 && (
            <ul aria-label="Search channels" className="divide-y divide-subtle">
              {channels.map((channel) => (
                <li key={channel.id}>
                  <Link
                    to="/channel/$id"
                    params={{ id: channel.id }}
                    className="-mx-2 flex items-center gap-4 rounded-lg px-2 py-3.5 transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    {channel.thumbnail ? (
                      <img
                        src={channel.thumbnail}
                        alt=""
                        width={48}
                        height={48}
                        loading="lazy"
                        className="size-12 shrink-0 rounded-full bg-hover object-cover"
                      />
                    ) : (
                      <div
                        aria-hidden
                        className="grid size-12 shrink-0 place-items-center rounded-full bg-accent-subtle text-base font-semibold text-primary"
                      >
                        {channel.name.charAt(0)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-primary">{channel.name}</p>
                      {channel.subscribers && (
                        <p className="mt-0.5 truncate text-[13px] text-secondary">
                          {channel.subscribers}
                        </p>
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {videos.length > 0 && (
            <ul aria-label="Search results" className="divide-y divide-subtle">
              {videos.map((video) => (
                <VideoRow key={video.id} video={video} />
              ))}
            </ul>
          )}

          {results.data && (
            <LoadMore
              hasMore={Boolean(results.hasNextPage)}
              loading={results.isFetchingNextPage}
              error={results.isFetchNextPageError ? "Could not load more results." : null}
              onLoad={() => results.fetchNextPage()}
            />
          )}
        </div>
      )}
    </div>
  );
}

export const Route = createFileRoute("/search")({
  validateSearch: (search: Record<string, unknown>) => parseSearchRoute(search),
  component: SearchPage,
});
