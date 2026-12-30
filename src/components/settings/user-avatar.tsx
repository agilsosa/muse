import { userAvatarUrl } from "../../lib/auth/avatar";

const sizeClasses = {
  xs: "size-6 text-[10px]",
  sm: "size-7 text-[11px]",
  md: "size-9 text-[13px]",
  lg: "size-14 text-base",
} as const;

export function UserAvatar({
  userId,
  name,
  avatarVersion,
  size = "sm",
  className = "",
}: {
  userId?: string | null;
  name?: string | null;
  avatarVersion?: number | null;
  size?: keyof typeof sizeClasses;
  className?: string;
}) {
  const initial = (name || "?").slice(0, 1).toUpperCase();

  if (!userId) {
    return (
      <span
        aria-hidden
        className={`grid shrink-0 place-items-center rounded-[var(--radius-control)] bg-accent-subtle font-semibold text-primary ${sizeClasses[size]} ${className}`.trim()}
      >
        {initial}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 overflow-hidden rounded-[var(--radius-control)] border border-subtle bg-surface ${sizeClasses[size]} ${className}`.trim()}
    >
      <img
        src={userAvatarUrl(userId, avatarVersion)}
        alt=""
        width={64}
        height={64}
        loading="lazy"
        decoding="async"
        className="size-full object-cover [image-rendering:pixelated]"
      />
    </span>
  );
}
