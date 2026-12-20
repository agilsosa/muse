import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { usePlayer } from "../lib/player";
import type { RoomConnectionStatus } from "../lib/room-connection";
import { useRoomSession } from "../lib/room-session";

const secondaryButton =
  "flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

function statusLabel(status: RoomConnectionStatus) {
  if (status === "connecting") return "Connecting to shared playback…";
  if (status === "reconnecting") return "Reconnecting to shared playback…";
  return "";
}

function RoomPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const { close } = usePlayer();
  const closeRef = useRef(close);
  closeRef.current = close;

  const {
    activeRoomId,
    status: sessionStatus,
    room: sessionRoom,
    error: sessionError,
    retry,
    enterRoom,
    leaveRoom,
  } = useRoomSession();

  const isActive = activeRoomId === id;
  const room = isActive ? sessionRoom : null;
  const status = isActive ? sessionStatus : "connecting";
  const error = isActive ? sessionError : null;

  useEffect(() => {
    enterRoom(id);
    closeRef.current();
  }, [id, enterRoom]);

  if (room) return null;

  const failed = status === "ended" || status === "error";

  function goHome() {
    leaveRoom();
    navigate({ to: "/" });
  }

  return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="max-w-sm text-center">
        {failed ? (
          <>
            <h1 className="font-serif text-3xl italic leading-tight">
              {status === "ended" ? "Room ended" : "Could not join room"}
            </h1>
            <p role="alert" className="mt-2 text-sm leading-6 text-ink-soft">
              {error ?? "Could not join this room. It may have ended, or it may be full."}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {status === "error" && (
                <button type="button" onClick={retry} className={secondaryButton}>
                  Try again
                </button>
              )}
              <button type="button" onClick={goHome} className={secondaryButton}>
                Go home
              </button>
            </div>
          </>
        ) : (
          <>
            <h1 className="font-serif text-3xl italic leading-tight">Joining room</h1>
            <p role="status" className="mt-2 text-sm leading-6 text-ink-soft">
              {statusLabel(status) || "Connecting to shared playback…"}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export const Route = createFileRoute("/rooms/$id")({
  component: RoomPage,
});
