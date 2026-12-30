import {
  Play,
  Repeat,
  RepeatOnce,
  Shuffle,
  SkipBack,
  SkipForward,
} from "@phosphor-icons/react";
import { usePlayerSession } from "../../lib/player/player-session";
import { Button, IconButton } from "../ui";

export function StageControls() {
  const {
    video,
    inRoom,
    queue,
    index,
    shuffle,
    repeat,
    next,
    previous,
    toggleShuffle,
    cycleRepeat,
    player,
    resumeBlocked,
  } = usePlayerSession();

  if (!video) return null;

  const showAutoplayBlocked = player.autoplayBlocked && !player.playing;
  const showError = Boolean(player.error);
  const showQueue = !inRoom && Boolean(queue);

  if (!showAutoplayBlocked && !showError && !showQueue) return null;

  const controlDisabled = !player.ready || Boolean(player.error);
  const hasPrevious = !(index === 0 && repeat !== "all");
  const hasNext = queue ? !(index >= queue.items.length - 1 && repeat !== "all") : false;

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-[var(--radius-card)] border border-subtle bg-surface px-3 py-2.5 sm:px-4">
      {showAutoplayBlocked && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-thumb)] border border-subtle bg-canvas px-3 py-2 text-[13px]"
        >
          <span className="text-secondary">
            Autoplay was paused by your browser. Click play to sync.
          </span>
          <Button variant="primary" size="sm" onClick={resumeBlocked}>
            <Play size={13} weight="fill" aria-hidden />
            Play now
          </Button>
        </div>
      )}

      {showError && (
        <p role="alert" className="text-[13px] text-danger">
          {player.error}
        </p>
      )}

      {showQueue && queue && (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-primary">{queue.name}</p>
            <p className="text-[12px] tabular-nums text-secondary">
              {index + 1} / {queue.items.length}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <IconButton
              size="sm"
              onClick={toggleShuffle}
              disabled={controlDisabled}
              aria-label="Shuffle queue"
              aria-pressed={shuffle}
              className="aria-pressed:bg-accent-subtle aria-pressed:text-accent"
            >
              <Shuffle size={16} weight={shuffle ? "bold" : "regular"} aria-hidden />
            </IconButton>

            <IconButton
              size="sm"
              onClick={previous}
              disabled={controlDisabled || !hasPrevious}
              aria-label="Previous video"
            >
              <SkipBack size={16} aria-hidden />
            </IconButton>

            <IconButton
              size="sm"
              onClick={next}
              disabled={controlDisabled || !hasNext}
              aria-label="Next video"
            >
              <SkipForward size={16} aria-hidden />
            </IconButton>

            <IconButton
              size="sm"
              onClick={cycleRepeat}
              disabled={controlDisabled}
              aria-label={
                repeat === "one" ? "Repeat one" : repeat === "all" ? "Repeat all" : "Repeat off"
              }
              aria-pressed={repeat !== "off"}
              className="aria-pressed:bg-accent-subtle aria-pressed:text-accent"
            >
              {repeat === "one" ? (
                <RepeatOnce size={16} weight="bold" aria-hidden />
              ) : (
                <Repeat size={16} weight={repeat === "all" ? "bold" : "regular"} aria-hidden />
              )}
            </IconButton>
          </div>
        </div>
      )}
    </div>
  );
}
