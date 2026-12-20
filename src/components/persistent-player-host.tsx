import {
  ArrowsOutSimple,
  CaretUp,
  CornersOut,
  DoorOpen,
  Pause,
  Play,
  SpeakerHigh,
  SpeakerSlash,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useState, type CSSProperties } from "react";
import { usePlayerSession } from "../lib/player-session";
import { usePreferences } from "../lib/preferences";
import { useRoomSession } from "../lib/room-session";
import { createRoom } from "../lib/rooms";
import { useSession } from "../lib/session";
import { PlayerControls } from "./player-controls";
import { IconButton } from "./ui";

type Rect = {
  left: number;
  top: number;
  width: number;
  height: number;
  clipTop: number;
  clipBottom: number;
};

const cornerPositionClass = {
  "bottom-right": "bottom-4 right-4",
  "bottom-left": "bottom-4 left-4",
  "top-right": "top-16 right-4",
} as const;

export function PersistentPlayerHost() {
  const { data: authSession } = useSession();
  const { preferences } = usePreferences();
  const roomSession = useRoomSession();
  const navigate = useNavigate();
  const {
    video,
    inRoom,
    canControl,
    activeSlot,
    queue,
    index,
    shuffle,
    repeat,
    next,
    previous,
    toggleShuffle,
    cycleRepeat,
    close,
    player,
    togglePlayback,
    seek,
    changeRate,
  } = usePlayerSession();

  const [slotRect, setSlotRect] = useState<Rect | null>(null);
  const [startingRoom, setStartingRoom] = useState(false);

  const slotElement = activeSlot?.element ?? null;
  const slotKind = activeSlot?.kind ?? null;

  useLayoutEffect(() => {
    if (!slotElement || player.fullscreen) {
      setSlotRect(null);
      return;
    }

    let raf = 0;
    const measure = () => {
      const rect = slotElement.getBoundingClientRect();
      const scrollParent = slotElement.closest("main");
      let clipTop = 0;
      let clipBottom = 0;
      if (scrollParent) {
        const bounds = scrollParent.getBoundingClientRect();
        clipTop = Math.max(0, bounds.top - rect.top);
        clipBottom = Math.max(0, rect.bottom - bounds.bottom);
      }

      setSlotRect((prev) => {
        if (
          prev &&
          Math.abs(prev.left - rect.left) < 0.5 &&
          Math.abs(prev.top - rect.top) < 0.5 &&
          Math.abs(prev.width - rect.width) < 0.5 &&
          Math.abs(prev.height - rect.height) < 0.5 &&
          Math.abs(prev.clipTop - clipTop) < 0.5 &&
          Math.abs(prev.clipBottom - clipBottom) < 0.5
        ) {
          return prev;
        }
        return {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          clipTop,
          clipBottom,
        };
      });
    };

    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        measure();
      });
    };

    measure();

    const ro = new ResizeObserver(measure);
    ro.observe(slotElement);
    if (slotElement.parentElement) ro.observe(slotElement.parentElement);
    ro.observe(document.documentElement);

    const mo = new MutationObserver(schedule);
    const observeRoot = slotElement.closest("main") ?? document.body;
    mo.observe(observeRoot, { childList: true, subtree: true, attributes: true });

    window.addEventListener("resize", schedule, { passive: true });
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("transitionend", schedule, { capture: true, passive: true });

    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("transitionend", schedule, true);
    };
  }, [slotElement, player.fullscreen]);

  // Reset starting state when entering a room
  useEffect(() => {
    if (inRoom) setStartingRoom(false);
  }, [inRoom]);

  if (!video) return null;

  const isFullscreen = player.fullscreen;
  const isDockedToSlot =
    !isFullscreen && Boolean(slotElement && slotRect && slotRect.width > 0 && slotRect.height > 0);
  const isDesktopMini = !isFullscreen && !isDockedToSlot;

  const queueControls =
    !inRoom && queue
      ? {
          shuffle,
          repeat,
          hasPrevious: !(index === 0 && repeat !== "all"),
          hasNext: !(index >= queue.items.length - 1 && repeat !== "all"),
        }
      : undefined;

  async function handleStartRoom() {
    if (!video || startingRoom) return;
    if (!authSession) {
      navigate({ to: "/sign-in" });
      return;
    }
    setStartingRoom(true);
    try {
      const { roomId } = await createRoom({
        video,
        positionSeconds: player.getCurrentTime(),
        playing: player.playing,
        rate: player.rate,
      });
      // Enter room without closing solo player so the iframe stays alive seamlessly
      roomSession.enterRoom(roomId);
      navigate({ to: "/rooms/$id", params: { id: roomId } });
    } catch {
      setStartingRoom(false);
    }
  }

  function handleDismiss() {
    if (inRoom) {
      roomSession.leaveRoom();
    }
    close();
  }

  function handleExpand() {
    if (inRoom && roomSession.room) {
      navigate({ to: "/rooms/$id", params: { id: roomSession.room.id } });
    } else if (video) {
      navigate({ to: "/watch", search: { v: video.id } });
    }
  }

  const rootStyle: CSSProperties | undefined =
    isDockedToSlot && slotRect
      ? {
          transform: `translate3d(${slotRect.left}px, ${slotRect.top}px, 0)`,
          width: `${slotRect.width}px`,
          height: `${slotRect.height}px`,
          clipPath:
            slotRect.clipTop > 0 || slotRect.clipBottom > 0
              ? `inset(${slotRect.clipTop}px 0px ${slotRect.clipBottom}px 0px)`
              : undefined,
        }
      : undefined;

  const rootClass = isFullscreen
    ? "fixed inset-0 z-50 flex h-dvh flex-col overflow-hidden bg-player"
    : isDockedToSlot
      ? `fixed left-0 top-0 z-20 overflow-hidden bg-player ${
          slotKind === "stage" ? "wide:rounded-t-xl" : ""
        }`
      : `fixed ${cornerPositionClass[preferences.miniPlayerCorner]} z-40 flex w-[340px] flex-col overflow-hidden rounded-xl border border-subtle bg-elevated shadow-[var(--shadow-float)]`;

  const seekMax = player.duration > 24 * 60 * 60 ? 0 : Math.max(0, Math.floor(player.duration));
  const seekValue = Math.min(Math.max(0, Math.floor(player.time)), seekMax);
  const seekFill = seekMax > 0 ? `${(seekValue / seekMax) * 100}%` : "0%";

  return (
    <aside
      ref={player.panelRef}
      aria-label={inRoom ? "Room player" : "Video player"}
      className={rootClass}
      style={rootStyle}
    >
      {isDesktopMini && (
        <div
          key="mini-header"
          className="flex items-center gap-2 border-b border-subtle px-2.5 py-2"
        >
          <span
            aria-hidden
            className={`size-2 shrink-0 rounded-full ${
              inRoom
                ? roomSession.status === "connected"
                  ? "bg-online"
                  : "bg-danger"
                : "bg-accent"
            }`}
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-semibold text-primary">
              {inRoom && roomSession.room
                ? `${roomSession.room.hostName || "Host"}'s room`
                : video.title}
            </p>
            <p className="truncate text-[11px] text-secondary">
              {inRoom && roomSession.room
                ? `${roomSession.room.participants.length} watching · ${video.title}`
                : video.channel}
            </p>
          </div>

          <IconButton
            size="sm"
            onClick={handleExpand}
            aria-label={inRoom ? "Open room" : "Open watch view"}
            title={inRoom ? "Open room" : "Open watch view"}
          >
            <ArrowsOutSimple size={14} aria-hidden />
          </IconButton>

          {!inRoom && (
            <IconButton
              size="sm"
              onClick={handleStartRoom}
              disabled={startingRoom}
              aria-label="Start a room"
              title="Start a room"
            >
              <UsersThree size={14} aria-hidden />
            </IconButton>
          )}

          <IconButton
            size="sm"
            onClick={handleDismiss}
            aria-label={inRoom ? "Leave room" : "Close player"}
            title={inRoom ? "Leave room" : "Close player"}
          >
            {inRoom ? <DoorOpen size={14} aria-hidden /> : <X size={14} aria-hidden />}
          </IconButton>
        </div>
      )}

      <div
        key="video-stage"
        className={`relative w-full overflow-hidden bg-player ${
          isFullscreen || isDockedToSlot ? "min-h-0 flex-1 size-full" : "aspect-video"
        }`}
      >
        <div className="absolute inset-0 [&>div]:size-full [&_iframe]:size-full [&_iframe]:border-0">
          <div ref={player.hostRef} className="size-full" />
        </div>
      </div>

      {isFullscreen && (
        <div key="fullscreen-controls" className="shrink-0 bg-player">
          {player.error && (
            <p role="alert" className="px-3 py-1 text-[12px] text-danger">
              {player.error}
            </p>
          )}

          {player.controlsHidden ? (
            <button
              type="button"
              onClick={() => player.setControlsHidden(false)}
              aria-label="Show controls"
              aria-expanded={false}
              className="flex h-3 w-full items-center justify-center bg-player text-player-fg/40 transition-[height,background-color,color] duration-150 hover:h-6 hover:bg-white/10 hover:text-player-fg focus-visible:h-6 focus-visible:bg-white/10 focus-visible:text-player-fg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white motion-reduce:transition-none"
            >
              <CaretUp size={12} aria-hidden />
            </button>
          ) : (
            <div className="border-t border-white/10 px-3 py-1.5 text-player-fg/80">
              <PlayerControls
                layout="stage"
                fullscreen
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
                portalContainer={player.panelRef.current}
                queue={queueControls}
                onTogglePlay={togglePlayback}
                onSeek={seek}
                onRateChange={changeRate}
                onToggleMute={player.toggleMute}
                onVolumeChange={player.changeVolume}
                onToggleFullscreen={player.toggleFullscreen}
                onHideControls={() => player.setControlsHidden(true)}
                onToggleShuffle={queueControls ? toggleShuffle : undefined}
                onCycleRepeat={queueControls ? cycleRepeat : undefined}
                onPrevious={queueControls ? previous : undefined}
                onNext={queueControls ? next : undefined}
              />
            </div>
          )}
        </div>
      )}

      {isDesktopMini && (
        <div
          key="mini-controls"
          className="flex items-center gap-2 border-t border-subtle px-2.5 py-2"
        >
          <IconButton
            variant="accent"
            size="sm"
            onClick={togglePlayback}
            disabled={!player.ready || !canControl}
            aria-label={player.playing ? "Pause" : "Play"}
          >
            {player.playing ? (
              <Pause size={14} weight="fill" aria-hidden />
            ) : (
              <Play size={14} weight="fill" aria-hidden />
            )}
          </IconButton>

          <input
            type="range"
            min={0}
            max={seekMax}
            step={1}
            value={seekValue}
            disabled={!player.ready || !canControl || seekMax === 0}
            aria-label="Seek"
            style={{ "--range-fill": seekFill } as CSSProperties}
            onChange={(event) => seek(Number(event.target.value))}
            className="player-range min-w-0 flex-1"
          />

          <IconButton
            size="sm"
            onClick={player.toggleMute}
            disabled={!player.ready}
            aria-label={player.muted || player.volume === 0 ? "Unmute" : "Mute"}
          >
            {player.muted || player.volume === 0 ? (
              <SpeakerSlash size={14} aria-hidden />
            ) : (
              <SpeakerHigh size={14} aria-hidden />
            )}
          </IconButton>

          <IconButton
            size="sm"
            onClick={player.toggleFullscreen}
            disabled={!player.ready}
            aria-label="Fullscreen"
          >
            <CornersOut size={14} aria-hidden />
          </IconButton>
        </div>
      )}
    </aside>
  );
}
