import { ArrowsClockwise, Check, Play, Plus, UsersThree } from "@phosphor-icons/react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Badge, Button, IconButton, Skeleton } from "../components/ui";
import { sendRoomRequest, useFriendsQuery } from "../lib/friends";
import { historyToVideo, latestHistoryQuery } from "../lib/history";
import { usePlayerSession } from "../lib/player-session";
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

function RecommendationCard({ video }: { video: Video }) {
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

  return (
    <li className="group flex flex-col">
      <div className="relative">
        <button
          type="button"
          onClick={() => play(video)}
          aria-label={`Play ${video.title}`}
          className="block w-full overflow-hidden rounded-xl bg-hover text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[1440px] flex-col px-[var(--space-page-x)] py-[var(--space-page-y)]">
      {/* Topic Bar + Refresh */}
      <div className="flex items-center gap-2">
        <div
          role="tablist"
          aria-label="Home topics"
          className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-1"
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
                className={`h-8 shrink-0 rounded-lg border px-3 text-[13px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  selected
                    ? "border-accent bg-accent text-accent-fg"
                    : "border-subtle bg-surface text-secondary hover:bg-hover hover:text-primary"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <IconButton
          size="md"
          variant="secondary"
          onClick={() => setRotate((prev) => (prev + 1) % 20)}
          disabled={recs.isFetching}
          aria-label="Refresh recommendations"
          title="Refresh recommendations"
        >
          <ArrowsClockwise
            size={16}
            className={recs.isFetching ? "animate-spin" : ""}
            aria-hidden
          />
        </IconButton>
      </div>

      {/* Compact Top Shelf: Continue Watching + Friends Watching Now (only on For you) */}
      {topic === "for-you" && (resumable || (session && friendsWatching.length > 0)) && (
        <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {resumable && (
            <button
              type="button"
              onClick={() => play(resumable.video, resumable.positionSeconds)}
              aria-label={`Continue watching ${resumable.video.title}`}
              className="flex items-center gap-3 rounded-xl border border-subtle bg-surface p-2.5 text-left transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-hover sm:w-36">
                {resumable.video.thumbnail && (
                  <img
                    src={resumable.video.thumbnail}
                    alt=""
                    width={144}
                    height={81}
                    className="size-full object-cover"
                  />
                )}
                <span
                  aria-hidden
                  className="absolute bottom-1.5 left-1.5 grid size-6 place-items-center rounded-full bg-accent text-accent-fg"
                >
                  <Play size={11} weight="fill" />
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-semibold text-accent">Continue watching</span>
                <p className="mt-0.5 line-clamp-1 text-[13px] font-semibold text-primary">
                  {resumable.video.title}
                </p>
                <p className="truncate text-[12px] text-secondary">{resumable.video.channel}</p>
                <div className="mt-2 flex items-center gap-2">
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
          )}

          {session &&
            friendsWatching.slice(0, resumable ? 1 : 2).map((friend) => {
              const video = friend.video!;
              const invited = invitedIds.includes(friend.id);
              return (
                <div
                  key={friend.id}
                  className="flex items-center gap-3 rounded-xl border border-subtle bg-surface p-2.5"
                >
                  <button
                    type="button"
                    onClick={() => play(video)}
                    aria-label={`Watch ${video.title}`}
                    className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-hover sm:w-36 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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
                    <div className="flex items-center gap-1.5">
                      <Badge variant="online">
                        <span className="size-1.5 rounded-full bg-online" aria-hidden />
                        {friend.name}
                      </Badge>
                    </div>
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
      )}

      {/* Main Recommendations Grid */}
      <section aria-label="Recommended videos" className="mt-6 flex-1">
        {sourceLabel && (
          <p className="mb-3 text-[12px] font-semibold text-muted">{sourceLabel}</p>
        )}

        {recs.isPending && (
          <ul
            aria-label="Loading recommendations"
            className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          >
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
          <div role="alert" className="rounded-xl border border-subtle bg-surface p-6 text-sm">
            <p className="text-danger">{recs.error.message}</p>
            <Button size="sm" variant="secondary" onClick={() => recs.refetch()} className="mt-3">
              Try again
            </Button>
          </div>
        )}

        {recs.isSuccess && videos.length === 0 && (
          <div className="rounded-xl border border-subtle bg-surface p-6 text-sm text-secondary">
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
            <ul className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {videos.map((video) => (
                <RecommendationCard key={video.id} video={video} />
              ))}
            </ul>

            <div ref={sentinelRef} className="mt-6 flex flex-col items-center gap-3 py-4">
              {recs.isFetchingNextPage && (
                <ul
                  aria-label="Loading more recommendations"
                  className="grid w-full grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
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
                <Button size="sm" variant="secondary" onClick={() => recs.fetchNextPage()}>
                  Load more
                </Button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export const Route = createFileRoute("/")({ component: Home });
