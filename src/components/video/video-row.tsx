import { Check, Plus } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { usePlayerSession } from "../../lib/player/player-session";
import { useRoomSession } from "../../lib/rooms/room-session";
import type { Video } from "../../lib/search/search";
import { Skeleton } from "../ui";
import { VideoActionMenu } from "./video-action-menu";

export function VideoRowSkeletonList({ count = 3 }: { count?: number }) {
  return (
    <ul aria-hidden className="flex flex-col gap-3 sm:gap-2">
      {Array.from({ length: count }).map((_, idx) => (
        <li key={idx}>
          <div className="-mx-2.5 flex flex-col gap-3 p-2.5 sm:flex-row sm:items-start sm:gap-5">
            <Skeleton
              className="aspect-video w-full shrink-0 bg-active sm:w-72 md:w-80 lg:w-[340px]"
              style={{ borderRadius: "var(--radius-thumb)" }}
            />
            <div className="flex flex-1 flex-col gap-2.5 sm:py-1">
              <Skeleton className="h-5 w-4/5 bg-active" />
              <Skeleton className="h-4 w-2/5 bg-active" />
              <Skeleton className="mt-1 h-3.5 w-1/4 bg-active" />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function VideoRow({ video, showChannel = true }: { video: Video; showChannel?: boolean }) {
  const { play, inRoom } = usePlayerSession();
  const { room, status, sendQueueAdd } = useRoomSession();
  const [queued, setQueued] = useState(false);

  const canQueueToRoom = Boolean(inRoom && room && !room.you.guest && status === "connected");
  const meta = [video.viewCount, video.publishedText].filter(Boolean).join(" · ");

  function handleQueueAdd() {
    if (sendQueueAdd(video)) {
      setQueued(true);
      setTimeout(() => setQueued(false), 1800);
    }
  }

  return (
    <li>
      <div
        className="group -mx-2.5 flex flex-col gap-3 p-2.5 transition-colors duration-150 hover:bg-hover/70 sm:flex-row sm:items-start sm:gap-5"
        style={{ borderRadius: "var(--radius-card)" }}
      >
        <div className="relative w-full shrink-0 sm:w-72 md:w-80 lg:w-[340px]">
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
                  width={480}
                  height={270}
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
                <span className="absolute bottom-2 right-2 rounded-[var(--radius-sm)] bg-player/85 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-player-fg">
                  {video.duration}
                </span>
              )}
            </div>
          </button>

          {canQueueToRoom && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                handleQueueAdd();
              }}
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

        <div className="flex min-w-0 flex-1 items-start gap-2 sm:py-0.5">
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => play(video)}
              className="line-clamp-2 text-left text-[15px] font-semibold leading-snug tracking-[-0.01em] text-primary transition-colors duration-150 group-hover:text-accent sm:text-[17px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {video.title}
            </button>

            {meta && (
              <p className="mt-1 truncate text-[12px] tabular-nums text-muted sm:text-[13px]">
                {meta}
              </p>
            )}

            {showChannel && video.channel && (
              <p className="mt-1.5 truncate text-[13px] font-medium text-secondary sm:mt-2">
                {video.channelId ? (
                  <Link
                    to="/channel/$id"
                    params={{ id: video.channelId }}
                    className="rounded transition-colors duration-150 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    {video.channel}
                  </Link>
                ) : (
                  video.channel
                )}
              </p>
            )}
          </div>

          <VideoActionMenu video={video} className="-mr-1.5 -mt-1" />
        </div>
      </div>
    </li>
  );
}
