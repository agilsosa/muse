import { Select } from "@base-ui/react/select";
import {
  CaretDown,
  Check,
  CircleNotch,
  CornersIn,
  CornersOut,
  Pause,
  Play,
  Repeat,
  RepeatOnce,
  Shuffle,
  SkipBack,
  SkipForward,
  SpeakerHigh,
  SpeakerSlash,
} from "@phosphor-icons/react";
import { useRef, useState, type CSSProperties } from "react";
import type { RepeatMode } from "../lib/player";

const rateOptions = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((value) => ({
  value,
  label: `${value}×`,
}));

export function formatTime(seconds: number) {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
    : `${minutes}:${String(rest).padStart(2, "0")}`;
}

export type PlayerQueueControls = {
  shuffle: boolean;
  repeat: RepeatMode;
  hasPrevious: boolean;
  hasNext: boolean;
};

type PlayerControlsProps = {
  layout: "dock" | "stage";
  fullscreen: boolean;
  ready: boolean;
  error?: string | null;
  canControl?: boolean;
  playing: boolean;
  buffering: boolean;
  time: number;
  duration: number;
  rate: number;
  volume: number;
  muted: boolean;
  portalContainer?: HTMLElement | null;
  queue?: PlayerQueueControls;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onRateChange: (rate: number) => void;
  onToggleMute: () => void;
  onVolumeChange: (value: number) => void;
  onToggleFullscreen: () => void;
  onHideControls?: () => void;
  onToggleShuffle?: () => void;
  onCycleRepeat?: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
};

export function PlayerControls({
  layout,
  fullscreen,
  ready,
  error,
  canControl = true,
  playing,
  buffering,
  time,
  duration,
  rate,
  volume,
  muted,
  portalContainer,
  queue,
  onTogglePlay,
  onSeek,
  onRateChange,
  onToggleMute,
  onVolumeChange,
  onToggleFullscreen,
  onHideControls,
  onToggleShuffle,
  onCycleRepeat,
  onPrevious,
  onNext,
}: PlayerControlsProps) {
  const [drag, setDrag] = useState<number | null>(null);
  const dragRef = useRef<number | null>(null);

  const controlDisabled = !ready || Boolean(error) || !canControl;
  const iconSize = fullscreen ? 16 : 18;
  const queueIconSize = fullscreen ? 14 : 16;
  const playIconSize = fullscreen ? 16 : 18;
  const controlSize = fullscreen ? "size-7" : layout === "stage" ? "size-8" : "size-9";

  // shortcut: live streams report elapsed stream time as duration, so treat anything over 24h as live
  const live = duration > 24 * 60 * 60;
  const seekMax = live ? 0 : Math.max(0, Math.floor(duration));
  const shownTime = drag ?? time;
  const seekValue = live ? 0 : Math.min(Math.max(0, Math.floor(shownTime)), seekMax);
  const seekFill = seekMax > 0 ? `${(seekValue / seekMax) * 100}%` : "0%";
  const volumeValue = muted ? 0 : Math.round(volume);
  const rangeClass = fullscreen ? "player-range player-range-dark" : "player-range";

  const iconButton = `grid ${controlSize} shrink-0 place-items-center rounded-lg transition-colors duration-150 disabled:pointer-events-none disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-2 ${
    fullscreen
      ? "text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline-white"
      : "text-ink-soft hover:bg-ink/5 hover:text-ink focus-visible:outline-ink"
  }`;

  const pressedButton = fullscreen
    ? "aria-pressed:bg-white/10 aria-pressed:text-white"
    : "aria-pressed:bg-ink/5 aria-pressed:text-ink";

  function setDragValue(value: number) {
    dragRef.current = value;
    setDrag(value);
  }

  function commitDrag() {
    const value = dragRef.current;
    if (value === null) return;
    dragRef.current = null;
    setDrag(null);
    onSeek(value);
  }

  const unavailableTitle = !canControl ? "You do not have playback control in this room." : undefined;

  const transport = (
    <>
      {queue && onToggleShuffle && (
        <button
          type="button"
          onClick={onToggleShuffle}
          disabled={controlDisabled}
          aria-label="Shuffle queue"
          aria-pressed={queue.shuffle}
          title={unavailableTitle}
          className={`${iconButton} ${pressedButton}`}
        >
          <Shuffle size={queueIconSize} weight={queue.shuffle ? "bold" : "regular"} aria-hidden />
        </button>
      )}

      {queue && onPrevious && (
        <button
          type="button"
          onClick={onPrevious}
          disabled={controlDisabled || !queue.hasPrevious}
          aria-label="Previous video"
          title={unavailableTitle}
          className={iconButton}
        >
          <SkipBack size={queueIconSize} aria-hidden />
        </button>
      )}

      <button
        type="button"
        onClick={onTogglePlay}
        disabled={controlDisabled}
        aria-label={buffering ? "Buffering" : playing ? "Pause" : "Play"}
        title={unavailableTitle ?? (playing ? "Pause (Space)" : "Play (Space)")}
        className={
          fullscreen
            ? iconButton
            : "grid size-10 shrink-0 place-items-center rounded-full bg-frame text-ink transition-[filter,background-color,color] duration-150 hover:brightness-95 disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        }
      >
        {buffering ? (
          <CircleNotch size={playIconSize} className="animate-spin" aria-hidden />
        ) : playing ? (
          <Pause size={playIconSize} weight="fill" aria-hidden />
        ) : (
          <Play size={playIconSize} weight="fill" aria-hidden />
        )}
      </button>

      {queue && onNext && (
        <button
          type="button"
          onClick={onNext}
          disabled={controlDisabled || !queue.hasNext}
          aria-label="Next video"
          title={unavailableTitle}
          className={iconButton}
        >
          <SkipForward size={queueIconSize} aria-hidden />
        </button>
      )}

      {queue && onCycleRepeat && (
        <button
          type="button"
          onClick={onCycleRepeat}
          disabled={controlDisabled}
          aria-label={
            queue.repeat === "one"
              ? "Repeat one"
              : queue.repeat === "all"
                ? "Repeat all"
                : "Repeat off"
          }
          aria-pressed={queue.repeat !== "off"}
          title={unavailableTitle}
          className={`${iconButton} ${pressedButton}`}
        >
          {queue.repeat === "one" ? (
            <RepeatOnce size={queueIconSize} weight="bold" aria-hidden />
          ) : (
            <Repeat
              size={queueIconSize}
              weight={queue.repeat === "all" ? "bold" : "regular"}
              aria-hidden
            />
          )}
        </button>
      )}
    </>
  );

  const volumeCluster = (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={onToggleMute}
        disabled={!ready}
        aria-label={muted || volume === 0 ? "Unmute" : "Mute"}
        className={iconButton}
      >
        {muted || volume === 0 ? (
          <SpeakerSlash size={iconSize} aria-hidden />
        ) : (
          <SpeakerHigh size={iconSize} aria-hidden />
        )}
      </button>

      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={volumeValue}
        disabled={!ready}
        aria-label="Volume"
        style={{ "--range-fill": `${volumeValue}%` } as CSSProperties}
        onChange={(event) => onVolumeChange(Number(event.target.value))}
        className={`${rangeClass} ${
          fullscreen ? "hidden w-16 sm:block" : layout === "stage" ? "w-20" : "w-16 sm:w-20"
        }`}
      />
    </div>
  );

  const speedSelect = (
    <Select.Root
      items={rateOptions}
      value={rate}
      disabled={controlDisabled}
      onValueChange={(next) => {
        if (next !== null && next !== rate) onRateChange(next);
      }}
    >
      <Select.Trigger
        aria-label="Playback speed"
        title={unavailableTitle}
        className={
          fullscreen
            ? "flex h-6 shrink-0 items-center gap-1 rounded-lg bg-transparent px-1.5 text-[11px] tabular-nums text-white/70 transition-colors duration-150 hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white data-popup-open:bg-white/10 data-popup-open:text-white"
            : "flex h-8 shrink-0 items-center gap-1 rounded-lg bg-transparent px-2 text-[12px] tabular-nums text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink disabled:pointer-events-none disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink data-popup-open:bg-ink/5 data-popup-open:text-ink"
        }
      >
        <Select.Value />
        <Select.Icon className="flex opacity-75">
          <CaretDown size={11} aria-hidden />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal container={fullscreen ? portalContainer ?? undefined : undefined}>
        <Select.Positioner
          side={fullscreen ? "top" : "bottom"}
          align="end"
          sideOffset={6}
          className="z-50"
        >
          <Select.Popup
            className={
              fullscreen
                ? "min-w-20 rounded-xl border border-white/15 bg-black p-1 text-white/85 transition-[opacity,transform] duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none"
                : "min-w-20 rounded-xl border border-line bg-panel p-1 text-ink transition-[opacity,transform] duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none"
            }
          >
            <Select.List>
              {rateOptions.map((option) => (
                <Select.Item
                  key={option.value}
                  value={option.value}
                  className={
                    fullscreen
                      ? "flex cursor-default items-center justify-between gap-2 rounded-lg px-2 py-1 text-[11px] tabular-nums outline-none data-highlighted:bg-white/10 data-highlighted:text-white data-selected:font-semibold data-selected:text-white"
                      : "flex cursor-default items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[12px] tabular-nums outline-none data-highlighted:bg-ink/5 data-selected:font-semibold"
                  }
                >
                  <Select.ItemText>{option.label}</Select.ItemText>
                  <Select.ItemIndicator className={fullscreen ? "flex text-white/70" : "flex text-ink-soft"}>
                    <Check size={fullscreen ? 11 : 12} aria-hidden />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );

  const fullscreenButton = (
    <button
      type="button"
      onClick={onToggleFullscreen}
      disabled={!ready}
      aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
      className={iconButton}
    >
      {fullscreen ? (
        <CornersIn size={iconSize} aria-hidden />
      ) : (
        <CornersOut size={iconSize} aria-hidden />
      )}
    </button>
  );

  const hideControlsButton =
    fullscreen && onHideControls ? (
      <button
        type="button"
        onClick={onHideControls}
        aria-label="Hide controls"
        aria-expanded={true}
        className={iconButton}
      >
        <CaretDown size={15} aria-hidden />
      </button>
    ) : null;

  if (fullscreen) {
    return (
      <div className="flex items-center gap-1.5 text-white/75">
        {transport}

        <input
          type="range"
          min={0}
          max={seekMax}
          step={1}
          value={seekValue}
          disabled={controlDisabled || live || seekMax === 0}
          aria-label="Seek"
          title={unavailableTitle}
          style={{ "--range-fill": seekFill } as CSSProperties}
          onChange={(event) => setDragValue(Number(event.target.value))}
          onPointerUp={commitDrag}
          onPointerCancel={commitDrag}
          onKeyUp={commitDrag}
          onBlur={commitDrag}
          className={`${rangeClass} min-w-0 flex-1`}
        />

        <span className="shrink-0 text-[11px] tabular-nums text-white/65">
          {formatTime(shownTime)}
          {live ? " · Live" : ` / ${formatTime(duration)}`}
        </span>

        {volumeCluster}
        {speedSelect}
        {hideControlsButton}
        {fullscreenButton}
      </div>
    );
  }

  const timeClass = "text-ink-soft";

  return (
    <div className={layout === "dock" ? "flex flex-col gap-3" : "flex flex-col gap-2.5"}>
      <div className="flex items-center gap-2.5">
        <span className={`w-10 shrink-0 text-right text-[12px] tabular-nums ${timeClass}`}>
          {formatTime(shownTime)}
        </span>

        <input
          type="range"
          min={0}
          max={seekMax}
          step={1}
          value={seekValue}
          disabled={controlDisabled || live || seekMax === 0}
          aria-label="Seek"
          title={unavailableTitle}
          style={{ "--range-fill": seekFill } as CSSProperties}
          onChange={(event) => setDragValue(Number(event.target.value))}
          onPointerUp={commitDrag}
          onPointerCancel={commitDrag}
          onKeyUp={commitDrag}
          onBlur={commitDrag}
          className={`${rangeClass} min-w-0 flex-1`}
        />

        <span className={`w-10 shrink-0 text-[12px] tabular-nums ${timeClass}`}>
          {live ? "Live" : formatTime(duration)}
        </span>
      </div>

      {layout === "dock" ? (
        <>
          <div className="flex items-center justify-center gap-1.5">{transport}</div>
          <div className="flex items-center gap-2">
            {volumeCluster}
            <div className="ml-auto flex items-center gap-1">
              {speedSelect}
              {fullscreenButton}
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-1.5">{transport}</div>
          <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-2">
            {volumeCluster}
            <div className="flex items-center gap-1">
              {speedSelect}
              {fullscreenButton}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
