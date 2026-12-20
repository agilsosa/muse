import { Link } from "@tanstack/react-router";
import { usePlayer } from "../lib/player";
import type { Video } from "../lib/search";

export function VideoRow({ video, showChannel = true }: { video: Video; showChannel?: boolean }) {
  const { play } = usePlayer();

  return (
    <li className="py-2">
      <div className="relative -mx-2 flex cursor-pointer gap-4 rounded-lg p-2 transition-colors duration-150 hover:bg-ink/[0.04]">
        <button
          type="button"
          onClick={() => play(video)}
          aria-label={`Play ${video.title}`}
          className="absolute inset-0 cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        />

        {video.thumbnail ? (
          <img
            src={video.thumbnail}
            alt=""
            width={160}
            height={90}
            loading="lazy"
            className="aspect-video w-28 shrink-0 rounded-lg bg-line object-cover sm:w-40"
          />
        ) : (
          <div className="aspect-video w-28 shrink-0 rounded-lg bg-line sm:w-40" />
        )}

        <div className="min-w-0 flex-1 self-center">
          <p className="line-clamp-2 text-sm font-semibold">{video.title}</p>

          {showChannel && video.channel && (
            <p className="mt-1 truncate text-[13px] text-ink-soft">
              {video.channelId ? (
                <Link
                  to="/channel/$id"
                  params={{ id: video.channelId }}
                  className="relative z-10 rounded transition-colors duration-150 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  {video.channel}
                </Link>
              ) : (
                video.channel
              )}
            </p>
          )}
        </div>

        {video.duration && (
          <span className="shrink-0 self-center text-[12px] tabular-nums text-ink-soft">
            {video.duration}
          </span>
        )}
      </div>
    </li>
  );
}
