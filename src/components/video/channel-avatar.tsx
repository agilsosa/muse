import { useEffect, useState } from "react";

type ChannelAvatarSize = "xs" | "sm" | "md" | "lg";

const sizeClasses: Record<ChannelAvatarSize, string> = {
  xs: "size-6 text-[11px]",
  sm: "size-9 text-sm",
  md: "size-12 text-base",
  lg: "size-16 sm:size-20 text-xl sm:text-2xl",
};

const sizePixels: Record<ChannelAvatarSize, number> = {
  xs: 24,
  sm: 36,
  md: 48,
  lg: 80,
};

const fallbackTones = [
  "bg-accent-subtle text-primary",
  "bg-tone-coral/20 text-primary",
  "bg-tone-sage/20 text-primary",
  "bg-tone-mist/20 text-primary",
  "bg-tone-plum/20 text-primary",
] as const;

function hashName(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function initialFor(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  const first = trimmed.startsWith("@") ? trimmed.slice(1) : trimmed;
  return (first.charAt(0) || "?").toUpperCase();
}

export function ChannelAvatar({
  name,
  src,
  size = "md",
  className = "",
}: {
  name: string;
  src?: string | null;
  size?: ChannelAvatarSize;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const cleanSrc = src?.trim() || null;
  const px = sizePixels[size];
  const tone = fallbackTones[hashName(name || "channel") % fallbackTones.length];

  if (cleanSrc && !failed) {
    return (
      <img
        src={cleanSrc}
        alt=""
        width={px}
        height={px}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        onLoad={(event) => {
          if (event.currentTarget.naturalWidth === 0) setFailed(true);
        }}
        className={`shrink-0 rounded-full bg-hover object-cover ${sizeClasses[size]} ${className}`.trim()}
      />
    );
  }

  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full font-semibold select-none ${tone} ${sizeClasses[size]} ${className}`.trim()}
    >
      {initialFor(name)}
    </span>
  );
}
