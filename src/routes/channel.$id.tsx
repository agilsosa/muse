import {
  ArrowSquareOut,
  CaretDown,
  CaretUp,
  Check,
  MagnifyingGlass,
  Playlist,
  Plus,
  X,
} from "@phosphor-icons/react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { ChannelAvatar } from "../components/channel-avatar";
import { LoadMore } from "../components/load-more";
import { SubscribeButton } from "../components/subscribe-button";
import { Button, Skeleton } from "../components/ui";
import {
  channelQuery,
  type ChannelHeader,
  type ChannelPlaylist,
  type ChannelSort,
  type ChannelTab,
} from "../lib/channels";
import { usePlayerSession } from "../lib/player-session";
import { usePreferences } from "../lib/preferences";
import { useRoomSession } from "../lib/room-session";
import { uniqueVideos, type Video } from "../lib/search";

const tabLabels: Record<ChannelTab, string> = {
  videos: "Videos",
  live: "Live",
  playlists: "Playlists",
};

const sortOptions: { id: ChannelSort; label: string }[] = [
  { id: "latest", label: "Latest" },
  { id: "popular", label: "Popular" },
  { id: "oldest", label: "Oldest" },
];

function ChannelVideoCard({ video }: { video: Video }) {
  const { play, inRoom } = usePlayerSession();
  const { preferences } = usePreferences();
  const { room, status, sendQueueAdd } = useRoomSession();
  const [queued, setQueued] = useState(false);

  const canQueueToRoom = Boolean(inRoom && room && !room.you.guest && status === "connected");
  const meta = [video.viewCount, video.publishedText].filter(Boolean).join(" · ");

  function handleQueue() {
    if (sendQueueAdd(video)) {
      setQueued(true);
      setTimeout(() => setQueued(false), 1800);
    }
  }

  const cardStyle = preferences.cardStyle;
  const wrapperClass =
    cardStyle === "framed"
      ? "group flex flex-col border border-subtle bg-surface/75 p-2.5 transition-colors duration-200 hover:border-strong hover:bg-surface"
      : cardStyle === "elevated"
        ? "group flex flex-col border border-subtle bg-surface/90 p-2 ring-4 ring-black/10 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-strong motion-reduce:hover:translate-y-0"
        : "group flex flex-col";

  return (
    <li
      className={wrapperClass}
      style={cardStyle !== "borderless" ? { borderRadius: "var(--radius-card)" } : undefined}
    >
      <div className="relative">
        <button
          type="button"
          onClick={() => play(video)}
          aria-label={`Play ${video.title}`}
          className="block w-full overflow-hidden bg-hover text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          style={{ borderRadius: "var(--radius-thumb)" }}
        >
          <div className="relative aspect-video w-full overflow-hidden">
            {video.thumbnail && (
              <img
                src={video.thumbnail}
                alt=""
                width={360}
                height={202}
                loading="lazy"
                className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.02] motion-reduce:transition-none"
              />
            )}
            {video.duration && (
              <span className="absolute bottom-1.5 right-1.5 rounded bg-player/85 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-player-fg">
                {video.duration}
              </span>
            )}
          </div>
        </button>

        {canQueueToRoom && (
          <button
            type="button"
            onClick={handleQueue}
            aria-label={`Add ${video.title} to room queue`}
            className={`absolute right-2 top-2 inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold shadow-sm transition-opacity duration-150 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              queued
                ? "bg-accent text-accent-fg opacity-100"
                : "bg-player/85 text-player-fg opacity-0 group-hover:opacity-100"
            }`}
          >
            {queued ? <Check size={12} weight="bold" aria-hidden /> : <Plus size={12} aria-hidden />}
            {queued ? "Queued" : "Queue"}
          </button>
        )}
      </div>

      <div className="mt-2.5 flex flex-col gap-0.5 px-0.5">
        <button
          type="button"
          onClick={() => play(video)}
          className="line-clamp-2 text-left text-[13px] font-semibold leading-snug text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {video.title}
        </button>
        {meta && <p className="truncate text-[12px] tabular-nums text-secondary">{meta}</p>}
      </div>
    </li>
  );
}

function ChannelPlaylistCard({ playlist }: { playlist: ChannelPlaylist }) {
  return (
    <li className="group flex flex-col">
      <a
        href={`https://www.youtube.com/playlist?list=${encodeURIComponent(playlist.id)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="block w-full overflow-hidden rounded-xl border border-subtle bg-surface transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <div className="relative aspect-video w-full overflow-hidden bg-hover">
          {playlist.thumbnail ? (
            <img
              src={playlist.thumbnail}
              alt=""
              width={360}
              height={202}
              loading="lazy"
              className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.02] motion-reduce:transition-none"
            />
          ) : (
            <div className="grid size-full place-items-center text-muted">
              <Playlist size={28} aria-hidden />
            </div>
          )}
          {playlist.videoCount && (
            <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded bg-player/85 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-player-fg">
              <Playlist size={12} aria-hidden />
              {playlist.videoCount}
            </span>
          )}
        </div>
        <div className="flex items-start justify-between gap-2 p-2.5">
          <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-primary">
            {playlist.title}
          </p>
          <ArrowSquareOut size={14} className="mt-0.5 shrink-0 text-muted" aria-hidden />
        </div>
      </a>
    </li>
  );
}

function ChannelPage() {
  const { id } = Route.useParams();
  const [tab, setTab] = useState<ChannelTab>("videos");
  const [sort, setSort] = useState<ChannelSort>("latest");
  const [searchDraft, setSearchDraft] = useState("");
  const [activeSearch, setActiveSearch] = useState<string | null>(null);
  const [descExpanded, setDescExpanded] = useState(false);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [cachedHeader, setCachedHeader] = useState<{ id: string; channel: ChannelHeader } | null>(
    null,
  );

  // Reset local channel UI state when navigating to a different channel
  useEffect(() => {
    setTab("videos");
    setSort("latest");
    setSearchDraft("");
    setActiveSearch(null);
    setDescExpanded(false);
    setBannerFailed(false);
  }, [id]);

  const query = useInfiniteQuery(channelQuery(id, { tab, sort, query: activeSearch }));
  const loadedHeader = query.data?.pages[0]?.channel;

  useEffect(() => {
    if (loadedHeader && loadedHeader.id === id) {
      setCachedHeader({ id, channel: loadedHeader });
    }
  }, [id, loadedHeader]);

  const header = loadedHeader ?? (cachedHeader?.id === id ? cachedHeader.channel : undefined);
  const videos = uniqueVideos(query.data?.pages.flatMap((page) => page.videos) ?? []);
  const playlists = (() => {
    const seen = new Set<string>();
    const list: ChannelPlaylist[] = [];
    for (const page of query.data?.pages ?? []) {
      for (const pl of page.playlists ?? []) {
        if (seen.has(pl.id)) continue;
        seen.add(pl.id);
        list.push(pl);
      }
    }
    return list;
  })();

  const bannerUrl = header?.banner && !bannerFailed ? header.banner : null;
  const metaLine = [header?.handle, header?.subscribers, header?.videoCount]
    .filter(Boolean)
    .join(" · ");
  const isSearching = Boolean(activeSearch);
  const showingPlaylists = !isSearching && tab === "playlists";

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = searchDraft.trim();
    setActiveSearch(clean || null);
  }

  function clearSearch() {
    setSearchDraft("");
    setActiveSearch(null);
  }

  function selectTab(nextTab: ChannelTab) {
    setActiveSearch(null);
    setSearchDraft("");
    setTab(nextTab);
    if (nextTab !== "videos") setSort("latest");
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[1440px] flex-col px-[var(--space-page-x)] py-[var(--space-page-y)]">
      {query.isPending && !header && (
        <div aria-label="Loading channel">
          <Skeleton className="h-28 w-full rounded-xl sm:h-40" />
          <div className="mt-5 flex items-center gap-4">
            <Skeleton className="size-16 shrink-0 rounded-full sm:size-20" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-7 w-52" />
              <Skeleton className="h-4 w-64" />
            </div>
          </div>
          <ul className="mt-8 grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <li key={idx}>
                <Skeleton className="aspect-video w-full rounded-xl" />
                <Skeleton className="mt-2.5 h-4 w-5/6" />
                <Skeleton className="mt-1.5 h-3 w-1/2" />
              </li>
            ))}
          </ul>
        </div>
      )}

      {query.isError && !header && (
        <div role="alert" className="rounded-xl border border-subtle bg-surface p-6 text-sm">
          <p className="text-danger">{query.error.message}</p>
          <Button size="sm" variant="secondary" onClick={() => query.refetch()} className="mt-3">
            Try again
          </Button>
        </div>
      )}

      {header && (
        <>
          {bannerUrl && (
            <div className="mb-5 h-28 w-full overflow-hidden rounded-xl border border-subtle bg-surface sm:h-40">
              <img
                src={bannerUrl}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setBannerFailed(true)}
                className="size-full object-cover"
              />
            </div>
          )}

          <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <ChannelAvatar name={header.name} src={header.thumbnail} size="lg" />
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-2xl font-semibold tracking-[-0.025em] text-primary">
                  {header.name}
                </h1>
                {metaLine && (
                  <p className="mt-1 text-[13px] tabular-nums text-secondary">{metaLine}</p>
                )}
                {header.description && (
                  <div className="mt-2 max-w-2xl text-[13px] leading-5 text-secondary">
                    <p
                      className={`whitespace-pre-wrap break-words ${
                        descExpanded ? "" : "line-clamp-2"
                      }`}
                    >
                      {header.description}
                    </p>
                    {header.description.length > 140 && (
                      <button
                        type="button"
                        onClick={() => setDescExpanded((prev) => !prev)}
                        className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-primary/80 transition-colors duration-150 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        {descExpanded ? (
                          <>
                            Show less <CaretUp size={12} aria-hidden />
                          </>
                        ) : (
                          <>
                            More <CaretDown size={12} aria-hidden />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="shrink-0">
              <SubscribeButton
                channel={{
                  id: header.id,
                  name: header.name,
                  handle: header.handle,
                  thumbnail: header.thumbnail,
                }}
                size="md"
              />
            </div>
          </header>

          {/* Tabs + In-channel Search */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-subtle pb-3">
            <div
              role="tablist"
              aria-label="Channel sections"
              className="flex items-center gap-1.5 overflow-x-auto"
            >
              {header.availableTabs.map((item) => {
                const selected = !isSearching && tab === item;
                return (
                  <button
                    key={item}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => selectTab(item)}
                    className={`h-8 shrink-0 rounded-lg border px-3 text-[13px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      selected
                        ? "border-accent bg-accent text-accent-fg"
                        : "border-subtle bg-surface text-secondary hover:bg-hover hover:text-primary"
                    }`}
                  >
                    {tabLabels[item]}
                  </button>
                );
              })}
            </div>

            {header.canSearch && (
              <form
                onSubmit={handleSearchSubmit}
                role="search"
                className="relative flex w-full items-center sm:w-64"
              >
                <input
                  type="search"
                  value={searchDraft}
                  onChange={(event) => setSearchDraft(event.target.value)}
                  placeholder="Search this channel…"
                  aria-label="Search videos on this channel"
                  className="h-8 w-full rounded-lg border border-strong bg-surface pl-3 pr-14 text-[13px] text-primary placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
                {(searchDraft || activeSearch) && (
                  <button
                    type="button"
                    onClick={clearSearch}
                    aria-label="Clear channel search"
                    className="absolute right-7 grid size-6 place-items-center rounded text-muted hover:text-primary"
                  >
                    <X size={13} aria-hidden />
                  </button>
                )}
                <button
                  type="submit"
                  aria-label="Submit channel search"
                  className="absolute right-1 grid size-6 place-items-center rounded text-secondary hover:bg-hover hover:text-primary"
                >
                  <MagnifyingGlass size={14} aria-hidden />
                </button>
              </form>
            )}
          </div>

          {/* Sort chips (Videos tab only, when not searching) */}
          {!isSearching && tab === "videos" && (
            <div className="mt-4 flex items-center gap-1.5" role="group" aria-label="Sort videos">
              {sortOptions.map((option) => {
                const active = sort === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSort(option.id)}
                    className={`h-7 rounded-md px-2.5 text-[12px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      active
                        ? "bg-active text-primary"
                        : "text-secondary hover:bg-hover hover:text-primary"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          )}

          {isSearching && (
            <div className="mt-4 flex items-center justify-between gap-2 text-[13px] text-secondary">
              <span>
                Results on {header.name} for “{activeSearch}”
              </span>
              <Button size="sm" variant="ghost" onClick={clearSearch}>
                Clear search
              </Button>
            </div>
          )}

          {/* Content Grid */}
          <section className="mt-5 flex-1">
            {query.isPending && (
              <ul
                aria-label="Loading channel content"
                className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              >
                {Array.from({ length: 8 }).map((_, idx) => (
                  <li key={idx}>
                    <Skeleton className="aspect-video w-full rounded-xl" />
                    <Skeleton className="mt-2.5 h-4 w-5/6" />
                    <Skeleton className="mt-1.5 h-3 w-1/2" />
                  </li>
                ))}
              </ul>
            )}

            {query.isError && (
              <div role="alert" className="rounded-xl border border-subtle bg-surface p-6 text-sm">
                <p className="text-danger">{query.error.message}</p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => query.refetch()}
                  className="mt-3"
                >
                  Try again
                </Button>
              </div>
            )}

            {!query.isPending && !query.isError && showingPlaylists && (
              <>
                {playlists.length > 0 ? (
                  <ul
                    aria-label="Channel playlists"
                    className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
                  >
                    {playlists.map((pl) => (
                      <ChannelPlaylistCard key={pl.id} playlist={pl} />
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-secondary">No public playlists on this channel.</p>
                )}
              </>
            )}

            {!query.isPending && !query.isError && !showingPlaylists && (
              <>
                {videos.length > 0 ? (
                  <ul
                    aria-label={isSearching ? "Channel search results" : `Channel ${tab}`}
                    className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
                  >
                    {videos.map((video) => (
                      <ChannelVideoCard key={video.id} video={video} />
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-secondary">
                    {isSearching
                      ? `No matching videos found for “${activeSearch}”.`
                      : `No ${tabLabels[tab].toLowerCase()} found on this channel.`}
                  </p>
                )}
              </>
            )}

            <LoadMore
              hasMore={Boolean(query.hasNextPage)}
              loading={query.isFetchingNextPage}
              error={query.isFetchNextPageError ? "Could not load more items." : null}
              onLoad={() => query.fetchNextPage()}
            />
          </section>
        </>
      )}
    </div>
  );
}

export const Route = createFileRoute("/channel/$id")({ component: ChannelPage });
