import { X } from "@phosphor-icons/react";
import type { Video } from "../lib/search";

export function PlayerDock({ video, onClose }: { video: Video; onClose: () => void }) {
  return (
    <aside
      aria-label="Video dock"
      className="order-1 flex flex-col overflow-hidden rounded-xl bg-panel wide:order-3"
    >
      <div className="aspect-video min-h-[200px] w-full bg-black">
        <iframe
          key={video.id}
          src={`https://www.youtube.com/embed/${encodeURIComponent(video.id)}?autoplay=1&playsinline=1&rel=0`}
          title={`Playing ${video.title}`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="size-full border-0"
        />
      </div>

      <div className="flex items-start gap-3 p-4">
        <div className="min-w-0">
          <p className="line-clamp-2 text-sm font-semibold">{video.title}</p>
          <p className="mt-1 truncate text-[13px] text-ink-soft">{video.channel}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close player"
          className="ml-auto grid size-8 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <X size={18} aria-hidden />
        </button>
      </div>
    </aside>
  );
}
