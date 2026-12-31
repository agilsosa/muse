import {
  CaretDown,
  CaretUp,
  Play,
  UsersThree,
} from "@phosphor-icons/react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { LoadMore } from "../components/layout/load-more";
import { ChannelAvatar } from "../components/video/channel-avatar";
import { DurationBadge } from "../components/video/duration-badge";
import { LikeButton } from "../components/video/like-button";
import {
  VideoCard,
  VideoCardSkeletonItems,
  nextPageSkeletonCount,
  skeletonCountByDensity,
} from "../components/video/video-card";
import { PlayerSlot } from "../components/player/player-slot";
import { SaveToPlaylist } from "../components/playlists/save-to-playlist";
import { StageControls } from "../components/player/stage-controls";
import { SubscribeButton } from "../components/video/subscribe-button";
import { Badge, Button, buttonClassName } from "../components/ui";
import { usePlayerSession } from "../lib/player/player-session";
import { playlistQuery, toVideo } from "../lib/library/playlists";
import { gridColumnsByDensity, usePreferences } from "../lib/preferences";
import { useRoomSession } from "../lib/rooms/room-session";
import { createRoom } from "../lib/rooms/rooms";
import { uniqueVideos, type Video } from "../lib/search/search";
import { useSession } from "../lib/auth/session";
import { relatedVideosInfiniteQuery, videoDetailQuery } from "../lib/player/video-detail";

function WatchPage() {
  const { v, t, list } = Route.useSearch();
  const navigate = useNavigate();
  const { data: authSession } = useSession();
  const { preferences } = usePreferences();
  const roomSession = useRoomSession();
  const {
    video: activeVideo,
    inRoom,
    queue,
    index: queueIndex,
    play,
    playPlaylist,
    playQueueIndex,
    player,
  } = usePlayerSession();

  const videoId = v || activeVideo?.id || "";
  const detail = useQuery({
    ...videoDetailQuery(videoId),
    enabled: Boolean(videoId),
  });
  const relatedFeed = useInfiniteQuery({
    ...relatedVideosInfiniteQuery(videoId),
    enabled: Boolean(videoId && detail.isSuccess),
  });
  const needsPlaylistRestore = Boolean(list && !inRoom && queue?.playlistId !== list);
  const restoredPlaylist = useQuery({
    ...playlistQuery(list ?? ""),
    enabled: needsPlaylistRestore,
    retry: false,
  });

  const [descExpanded, setDescExpanded] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [startingRoom, setStartingRoom] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);

  // Restore playlist queue from ?list=... on page reload or direct link
  useEffect(() => {
    if (!needsPlaylistRestore || !restoredPlaylist.data) return;
    if (restoredPlaylist.data.items.length === 0) return;
    playPlaylist(restoredPlaylist.data, v, { openWatch: false, startAt: t ?? 0 });
  }, [needsPlaylistRestore, restoredPlaylist.data, v, t, playPlaylist]);

  // If user opened /watch?v=... directly (e.g. refresh, shared link, or browser back/forward),
  // start playback once detail loads without clobbering an active playlist transition.
  const lastHandledUrlVideo = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!v || inRoom) return;
    // Wait for ?list=... playlist restore to settle before falling back to solo playback.
    if (needsPlaylistRestore && !restoredPlaylist.isError) return;
    if (activeVideo?.id === v) {
      lastHandledUrlVideo.current = v;
      return;
    }
    if (lastHandledUrlVideo.current === v) return;

    if (queue) {
      const idx = queue.items.findIndex((item) => item.videoId === v);
      if (idx >= 0) {
        lastHandledUrlVideo.current = v;
        playQueueIndex(idx);
        return;
      }
    }

    if (detail.data?.video && detail.data.video.id === v) {
      lastHandledUrlVideo.current = v;
      play(detail.data.video, t ?? 0, { openWatch: false });
    }
  }, [
    v,
    t,
    inRoom,
    needsPlaylistRestore,
    restoredPlaylist.isError,
    activeVideo?.id,
    queue,
    detail.data?.video,
    play,
    playQueueIndex,
  ]);

  // Reset description expansion and room error on video change
  useEffect(() => {
    setDescExpanded(false);
    setRoomError(null);
  }, [videoId]);

  const currentVideo: Video | null =
    (activeVideo?.id === videoId ? activeVideo : null) ?? detail.data?.video ?? activeVideo;

  async function handleStartRoom() {
    if (!currentVideo || startingRoom) return;
    if (!authSession) {
      navigate({ to: "/sign-in" });
      return;
    }

    setStartingRoom(true);
    setRoomError(null);

    try {
      const initialQueue = queue
        ? queue.items.slice(queueIndex + 1, queueIndex + 51).map(toVideo)
        : undefined;
      const { roomId } = await createRoom({
        video: currentVideo,
        positionSeconds: player.getCurrentTime(),
        playing: player.playing,
        rate: player.rate,
        queue: initialQueue && initialQueue.length > 0 ? initialQueue : undefined,
      });
      roomSession.enterRoom(roomId);
      navigate({ to: "/rooms/$id", params: { id: roomId } });
    } catch (cause) {
      setRoomError(cause instanceof Error ? cause.message : "Could not start a room. Try again.");
      setStartingRoom(false);
    }
  }

  if (!videoId) {
    return (
      <div className="grid min-h-full place-items-center p-6">
        <div className="max-w-sm text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Nothing playing</h1>
          <p className="mt-2 text-sm text-secondary">Pick a video to start watching.</p>
          <div className="mt-4 flex justify-center gap-2">
            <Link to="/" className={buttonClassName({ variant: "primary" })}>
              Go home
            </Link>
            <Button
              variant="secondary"
              onClick={() => window.dispatchEvent(new CustomEvent("muse:focus-search"))}
            >
              Search
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const description = detail.data?.description ?? null;
  const canToggleDescription = Boolean(
    description && (description.length > 160 || description.includes("\n")),
  );
  const viewCount = detail.data?.viewCount ?? null;
  const publishedText = detail.data?.publishedText ?? null;
  const channelThumbnail = detail.data?.channelThumbnail ?? null;
  const related = uniqueVideos([
    ...(detail.data?.related ?? []),
    ...(relatedFeed.data?.pages.flatMap((page) => page.videos) ?? []),
  ]).filter((item) => item.id !== videoId);
  const channelName = currentVideo?.channel || detail.data?.video.channel || "";
  const channelId = currentVideo?.channelId ?? detail.data?.video.channelId ?? null;
  const gridClass = gridColumnsByDensity[preferences.gridDensity];
  const skeletonCount = skeletonCountByDensity[preferences.gridDensity] * 2;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col pb-12 wide:px-6 wide:py-5">
      {/* Cinema Stage */}
      <div className="w-full">
        <div className="sticky top-0 z-10 bg-canvas wide:static">
          <PlayerSlot
            kind="stage"
            className="mx-auto aspect-video w-full wide:max-h-[75dvh] wide:w-[min(100%,calc(75dvh*16/9))] wide:rounded-[var(--radius-card)]"
          />
        </div>
        <div className="px-4 wide:px-0">
          <StageControls />
        </div>
      </div>

      {/* Metadata & Action Bar */}
      <section aria-label="Video details" className="mt-5 flex flex-col gap-4 px-4 wide:px-0">
        <div>
          <h1 className="text-lg font-semibold leading-snug tracking-[-0.015em] text-primary sm:text-[22px]">
            {currentVideo?.title ?? "Loading video…"}
          </h1>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <div className="flex min-w-0 items-center gap-3">
              <ChannelAvatar name={channelName} src={channelThumbnail} size="sm" />
              <div className="min-w-0">
                {channelId ? (
                  <Link
                    to="/channel/$id"
                    params={{ id: channelId }}
                    className="block truncate text-sm font-semibold text-primary hover:underline"
                  >
                    {channelName}
                  </Link>
                ) : (
                  <p className="truncate text-sm font-semibold text-primary">{channelName}</p>
                )}
                {(viewCount || publishedText) && (
                  <p className="truncate text-[12px] tabular-nums text-secondary">
                    {[viewCount, publishedText].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
              {channelId && channelName && (
                <SubscribeButton
                  channel={{
                    id: channelId,
                    name: channelName,
                    thumbnail: channelThumbnail,
                  }}
                  size="sm"
                  unsubscribedVariant="secondary"
                  className="ml-1 shrink-0"
                />
              )}
            </div>

            {currentVideo && (
              <div className="flex flex-wrap items-center gap-2">
                <LikeButton video={currentVideo} />
                <SaveToPlaylist video={currentVideo} />

                {!inRoom && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleStartRoom}
                    disabled={startingRoom}
                    title={authSession ? "Watch this video with friends" : "Sign in to start a room"}
                  >
                    <UsersThree size={15} aria-hidden />
                    {startingRoom ? "Starting room…" : "Watch with friends"}
                  </Button>
                )}
              </div>
            )}
          </div>

          {roomError && (
            <p role="alert" className="mt-2 text-[12px] text-danger">
              {roomError}
            </p>
          )}
        </div>

        {description && (
          <div className="rounded-[var(--radius-card)] border border-subtle bg-surface/80 px-4 py-3 text-[13px] leading-5 text-primary/90">
            <p className={`whitespace-pre-wrap break-words ${descExpanded ? "" : "line-clamp-2"}`}>
              {description}
            </p>
            {canToggleDescription && (
              <button
                type="button"
                onClick={() => setDescExpanded((prev) => !prev)}
                className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-secondary transition-colors duration-150 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {descExpanded ? (
                  <>
                    Show less <CaretUp size={12} aria-hidden />
                  </>
                ) : (
                  <>
                    Show more <CaretDown size={12} aria-hidden />
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Collapsible Playlist Queue (when playing a playlist) */}
      {queue && queue.items.length > 0 && (
        <section
          aria-label="Playlist queue"
          className="mt-5 px-4 wide:px-0"
        >
          <div className="overflow-hidden rounded-[var(--radius-card)] border border-subtle bg-surface">
            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <Badge variant="accent">Queue</Badge>
                <Link
                  to="/playlist/$id"
                  params={{ id: queue.playlistId }}
                  className="truncate text-[13px] font-semibold text-primary hover:underline"
                >
                  {queue.name}
                </Link>
                <span className="shrink-0 text-[12px] tabular-nums text-secondary">
                  {queueIndex + 1} of {queue.items.length}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setQueueOpen((prev) => !prev)}
                aria-expanded={queueOpen}
                className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-control)] px-2 text-[12px] font-semibold text-secondary transition-colors duration-150 hover:bg-hover hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {queueOpen ? (
                  <>
                    Hide <CaretUp size={12} aria-hidden />
                  </>
                ) : (
                  <>
                    Show list <CaretDown size={12} aria-hidden />
                  </>
                )}
              </button>
            </div>

            {queueOpen && (
              <ul className="max-h-72 divide-y divide-subtle overflow-y-auto border-t border-subtle">
                {queue.items.map((item, idx) => {
                  const isCurrent = idx === queueIndex;
                  return (
                    <li key={item.videoId}>
                      <button
                        type="button"
                        onClick={() => playQueueIndex(idx)}
                        className={`flex w-full items-center gap-3 px-4 py-2 text-left transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
                          isCurrent ? "bg-accent-subtle" : ""
                        }`}
                      >
                        <span className="w-5 shrink-0 text-center text-[11px] tabular-nums text-muted">
                          {isCurrent ? (
                            <Play size={11} weight="fill" className="mx-auto text-accent" />
                          ) : (
                            idx + 1
                          )}
                        </span>
                        <span className="relative aspect-video w-20 shrink-0 overflow-hidden rounded-[var(--radius-thumb)] bg-hover">
                          {item.thumbnail && (
                            <img
                              src={item.thumbnail}
                              alt=""
                              width={80}
                              height={45}
                              loading="lazy"
                              className="size-full object-cover"
                            />
                          )}
                          <DurationBadge duration={item.duration} size="sm" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-1 block text-[13px] font-semibold text-primary">
                            {item.title}
                          </span>
                          <span className="mt-0.5 block truncate text-[12px] text-secondary">
                            {item.channel}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      )}

      {/* Related Videos Grid */}
      <section aria-label="Related videos" className="mt-8 border-t border-subtle px-4 pt-6 wide:px-0">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-primary">
          Related videos
        </h2>

        {detail.isPending && (
          <ul aria-label="Loading related videos" className={`mt-4 grid ${gridClass}`}>
            <VideoCardSkeletonItems count={skeletonCount} cardStyle={preferences.cardStyle} />
          </ul>
        )}

        {detail.isError && (
          <div
            role="alert"
            className="mt-4 rounded-[var(--radius-card)] border border-subtle bg-surface p-5 text-[13px]"
          >
            <p className="text-secondary">Could not load related videos.</p>
            <Button size="sm" variant="secondary" onClick={() => detail.refetch()} className="mt-3">
              Try again
            </Button>
          </div>
        )}

        {detail.isSuccess && related.length === 0 && (
          <p className="mt-4 text-[13px] text-secondary">No related videos available.</p>
        )}

        {related.length > 0 && (
          <>
            <ul className={`mt-4 grid ${gridClass}`}>
              {related.map((item) => (
                <VideoCard key={item.id} video={item} cardStyle={preferences.cardStyle} />
              ))}
              {relatedFeed.isFetchingNextPage && (
                <VideoCardSkeletonItems
                  count={nextPageSkeletonCount(related.length, preferences.gridDensity)}
                  cardStyle={preferences.cardStyle}
                />
              )}
            </ul>

            <LoadMore
              hasMore={Boolean(relatedFeed.hasNextPage)}
              loading={relatedFeed.isFetchingNextPage}
              error={
                relatedFeed.isFetchNextPageError
                  ? "Could not load more related videos."
                  : null
              }
              onLoad={() => void relatedFeed.fetchNextPage()}
            />
          </>
        )}
      </section>
    </div>
  );
}

export const Route = createFileRoute("/watch")({
  validateSearch: (search: Record<string, unknown>): { v?: string; t?: number; list?: string } => {
    const v = typeof search.v === "string" && search.v.trim() ? search.v.trim() : undefined;
    const rawT = Number(search.t);
    const t = Number.isFinite(rawT) && rawT > 0 ? Math.floor(rawT) : undefined;
    const list =
      typeof search.list === "string" && search.list.trim() ? search.list.trim() : undefined;
    return { v, t, list };
  },
  component: WatchPage,
});
