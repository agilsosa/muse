import type { HTMLAttributes } from "react";

export type SurfaceTone = "canvas" | "sidebar" | "surface" | "elevated";

const tones: Record<SurfaceTone, string> = {
  canvas: "bg-canvas",
  sidebar: "bg-sidebar",
  surface: "bg-surface border border-subtle",
  elevated: "bg-elevated border border-subtle shadow-[var(--shadow-float)]",
};

export type SurfaceProps = HTMLAttributes<HTMLDivElement> & {
  tone?: SurfaceTone;
};

export function Surface({ tone = "surface", className = "", ...props }: SurfaceProps) {
  return <div className={`rounded-[var(--radius-card)] ${tones[tone]} ${className}`.trim()} {...props} />;
}
