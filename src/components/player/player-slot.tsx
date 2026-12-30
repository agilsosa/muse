import { useEffect, useId, useRef } from "react";
import { usePlayerSession, type PlayerSlotKind } from "../../lib/player/player-session";

export function PlayerSlot({
  kind,
  className = "",
  emptyLabel,
}: {
  kind: PlayerSlotKind;
  className?: string;
  emptyLabel?: string;
}) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const { registerSlot, video } = usePlayerSession();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    registerSlot(id, kind, el);
    return () => registerSlot(id, kind, null);
  }, [id, kind, registerSlot]);

  return (
    <div
      ref={ref}
      data-player-slot={kind}
      className={`relative overflow-hidden bg-player ${className}`.trim()}
    >
      {!video && emptyLabel && (
        <div className="grid size-full place-items-center px-6 text-center">
          <p className="max-w-[34ch] text-sm text-player-fg/70">{emptyLabel}</p>
        </div>
      )}
    </div>
  );
}
