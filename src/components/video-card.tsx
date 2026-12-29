import { Check, Plus } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { usePlayerSession } from "../lib/player-session";
import type { CardStyle } from "../lib/preferences";
import { useRoomSession } from "../lib/room-session";
import type { Video } from "../lib/search";
import { ChannelAvatar } from "./channel-avatar";
import { VideoActionMenu } from "./video-action-menu";

export function VideoCard({
  video,
  cardStyle,
  showChannel = true,
  channelThumbnail,
  hideChannelLink = false,
}: {
  video: Video;
  cardStyle: CardStyle;
  showChannel?: boolean;
  channelThumbnail?: string | null;
  hideChannelLink?: boolean;
}) {
  const { play, inRoom } = usePlayerSession();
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

  const wrapperClass =
    cardStyle === "framed"
      ? "group flex flex-col border border-subtle bg-surface/75 p-3 transition-colors duration-200 hover:border-strong hover:bg-surface"
      : cardStyle === "elevated"
        ? "group flex flex-col border border-subtle bg-surface/90 p-2.5 ring-4 ring-black/10 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-strong motion-reduce:hover:translate-y-0"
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
              handleQueue();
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

      <div className="mt-3 flex items-start gap-2.5 px-0.5">
        {showChannel && channelThumbnail !== undefined && (
          video.channelId ? (
            <Link
              to="/channel/$id"
              params={{ id: video.channelId }}
              aria-label={video.channel}
              className="mt-0.5 shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <ChannelAvatar name={video.channel} src={channelThumbnail} size="xs" />
            </Link>
          ) : (
            <ChannelAvatar
              name={video.channel}
              src={channelThumbnail}
              size="xs"
              className="mt-0.5"
            />
          )
        )}

        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => play(video)}
            className="line-clamp-2 text-left text-[15px] font-semibold leading-snug tracking-[-0.01em] text-primary transition-colors duration-150 group-hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {video.title}
          </button>

          {showChannel && video.channel && (
            <p className="mt-1 truncate text-[13px] text-secondary">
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

          {meta && (
            <p className="mt-0.5 truncate text-[12px] tabular-nums text-muted">{meta}</p>
          )}
        </div>

        <VideoActionMenu
          video={video}
          hideChannelLink={hideChannelLink}
          className="-mr-1.5 -mt-1"
        />
      </div>
    </li>
  );
}
