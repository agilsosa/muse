import {
  ArrowsClockwise,
  Check,
  Play,
  Plus,
  UsersThree,
} from "@phosphor-icons/react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { HomeHero } from "../components/home-hero";
import { Badge, Button, Skeleton } from "../components/ui";
import { sendRoomRequest, useFriendsQuery } from "../lib/friends";
import { historyToVideo, latestHistoryQuery } from "../lib/history";
import { usePlayerSession } from "../lib/player-session";
import {
  usePreferences,
  type CardStyle,
  type GridDensity,
  type HomeSectionId,
} from "../lib/preferences";
import { readRecentSearches } from "../lib/recent-searches";
import {
  homeTopics,
  recommendationsInfiniteQuery,
  type RecommendationTopic,
} from "../lib/recommendations";
import { useRoomSession } from "../lib/room-session";
import { uniqueVideos, type Video } from "../lib/search";
import { useSession } from "../lib/session";
import { readWatchProgress } from "../lib/watch-progress";

function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
    : `${minutes}:${String(rest).padStart(2, "0")}`;
}

const gridColumnsByDensity: Record<GridDensity, string> = {
  spacious: "grid-cols-1 gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3",
  balanced: "grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
  dense: "grid-cols-1 gap-x-3.5 gap-y-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5",
};

function RecommendationCard({
  video,
  cardStyle,
}: {
  video: Video;
  cardStyle: CardStyle;
}) {
  const { play, inRoom } = usePlayerSession();
  const { room, status, sendQueueAdd } = useRoomSession();
  const [queued, setQueued] = useState(false);

  const canQueueToRoom = Boolean(inRoom && room && !room.you.guest && status === "connected");

  function handleQueue() {
    if (sendQueueAdd(video)) {
      setQueued(true);
      setTimeout(() => setQueued(false), 1800);
    }
  }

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
                onError={(event) => {
                  const img = event.currentTarget;
                  if (img.dataset.fallbackApplied) return;
                  img.dataset.fallbackApplied = "1";
                  img.src = `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`;
                }}
                className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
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
            className={`absolute right-2 top-2 inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold shadow-sm transition-opacity duration-150 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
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
          className="line-clamp-2 text-left text-[13px] font-semibold leading-snug text-primary transition-colors duration-150 group-hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {video.title}
        </button>

        {video.channel && (
          <p className="truncate text-[12px] text-secondary">
            {video.channelId ? (
              <Link
                to="/channel/$id"
                params={{ id: video.channelId }}
                className="transition-colors duration-150 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {video.channel}
              </Link>
            ) : (
              video.channel
            )}
          </p>
        )}
      </div>
    </li>
  );
}

function Home() {
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const { preferences } = usePreferences();
  const { play } = usePlayerSession();
  const latest = useQuery({ ...latestHistoryQuery(), enabled: Boolean(session) });
  const friends = useFriendsQuery();
  const [watch] = useState(readWatchProgress);
  const [guestTerms] = useState(readRecentSearches);
  const [topic, setTopic] = useState<RecommendationTopic>("for-you");
  const [rotate, setRotate] = useState(0);
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [invitedIds, setInvitedIds] = useState<string[]>([]);

  const guestSeed = !session ? watch?.video.id : undefined;
  const guestTerm = !session ? guestTerms[0] : undefined;

  const recs = useInfiniteQuery(
    recommendationsInfiniteQuery({
      topic,
      rotate,
      seed: topic === "for-you" ? guestSeed : undefined,
      term: topic === "for-you" ? guestTerm : undefined,
    }),
  );

  const videos = uniqueVideos(recs.data?.pages.flatMap((p) => p.videos) ?? []);
  const sourceLabel = recs.data?.pages[0]?.sourceLabel ?? null;
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !recs.hasNextPage || recs.isFetchingNextPage || recs.isFetchNextPageError) return;

    const scrollRoot = el.closest("main");
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void recs.fetchNextPage();
        }
      },
      { root: scrollRoot, rootMargin: "500px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [recs.hasNextPage, recs.isFetchingNextPage, recs.isFetchNextPageError, recs.fetchNextPage]);

  const latestItem = latest.data?.items[0];
  const serverResumable =
    session && latestItem && latestItem.positionSeconds < latestItem.durationSeconds - 10
      ? {
          video: historyToVideo(latestItem),
          positionSeconds: latestItem.positionSeconds,
          durationSeconds: latestItem.durationSeconds,
        }
      : null;
  const guestResumable =
    watch && watch.durationSeconds > 0 && watch.positionSeconds < watch.durationSeconds - 10
      ? watch
      : null;
  const resumable = session ? serverResumable : guestResumable;
  const friendsWatching = (friends.data?.friends ?? []).filter((f) => f.online && f.video);
  const featuredVideo = videos[0] ?? null;

  async function inviteFriend(friendId: string) {
    setInvitingId(friendId);
    try {
      await sendRoomRequest(friendId, "accepter");
      setInvitedIds((prev) => (prev.includes(friendId) ? prev : [...prev, friendId]));
      await queryClient.invalidateQueries({ queryKey: ["friends"] });
    } finally {
      setInvitingId(null);
    }
  }

  function selectTopic(next: RecommendationTopic) {
    setTopic(next);
    setRotate(0);
  }

  const gridClass = gridColumnsByDensity[preferences.gridDensity];
  const heroVisible = preferences.homeSections.some((s) => s.id === "hero" && s.visible);

  function renderSection(id: HomeSectionId) {
    switch (id) {
      case "hero":
        return (
          <HomeHero
            key="hero"
            heroStyle={preferences.heroStyle}
            backdrop={preferences.backdrop}
            customHeadline={preferences.heroHeadline}
            userName={session?.user.name}
            resumable={resumable}
            featuredVideo={featuredVideo}
            onPlay={play}
            onRefresh={() => setRotate((prev) => (prev + 1) % 20)}
            isRefreshing={recs.isFetching}
          />
        );

      case "continue":
        if (
          !resumable ||
          (heroVisible &&
            (preferences.heroStyle === "spotlight" || preferences.heroStyle === "compact"))
        )
          return null;
        return (
          <section key="continue" aria-label="Continue watching">
            <button
              type="button"
              onClick={() => play(resumable.video, resumable.positionSeconds)}
              aria-label={`Continue watching ${resumable.video.title}`}
              className="flex w-full items-center gap-3.5 border border-subtle bg-surface/80 p-3 text-left transition-colors duration-150 hover:border-strong hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              style={{ borderRadius: "var(--radius-card)" }}
            >
              <div
                className="relative aspect-video w-32 shrink-0 overflow-hidden bg-hover sm:w-44"
                style={{ borderRadius: "var(--radius-thumb)" }}
              >
                {resumable.video.thumbnail && (
                  <img
                    src={resumable.video.thumbnail}
                    alt=""
                    width={176}
                    height={99}
                    className="size-full object-cover"
                  />
                )}
                <span
                  aria-hidden
                  className="absolute bottom-2 left-2 grid size-7 place-items-center rounded-full bg-accent text-accent-fg shadow-sm"
                >
                  <Play size={12} weight="fill" />
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-semibold text-accent">Continue watching</span>
                <p className="mt-0.5 line-clamp-1 text-[14px] font-semibold text-primary">
                  {resumable.video.title}
                </p>
                <p className="truncate text-[12px] text-secondary">{resumable.video.channel}</p>
                <div className="mt-2.5 flex items-center gap-2.5">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-hover">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{
                        width: `${Math.min(100, Math.round((resumable.positionSeconds / resumable.durationSeconds) * 100))}%`,
                      }}
                    />
                  </div>
                  <span className="shrink-0 text-[11px] tabular-nums text-muted">
                    {clock(resumable.positionSeconds)} / {clock(resumable.durationSeconds)}
                  </span>
                </div>
              </div>
            </button>
          </section>
        );

      case "friends":
        if (!session || friendsWatching.length === 0) return null;
        return (
          <section key="friends" aria-label="Friends watching now">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-secondary">Friends watching now</h2>
              <Link
                to="/friends"
                className="text-[12px] font-semibold text-muted transition-colors hover:text-primary"
              >
                View all
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {friendsWatching.slice(0, 2).map((friend) => {
                const video = friend.video!;
                const invited = invitedIds.includes(friend.id);
                return (
                  <div
                    key={friend.id}
                    className="flex items-center gap-3 border border-subtle bg-surface/80 p-2.5"
                    style={{ borderRadius: "var(--radius-card)" }}
                  >
                    <button
                      type="button"
                      onClick={() => play(video)}
                      aria-label={`Watch ${video.title}`}
                      className="relative aspect-video w-28 shrink-0 overflow-hidden bg-hover sm:w-36 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      style={{ borderRadius: "var(--radius-thumb)" }}
                    >
                      {video.thumbnail && (
                        <img
                          src={video.thumbnail}
                          alt=""
                          width={144}
                          height={81}
                          loading="lazy"
                          className="size-full object-cover"
                        />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <Badge variant="online">
                        <span className="size-1.5 rounded-full bg-online" aria-hidden />
                        {friend.name}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => play(video)}
                        className="mt-1 line-clamp-1 text-left text-[13px] font-semibold text-primary hover:underline"
                      >
                        {video.title}
                      </button>
                      <div className="mt-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={invitingId !== null || invited}
                          onClick={() => inviteFriend(friend.id)}
                        >
                          <UsersThree size={13} aria-hidden />
                          {invited
                            ? "Invite sent"
                            : invitingId === friend.id
                              ? "Inviting…"
                              : "Watch together"}
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );

      case "topics":
        return (
          <div key="topics" className="flex items-center gap-2">
            <div
              role="tablist"
              aria-label="Home topics"
              className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto"
            >
              {homeTopics.map((item) => {
                const selected = topic === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => selectTopic(item.id)}
                    className={`h-9 shrink-0 border px-4 text-[13px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      selected
                        ? "border-accent bg-accent text-accent-fg"
                        : "border-subtle bg-surface/80 text-secondary hover:border-strong hover:bg-hover hover:text-primary"
                    }`}
                    style={{ borderRadius: "var(--radius-control)" }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setRotate((prev) => (prev + 1) % 20)}
              disabled={recs.isFetching}
              aria-label="Refresh recommendations"
              title="Refresh recommendations"
              className="grid size-9 shrink-0 place-items-center border border-subtle bg-surface/80 text-secondary transition-colors duration-150 hover:border-strong hover:text-primary disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              style={{ borderRadius: "var(--radius-control)" }}
            >
              <ArrowsClockwise
                size={15}
                className={recs.isFetching ? "animate-spin" : ""}
                aria-hidden
              />
            </button>
          </div>
        );

      case "feed":
        return (
          <section key="feed" aria-label="Recommended videos" className="flex-1">
            {sourceLabel && (
              <p className="mb-3 text-[12px] font-semibold text-muted">{sourceLabel}</p>
            )}

            {recs.isPending && (
              <ul aria-label="Loading recommendations" className={`grid ${gridClass}`}>
                {Array.from({ length: 12 }).map((_, idx) => (
                  <li key={idx}>
                    <Skeleton className="aspect-video w-full rounded-xl" />
                    <Skeleton className="mt-2.5 h-4 w-5/6" />
                    <Skeleton className="mt-1.5 h-3 w-1/2" />
                  </li>
                ))}
              </ul>
            )}

            {recs.isError && (
              <div
                role="alert"
                className="border border-subtle bg-surface p-6 text-sm"
                style={{ borderRadius: "var(--radius-card)" }}
              >
                <p className="text-danger">{recs.error.message}</p>
                <Button size="sm" variant="secondary" onClick={() => recs.refetch()} className="mt-3">
                  Try again
                </Button>
              </div>
            )}

            {recs.isSuccess && videos.length === 0 && (
              <div
                className="border border-subtle bg-surface p-6 text-sm text-secondary"
                style={{ borderRadius: "var(--radius-card)" }}
              >
                <p>No recommendations found right now. Try another topic or refresh.</p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setRotate((prev) => (prev + 1) % 20)}
                  className="mt-3"
                >
                  Refresh
                </Button>
              </div>
            )}

            {videos.length > 0 && (
              <>
                <ul className={`grid ${gridClass}`}>
                  {videos.map((video) => (
                    <RecommendationCard
                      key={video.id}
                      video={video}
                      cardStyle={preferences.cardStyle}
                    />
                  ))}
                </ul>

                <div ref={sentinelRef} className="mt-6 flex flex-col items-center gap-3 py-4">
                  {recs.isFetchingNextPage && (
                    <ul
                      aria-label="Loading more recommendations"
                      className={`grid w-full ${gridClass}`}
                    >
                      {Array.from({ length: 4 }).map((_, idx) => (
                        <li key={idx}>
                          <Skeleton className="aspect-video w-full rounded-xl" />
                          <Skeleton className="mt-2.5 h-4 w-5/6" />
                          <Skeleton className="mt-1.5 h-3 w-1/2" />
                        </li>
                      ))}
                    </ul>
                  )}

                  {recs.isFetchNextPageError && (
                    <div role="alert" className="flex flex-col items-center gap-2 text-sm">
                      <p className="text-danger">Could not load more recommendations.</p>
                      <Button size="sm" variant="secondary" onClick={() => recs.fetchNextPage()}>
                        Try again
                      </Button>
                    </div>
                  )}

                  {recs.hasNextPage && !recs.isFetchingNextPage && !recs.isFetchNextPageError && (
                    <button
                      type="button"
                      onClick={() => recs.fetchNextPage()}
                      className="studio-roll-btn inline-flex h-10 items-center border border-strong bg-surface px-6 text-[13px] font-semibold text-primary transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      style={{ borderRadius: "var(--radius-control)" }}
                    >
                      <span className="studio-roll-label">
                        <span className="studio-roll-primary">Load more</span>
                        <span aria-hidden className="studio-roll-clone">
                          Load more
                        </span>
                      </span>
                    </button>
                  )}
                </div>
              </>
            )}
          </section>
        );
    }
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[1440px] flex-col gap-6 px-[var(--space-page-x)] py-[var(--space-page-y)]">
      {preferences.homeSections
        .filter((section) => section.visible)
        .map((section) => renderSection(section.id))}
    </div>
  );
}

export const Route = createFileRoute("/")({ component: Home });
