import { Check, CopySimple, DoorOpen } from "@phosphor-icons/react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { RoomVideoPicker } from "../components/room-video-picker";
import { usePlayer } from "../lib/player";
import type { RoomConnectionStatus } from "../lib/room-connection";
import { useRoomSession } from "../lib/room-session";
import { endRoom } from "../lib/rooms";
import { ROOM_MAX_QUEUE } from "../../worker/room-types";

const secondaryButton =
  "flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

function statusLabel(status: RoomConnectionStatus) {
  if (status === "connecting") return "Connecting to room…";
  if (status === "reconnecting") return "Reconnecting…";
  if (status === "error") return "Connection lost.";
  if (status === "ended") return "Room ended.";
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
    sendQueueAdd,
  } = useRoomSession();

  const isActive = activeRoomId === id;
  const room = isActive ? sessionRoom : null;
  const status = isActive ? sessionStatus : "connecting";
  const error = isActive ? sessionError : null;

  const [copied, setCopied] = useState<"idle" | "copied" | "error">("idle");
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);

  useEffect(() => {
    enterRoom(id);
    closeRef.current();
  }, [id, enterRoom]);

  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied("copied");
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied("idle"), 2000);
    } catch {
      setCopied("error");
    }
  }

  function leave() {
    leaveRoom();
    navigate({ to: "/" });
  }

  async function handleEndRoom() {
    if (!room) return;
    setEnding(true);
    setEndError(null);

    try {
      await endRoom(room.id);
      leaveRoom();
      navigate({ to: "/" });
    } catch (cause) {
      setEndError(cause instanceof Error ? cause.message : "Could not end the room. Try again.");
      setEnding(false);
    }
  }

  if (!room) {
    const failed = status === "ended" || status === "error";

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
                <button type="button" onClick={leave} className={secondaryButton}>
                  Go home
                </button>
              </div>
            </>
          ) : (
            <>
              <h1 className="font-serif text-3xl italic leading-tight">Joining room</h1>
              <p role="status" className="mt-2 text-sm leading-6 text-ink-soft">
                {status === "reconnecting"
                  ? "Reconnecting to shared playback…"
                  : "Connecting to shared playback…"}
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  const statusText = statusLabel(status);
  const queueFull = room.queue.length >= ROOM_MAX_QUEUE;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 wide:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-ink-soft">
            Hosted by {room.hostName || "the host"}
          </p>
          <h1 className="font-serif text-3xl italic leading-tight wide:text-4xl">Watch room</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copyInvite}
            aria-label={
              copied === "copied"
                ? "Invite link copied"
                : copied === "error"
                  ? "Could not copy invite link"
                  : "Copy invite link"
            }
            className={secondaryButton}
          >
            {copied === "copied" ? (
              <Check size={15} aria-hidden />
            ) : (
              <CopySimple size={15} aria-hidden />
            )}
            {copied === "copied"
              ? "Link copied"
              : copied === "error"
                ? "Copy failed"
                : "Copy invite link"}
          </button>

          <button type="button" onClick={leave} className={secondaryButton}>
            <DoorOpen size={15} aria-hidden />
            Leave
          </button>

          {room.you.isHost && (
            <button
              type="button"
              onClick={() => {
                setConfirmEnd(true);
                setEndError(null);
              }}
              disabled={ending}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-danger/40 px-2.5 text-[13px] font-semibold text-danger transition-colors duration-150 hover:bg-danger/10 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
            >
              End room
            </button>
          )}
        </div>
      </header>

      {confirmEnd && room.you.isHost && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-danger/40 bg-danger/5 px-4 py-3">
          <p className="text-sm font-semibold">End this room for everyone?</p>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmEnd(false)}
              disabled={ending}
              className={secondaryButton}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleEndRoom}
              disabled={ending}
              className="h-8 rounded-lg bg-danger px-3 text-[13px] font-semibold text-panel transition-[filter] duration-150 hover:brightness-95 disabled:pointer-events-none disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
            >
              {ending ? "Ending…" : "End for everyone"}
            </button>
          </div>
          {endError && (
            <p role="alert" className="w-full text-[13px] text-danger">
              {endError}
            </p>
          )}
        </div>
      )}

      {status !== "connected" && statusText && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-frame/40 px-4 py-2.5 text-[13px]"
        >
          <span>{statusText}</span>
          {status === "error" && (
            <button type="button" onClick={retry} className={`${secondaryButton} ml-auto`}>
              Reconnect
            </button>
          )}
        </div>
      )}

      <section className="rounded-xl border border-line p-4">
        <h2 className="font-serif text-2xl italic leading-tight">Watching together</h2>
        <p className="mt-2 max-w-prose text-[13px] leading-5 text-ink-soft">
          Playback, the shared queue, chat and people stay in the room dock while you browse the rest
          of muse. The video keeps playing as you move around.
        </p>
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-line px-3 py-2">
            <dt className="text-[11px] text-ink-soft">Host</dt>
            <dd className="mt-0.5 truncate text-sm font-semibold">{room.hostName || "Host"}</dd>
          </div>
          <div className="rounded-lg border border-line px-3 py-2">
            <dt className="text-[11px] text-ink-soft">People in room</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums">
              {room.participants.length}
            </dd>
          </div>
          <div className="rounded-lg border border-line px-3 py-2">
            <dt className="text-[11px] text-ink-soft">Videos in queue</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums">{room.queue.length}</dd>
          </div>
        </dl>
      </section>

      {room.you.guest ? (
        <section className="rounded-xl border border-line p-4 text-[13px] leading-5 text-ink-soft">
          Guests can watch and listen, and change their own volume or fullscreen. Sign in to add
          videos to the queue, chat and control playback.
        </section>
      ) : queueFull ? (
        <section className="rounded-xl border border-line p-4 text-[13px] leading-5 text-ink-soft">
          The shared queue is full. Remove a video in the queue tab of the room dock to add another.
        </section>
      ) : (
        <RoomVideoPicker
          idPrefix="room-page-video"
          openLabel="Add a video to the queue"
          placeholder="Search YouTube to add to the queue"
          hint="Pick a video to add it to the shared queue."
          onPick={(video) => sendQueueAdd(video)}
        />
      )}
    </div>
  );
}

export const Route = createFileRoute("/rooms/$id")({
  component: RoomPage,
});
