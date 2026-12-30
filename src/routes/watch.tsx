import {
  CaretDown,
  CaretUp,
  Monitor,
  Play,
  UsersThree,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ChannelAvatar } from "../components/video/channel-avatar";
import { LikeButton } from "../components/video/like-button";
import { PlayerSlot } from "../components/player/player-slot";
import { SaveToPlaylist } from "../components/playlists/save-to-playlist";
import { StageControls } from "../components/player/stage-controls";
import { SubscribeButton } from "../components/video/subscribe-button";
import { Badge, Button, Skeleton } from "../components/ui";
import { usePlayerSession } from "../lib/player/player-session";
import { playlistQuery, toVideo } from "../lib/library/playlists";
import { useRoomSession } from "../lib/rooms/room-session";
import { createRoom } from "../lib/rooms/rooms";
import type { Video } from "../lib/search/search";
import { useSession } from "../lib/auth/session";
import { videoDetailQuery } from "../lib/player/video-detail";

function WatchPage() {
  const { v, t, list } = Route.useSearch();
  const navigate = useNavigate();
  const { data: authSession } = useSession();
  const roomSession = useRoomSession();
  const {
    video: activeVideo,
    inRoom,
    theater,
    toggleTheater,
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
  const needsPlaylistRestore = Boolean(list && !inRoom && queue?.playlistId !== list);
  const restoredPlaylist = useQuery({
    ...playlistQuery(list ?? ""),
    enabled: needsPlaylistRestore,
    retry: false,
  });

  const [descExpanded, setDescExpanded] = useState(false);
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

  // Reset description expansion on video change
  useEffect(() => {
    setDescExpanded(false);
    setRoomError(null);
  }, [videoId]);

  // "t" keyboard shortcut for Theater mode on desktop
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "t" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, button, a, [contenteditable='true']")) return;
      event.preventDefault();
      toggleTheater();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleTheater]);

  const currentVideo: Video | null =
    (activeVideo?.id === videoId ? activeVideo : null) ?? detail.data?.video ?? activeVideo;

  function openVideo(target: Video) {
    play(target, 0);
    navigate({ to: "/watch", search: { v: target.id } });
  }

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
          <p className="mt-2 text-sm text-secondary">
            Pick a video to start watching.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Link
              to="/"
              className="inline-flex h-9 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover"
            >
              Go home
            </Link>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent("muse:focus-search"))}
              className="inline-flex h-9 items-center rounded-lg border border-strong bg-surface px-4 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-hover"
            >
              Search
            </button>
          </div>
        </div>
      </div>
    );
  }

  const description = detail.data?.description ?? null;
  const viewCount = detail.data?.viewCount ?? null;
  const publishedText = detail.data?.publishedText ?? null;
  const channelThumbnail = detail.data?.channelThumbnail ?? null;
  const related = detail.data?.related ?? [];
  const channelName = currentVideo?.channel || detail.data?.video.channel || "";
  const channelId = currentVideo?.channelId ?? detail.data?.video.channelId ?? null;

  const sideColumn = (
    <aside aria-label="Up next" className="flex flex-col gap-5">
      {queue && queue.items.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-subtle bg-surface">
          <div className="flex items-center justify-between gap-2 border-b border-subtle px-3.5 py-2.5">
            <div className="min-w-0">
              <Link
                to="/playlist/$id"
                params={{ id: queue.playlistId }}
                className="block truncate text-[13px] font-semibold text-primary hover:underline"
              >
                {queue.name}
              </Link>
              <p className="text-[11px] tabular-nums text-secondary">
                {queueIndex + 1} of {queue.items.length}
              </p>
            </div>
            <Badge variant="accent">Queue</Badge>
          </div>
          <ul className="max-h-72 divide-y divide-subtle overflow-y-auto">
            {queue.items.map((item, idx) => {
              const isCurrent = idx === queueIndex;
              return (
                <li key={item.videoId}>
                  <button
                    type="button"
                    onClick={() => playQueueIndex(idx)}
                    className={`flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
                      isCurrent ? "bg-accent-subtle" : ""
                    }`}
                  >
                    <span className="w-4 shrink-0 text-center text-[11px] tabular-nums text-muted">
                      {isCurrent ? <Play size={11} weight="fill" className="mx-auto text-accent" /> : idx + 1}
                    </span>
                    {item.thumbnail ? (
                      <img
                        src={item.thumbnail}
                        alt=""
                        width={80}
                        height={45}
                        loading="lazy"
                        className="aspect-video w-20 shrink-0 rounded-md bg-hover object-cover"
                      />
                    ) : (
                      <span className="aspect-video w-20 shrink-0 rounded-md bg-hover" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block text-[12px] font-semibold leading-4 text-primary">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-secondary">
                        {item.channel}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-label="Related videos">
        {detail.isPending && (
          <ul aria-label="Loading related videos" className="flex flex-col gap-2.5">
            {[0, 1, 2, 3, 4].map((row) => (
              <li key={row} className="flex gap-2.5">
                <Skeleton className="aspect-video w-36 shrink-0" />
                <div className="flex flex-1 flex-col gap-1.5 py-0.5">
                  <Skeleton className="h-3.5 w-full" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </li>
            ))}
          </ul>
        )}

        {detail.isError && (
          <div role="alert" className="rounded-xl border border-subtle bg-surface p-3 text-[13px]">
            <p className="text-secondary">Could not load related videos.</p>
            <Button size="sm" variant="secondary" onClick={() => detail.refetch()} className="mt-2">
              Try again
            </Button>
          </div>
        )}

        {detail.isSuccess && related.length === 0 && (
          <p className="text-[13px] text-secondary">No related videos available.</p>
        )}

        {related.length > 0 && (
          <ul className="flex flex-col gap-1">
            {related.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => openVideo(item)}
                  className="flex w-full gap-2.5 rounded-lg p-1.5 text-left transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <div className="relative aspect-video w-36 shrink-0 overflow-hidden rounded-lg bg-hover">
                    {item.thumbnail && (
                      <img
                        src={item.thumbnail}
                        alt=""
                        width={144}
                        height={81}
                        loading="lazy"
                        className="size-full object-cover"
                      />
                    )}
                    {item.duration && (
                      <span className="absolute bottom-1 right-1 rounded bg-player/85 px-1 py-0.5 text-[10px] font-semibold tabular-nums text-player-fg">
                        {item.duration}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 py-0.5">
                    <p className="line-clamp-2 text-[13px] font-semibold leading-4 text-primary">
                      {item.title}
                    </p>
                    {item.channel && (
                      <p className="mt-1 truncate text-[12px] text-secondary">{item.channel}</p>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );

  const metadataSection = (
    <div className="mt-4 flex flex-col gap-4 px-4 wide:px-0">
      <div>
        <h1 className="text-lg font-semibold leading-snug tracking-[-0.015em] text-primary sm:text-xl">
          {currentVideo?.title ?? "Loading video…"}
        </h1>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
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
                <p className="truncate text-[12px] text-secondary">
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
                className="ml-1 shrink-0"
              />
            )}
          </div>

          {currentVideo && (
            <div className="flex flex-wrap items-start gap-2">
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

              <Button
                variant="secondary"
                size="sm"
                onClick={toggleTheater}
                aria-pressed={theater}
                title="Toggle theater mode (t)"
                className="hidden wide:inline-flex"
              >
                <Monitor size={15} aria-hidden />
                {theater ? "Standard" : "Theater"}
              </Button>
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
        <div className="rounded-xl border border-subtle bg-surface p-3.5 text-[13px] leading-5 text-primary/90">
          <p className={`whitespace-pre-wrap break-words ${descExpanded ? "" : "line-clamp-3"}`}>
            {description}
          </p>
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
        </div>
      )}
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col pb-10 wide:px-6 wide:py-5">
      {theater ? (
        <>
          <div className="w-full">
            <div className="sticky top-0 z-10 bg-canvas wide:static">
              <PlayerSlot
                kind="stage"
                className="mx-auto aspect-video max-h-[72dvh] w-full wide:rounded-[var(--radius-card)]"
              />
            </div>
            <StageControls />
          </div>

          <div className="mt-2 flex flex-col gap-6 wide:grid wide:grid-cols-[minmax(0,1fr)_360px] wide:items-start wide:gap-6">
            <div className="min-w-0">{metadataSection}</div>
            <div className="px-4 wide:mt-4 wide:px-0">{sideColumn}</div>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-6 wide:grid wide:grid-cols-[minmax(0,1fr)_360px] wide:items-start wide:gap-6">
          <div className="min-w-0">
            <div className="sticky top-0 z-10 bg-canvas wide:static">
              <PlayerSlot kind="stage" className="aspect-video w-full wide:rounded-[var(--radius-card)]" />
            </div>
            <StageControls />
            {metadataSection}
          </div>

          <div className="px-4 wide:px-0">{sideColumn}</div>
        </div>
      )}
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
