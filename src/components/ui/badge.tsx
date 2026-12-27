import type { HTMLAttributes } from "react";

export type BadgeVariant = "neutral" | "accent" | "online" | "danger";

const variants: Record<BadgeVariant, string> = {
  neutral: "bg-hover text-secondary border border-subtle",
  accent: "bg-accent-subtle text-primary border border-transparent",
  online: "bg-online/15 text-primary border border-online/30",
  danger: "bg-danger/12 text-danger border border-danger/30",
};

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  variant?: BadgeVariant;
};

export function Badge({ variant = "neutral", className = "", ...props }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[var(--radius-control)] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${variants[variant]} ${className}`.trim()}
      {...props}
    />
  );
}
