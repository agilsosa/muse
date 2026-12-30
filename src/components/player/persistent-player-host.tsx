import {
  ArrowsOutSimple,
  DoorOpen,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { usePlayerSession } from "../../lib/player/player-session";
import { toVideo } from "../../lib/library/playlists";
import { usePreferences } from "../../lib/preferences";
import { useRoomSession } from "../../lib/rooms/room-session";
import { createRoom } from "../../lib/rooms/rooms";
import { useSession } from "../../lib/auth/session";
import { RoomTelestratorBar, RoomTelestratorOverlay } from "../rooms/room-telestrator";
import { IconButton } from "../ui";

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
    queue,
    index,
    inRoom,
    activeSlot,
    close,
    player,
  } = usePlayerSession();

  const [slotRect, setSlotRect] = useState<Rect | null>(null);
  const [startingRoom, setStartingRoom] = useState(false);
  const [isStageFullscreen, setIsStageFullscreen] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsStageFullscreen(Boolean(stageRef.current && document.fullscreenElement === stageRef.current));
    };
    const onToggleStageFullscreen = () => {
      const el = stageRef.current;
      if (!el) return;
      if (document.fullscreenElement === el) {
        void document.exitFullscreen?.();
      } else {
        void el.requestFullscreen?.();
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("muse:toggle-stage-fullscreen", onToggleStageFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("muse:toggle-stage-fullscreen", onToggleStageFullscreen);
    };
  }, []);

  const slotElement = activeSlot?.element ?? null;
  const slotKind = activeSlot?.kind ?? null;

  useLayoutEffect(() => {
    if (!slotElement) {
      setSlotRect(null);
      return;
    }

    let raf = 0;
    const measure = () => {
      const rect = slotElement.getBoundingClientRect();
      let clipTop = 0;
      let clipBottom = 0;

      // Clip against every scrolling/clipping ancestor up to <main> so the fixed
      // player never bleeds over sticky headers (like the Room controls bar).
      let ancestor = slotElement.parentElement;
      while (ancestor && ancestor !== document.body) {
        const style = window.getComputedStyle(ancestor);
        const overflowY = style.overflowY;
        if (
          ancestor.tagName === "MAIN" ||
          overflowY === "auto" ||
          overflowY === "scroll" ||
          overflowY === "hidden" ||
          overflowY === "clip"
        ) {
          const bounds = ancestor.getBoundingClientRect();
          clipTop = Math.max(clipTop, bounds.top - rect.top);
          clipBottom = Math.max(clipBottom, rect.bottom - bounds.bottom);
        }
        if (ancestor.tagName === "MAIN") break;
        ancestor = ancestor.parentElement;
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
  }, [slotElement]);

  // Reset starting state when entering a room
  useEffect(() => {
    if (inRoom) setStartingRoom(false);
  }, [inRoom]);

  if (!video) return null;

  const isDockedToSlot = Boolean(slotElement && slotRect && slotRect.width > 0 && slotRect.height > 0);
  const isDesktopMini = !isDockedToSlot;

  async function handleStartRoom() {
    if (!video || startingRoom) return;
    if (!authSession) {
      navigate({ to: "/sign-in" });
      return;
    }
    setStartingRoom(true);
    try {
      const initialQueue = queue
        ? queue.items.slice(index + 1, index + 51).map(toVideo)
        : undefined;
      const { roomId } = await createRoom({
        video,
        positionSeconds: player.getCurrentTime(),
        playing: player.playing,
        rate: player.rate,
        queue: initialQueue && initialQueue.length > 0 ? initialQueue : undefined,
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
      navigate({
        to: "/watch",
        search: queue ? { v: video.id, list: queue.playlistId } : { v: video.id },
      });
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

  const rootClass = isDockedToSlot
    ? `fixed left-0 top-0 z-20 overflow-hidden bg-player ${
        slotKind === "stage" ? "wide:rounded-[var(--radius-card)]" : ""
      }`
    : `fixed ${cornerPositionClass[preferences.miniPlayerCorner]} z-40 flex w-[340px] flex-col overflow-hidden rounded-[var(--radius-card)] border border-subtle bg-elevated shadow-[var(--shadow-float)]`;

  return (
    <aside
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
        ref={stageRef}
        className={`relative w-full overflow-hidden bg-player ${
          isDockedToSlot ? "min-h-0 flex-1 size-full" : "aspect-video"
        }`}
      >
        <div className="absolute inset-0 [&>div]:size-full [&_iframe]:size-full [&_iframe]:border-0">
          <div ref={player.hostRef} className="size-full" />
        </div>
        {inRoom && slotKind === "stage" && isDockedToSlot && (
          <>
            <RoomTelestratorOverlay />
            <div
              className={`pointer-events-none absolute inset-x-0 top-3 z-20 justify-center px-3 ${
                isStageFullscreen ? "flex" : "hidden wide:flex"
              }`}
            >
              <div className="pointer-events-auto max-w-full">
                <RoomTelestratorBar
                  floating
                  onExitFullscreen={
                    isStageFullscreen ? () => void document.exitFullscreen?.() : undefined
                  }
                />
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
