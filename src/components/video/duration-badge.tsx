export function DurationBadge({
  duration,
  size = "md",
  className = "",
}: {
  duration?: string | null;
  size?: "sm" | "md";
  className?: string;
}) {
  if (!duration) return null;

  const sizeClass =
    size === "sm"
      ? "bottom-1 right-1 px-1 py-0.5 text-[10px]"
      : "bottom-1.5 right-1.5 px-1.5 py-0.5 text-[11px]";

  return (
    <span
      className={`pointer-events-none absolute select-none rounded-[min(var(--radius-thumb),6px)] bg-player/70 font-medium leading-none tracking-[0.01em] tabular-nums text-player-fg/95 ${sizeClass} ${className}`.trim()}
    >
      {duration}
    </span>
  );
}
