import { Link } from "@tanstack/react-router";
import { usePlayer } from "../lib/player";
import type { Video } from "../lib/search";

export function VideoRow({ video, showChannel = true }: { video: Video; showChannel?: boolean }) {
  const { play } = usePlayer();

  return (
    <li className="flex gap-4 py-4">
      <button
        type="button"
        onClick={() => play(video)}
        aria-label={`Play ${video.title}`}
        className="shrink-0 cursor-pointer rounded-lg transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        {video.thumbnail ? (
          <img
            src={video.thumbnail}
            alt=""
            width={160}
            height={90}
            loading="lazy"
            className="aspect-video w-28 rounded-lg bg-line object-cover sm:w-40"
          />
        ) : (
          <div className="aspect-video w-28 rounded-lg bg-line sm:w-40" />
        )}
      </button>

      <div className="min-w-0 self-center">
        <button
          type="button"
          onClick={() => play(video)}
          className="cursor-pointer text-left transition-colors duration-150 hover:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <p className="line-clamp-2 text-sm font-semibold">{video.title}</p>
        </button>

        <p className="mt-1 truncate text-[13px] text-ink-soft">
          {showChannel &&
            (video.channelId ? (
              <Link
                to="/channel/$id"
                params={{ id: video.channelId }}
                className="transition-colors duration-150 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                {video.channel}
              </Link>
            ) : (
              video.channel
            ))}
          {showChannel && video.duration && <span> · </span>}
          {video.duration}
        </p>
      </div>
    </li>
  );
}
