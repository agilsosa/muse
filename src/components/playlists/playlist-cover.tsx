import { Playlist } from "@phosphor-icons/react";
import { playlistTone } from "../../lib/library/playlists";

export function PlaylistCover({
  thumbnails,
  color,
  className = "",
}: {
  thumbnails: readonly (string | null | undefined)[];
  color: string;
  className?: string;
}) {
  const valid = thumbnails.filter((src): src is string => Boolean(src));
  const images =
    valid.length <= 4
      ? valid
      : [
          valid[0],
          valid[Math.floor((valid.length - 1) / 3)],
          valid[Math.floor(((valid.length - 1) * 2) / 3)],
          valid[valid.length - 1],
        ];
  const tone = playlistTone[color] ?? "bg-frame";

  if (images.length === 0) {
    return (
      <div
        aria-hidden
        className={`grid aspect-square place-items-center overflow-hidden rounded-lg text-black/45 ${tone} ${className}`}
      >
        <Playlist size={24} weight="regular" />
      </div>
    );
  }

  if (images.length === 1) {
    return (
      <div aria-hidden className={`aspect-square overflow-hidden rounded-lg bg-line ${className}`}>
        <img src={images[0]} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="size-full object-cover" />
      </div>
    );
  }

  if (images.length === 2) {
    return (
      <div
        aria-hidden
        className={`grid aspect-square grid-cols-2 gap-px overflow-hidden rounded-lg bg-panel ${className}`}
      >
        {images.map((src, index) => (
          <img
            key={`${src}-${index}`}
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="min-h-0 min-w-0 size-full object-cover"
          />
        ))}
      </div>
    );
  }

  if (images.length === 3) {
    return (
      <div
        aria-hidden
        className={`grid aspect-square grid-cols-2 grid-rows-2 gap-px overflow-hidden rounded-lg bg-panel ${className}`}
      >
        <img
          src={images[0]}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="row-span-2 min-h-0 min-w-0 size-full object-cover"
        />
        <img
          src={images[1]}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="min-h-0 min-w-0 size-full object-cover"
        />
        <img
          src={images[2]}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="min-h-0 min-w-0 size-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden
      className={`grid aspect-square grid-cols-2 grid-rows-2 gap-px overflow-hidden rounded-lg bg-panel ${className}`}
    >
      {images.map((src, index) => (
        <img
          key={`${src}-${index}`}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="min-h-0 min-w-0 size-full object-cover"
        />
      ))}
    </div>
  );
}
