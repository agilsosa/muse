import type { HTMLAttributes } from "react";

export function Skeleton({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-lg bg-hover motion-safe:animate-pulse ${className}`.trim()}
      {...props}
    />
  );
}
