import { Play } from "@phosphor-icons/react";
import { usePlayerSession } from "../lib/player-session";
import { PlayerControls } from "./player-controls";
import { Button } from "./ui";

export function StageControls() {
  const {
    video,
    inRoom,
    canControl,
    queue,
    index,
    shuffle,
    repeat,
    next,
    previous,
    toggleShuffle,
    cycleRepeat,
    player,
    togglePlayback,
    seek,
    changeRate,
    resumeBlocked,
  } = usePlayerSession();

  if (!video) return null;

  const queueControls =
    !inRoom && queue
      ? {
          shuffle,
          repeat,
          hasPrevious: !(index === 0 && repeat !== "all"),
          hasNext: !(index >= queue.items.length - 1 && repeat !== "all"),
        }
      : undefined;

  return (
    <div className="flex flex-col gap-2 rounded-b-xl border-x border-b border-subtle bg-surface px-3 py-2.5 sm:px-4">
      {player.autoplayBlocked && !player.playing && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-subtle bg-canvas px-3 py-2 text-[13px]"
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

      {player.error && (
        <p role="alert" className="text-[13px] text-danger">
          {player.error}
        </p>
      )}

      <PlayerControls
        layout="stage"
        fullscreen={false}
        ready={player.ready}
        error={player.error}
        canControl={canControl}
        playing={player.playing}
        buffering={player.buffering}
        time={player.time}
        duration={player.duration}
        rate={player.rate}
        volume={player.volume}
        muted={player.muted}
        queue={queueControls}
        onTogglePlay={togglePlayback}
        onSeek={seek}
        onRateChange={changeRate}
        onToggleMute={player.toggleMute}
        onVolumeChange={player.changeVolume}
        onToggleFullscreen={player.toggleFullscreen}
        onToggleShuffle={queueControls ? toggleShuffle : undefined}
        onCycleRepeat={queueControls ? cycleRepeat : undefined}
        onPrevious={queueControls ? previous : undefined}
        onNext={queueControls ? next : undefined}
      />
    </div>
  );
}
