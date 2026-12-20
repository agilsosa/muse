import { Check, Plus } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { usePlayerSession } from "../lib/player-session";
import { useRoomSession } from "../lib/room-session";
import type { Video } from "../lib/search";
import { Button } from "./ui";

export function VideoRow({ video, showChannel = true }: { video: Video; showChannel?: boolean }) {
  const { play, inRoom } = usePlayerSession();
  const { room, status, sendQueueAdd } = useRoomSession();
  const [queued, setQueued] = useState(false);

  const canQueueToRoom = Boolean(inRoom && room && !room.you.guest && status === "connected");

  function handleQueueAdd() {
    if (sendQueueAdd(video)) {
      setQueued(true);
      setTimeout(() => setQueued(false), 1800);
    }
  }

  return (
    <li className="py-[var(--space-row-y)]">
      <div className="-mx-2 flex items-center gap-3 rounded-lg p-2 transition-colors duration-150 hover:bg-hover">
        <button
          type="button"
          onClick={() => play(video)}
          aria-label={`Play ${video.title}`}
          className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-lg bg-hover text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-44"
        >
          {video.thumbnail && (
            <img
              src={video.thumbnail}
              alt=""
              width={176}
              height={99}
              loading="lazy"
              className="size-full object-cover"
            />
          )}
          {video.duration && (
            <span className="absolute bottom-1 right-1 rounded bg-player/85 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-player-fg">
              {video.duration}
            </span>
          )}
        </button>

        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => play(video)}
            className="line-clamp-2 text-left text-sm font-semibold leading-snug text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {video.title}
          </button>

          {showChannel && video.channel && (
            <p className="mt-1 truncate text-[13px] text-secondary">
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

        {canQueueToRoom && (
          <Button
            size="sm"
            variant={queued ? "primary" : "secondary"}
            onClick={handleQueueAdd}
            aria-label={`Add ${video.title} to room queue`}
          >
            {queued ? <Check size={13} weight="bold" aria-hidden /> : <Plus size={13} aria-hidden />}
            {queued ? "Queued" : "Queue"}
          </Button>
        )}
      </div>
    </li>
  );
}
