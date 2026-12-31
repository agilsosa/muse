import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Check, CopySimple, CornersOut, DoorOpen } from "@phosphor-icons/react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { InviteFriendPopover } from "../components/rooms/invite-friend-popover";
import { LikeButton } from "../components/video/like-button";
import { PlayerSlot } from "../components/player/player-slot";
import { RoomPanel } from "../components/rooms/room-panel";
import { RoomTelestratorBar, RoomTelestratorTrigger } from "../components/rooms/room-telestrator";
import { SaveToPlaylist } from "../components/playlists/save-to-playlist";
import { StageControls } from "../components/player/stage-controls";
import { Badge, Button } from "../components/ui";
import { usePlayerSession } from "../lib/player/player-session";
import type { RoomConnectionStatus } from "../lib/rooms/room-connection";
import { useRoomSession } from "../lib/rooms/room-session";
import { endRoom } from "../lib/rooms/rooms";

function statusLabel(status: RoomConnectionStatus) {
  if (status === "connecting") return "Connecting to shared playback…";
  if (status === "reconnecting") return "Reconnecting to shared playback…";
  return "";
}

function RoomPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const { close } = usePlayerSession();
  const {
    activeRoomId,
    status: sessionStatus,
    room: sessionRoom,
    error: sessionError,
    notice,
    retry,
    enterRoom,
    leaveRoom,
  } = useRoomSession();

  const [copied, setCopied] = useState<"idle" | "copied" | "error">("idle");
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);

  useEffect(() => {
    enterRoom(id);
  }, [id, enterRoom]);

  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  const isActive = activeRoomId === id;
  const room = isActive ? sessionRoom : null;
  const status = isActive ? sessionStatus : "connecting";
  const error = isActive ? sessionError : null;

  function goHome() {
    leaveRoom();
    close();
    navigate({ to: "/" });
  }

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

  async function handleEndRoom() {
    if (!room) return;
    setEnding(true);
    setEndError(null);
    try {
      await endRoom(room.id);
      leaveRoom();
      close();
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
              <h1 className="text-2xl font-semibold tracking-tight">
                {status === "ended" ? "Room ended" : "Could not join room"}
              </h1>
              <p role="alert" className="mt-2 text-sm leading-6 text-secondary">
                {error ?? "Could not join this room. It may have ended, or it may be full."}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {status === "error" && (
                  <Button variant="primary" onClick={retry}>
                    Try again
                  </Button>
                )}
                <Button variant="secondary" onClick={goHome}>
                  Go home
                </Button>
              </div>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-semibold tracking-tight">Joining room</h1>
              <p role="status" className="mt-2 text-sm leading-6 text-secondary">
                {statusLabel(status) || "Connecting to shared playback…"}
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  const video = room.playback.video;
  const statusBanner =
    status === "connected" || status === "idle"
      ? ""
      : status === "error"
        ? error ?? "Connection lost."
        : status === "reconnecting"
          ? "Reconnecting to the room…"
          : status === "connecting"
            ? "Connecting to the room…"
            : error ?? "Room ended.";

  return (
    <div className="flex min-h-full flex-col wide:h-full wide:overflow-hidden">
      {/* Room Header */}
      <header className="relative z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-subtle bg-canvas px-4 py-2.5 wide:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <Badge variant={status === "connected" ? "online" : "danger"}>
            <span
              aria-hidden
              className={`size-1.5 rounded-full ${
                status === "connected" ? "bg-online" : "bg-danger"
              }`}
            />
            {room.hostName || "Host"}&apos;s room
          </Badge>
          <span className="text-[12px] text-secondary">
            {room.participants.length} watching · {room.queue.length} queued
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <InviteFriendPopover roomId={room.id} />

          <Button size="sm" variant="secondary" onClick={copyInvite}>
            {copied === "copied" ? (
              <Check size={14} aria-hidden />
            ) : (
              <CopySimple size={14} aria-hidden />
            )}
            {copied === "copied"
              ? "Link copied"
              : copied === "error"
                ? "Copy failed"
                : "Copy invite"}
          </Button>

          <Button size="sm" variant="secondary" onClick={goHome}>
            <DoorOpen size={14} aria-hidden />
            Leave
          </Button>

          {room.you.isHost && (
            <AlertDialog.Root
              open={confirmEnd}
              onOpenChange={(next) => {
                if (ending) return;
                setConfirmEnd(next);
                if (!next) setEndError(null);
              }}
            >
              <AlertDialog.Trigger
                disabled={ending}
                render={
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger hover:bg-danger/10 hover:text-danger"
                  >
                    End room
                  </Button>
                }
              />
              <AlertDialog.Portal>
                <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/45 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
                <AlertDialog.Popup className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-card)] border border-subtle bg-elevated p-6 shadow-[var(--shadow-float)] transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0">
                  <AlertDialog.Title className="text-lg font-semibold text-primary">
                    End this room for everyone?
                  </AlertDialog.Title>
                  <AlertDialog.Description className="mt-2 text-sm text-secondary">
                    Everyone in the room will be disconnected and the shared queue will close.
                  </AlertDialog.Description>
                  {endError && (
                    <p role="alert" className="mt-3 text-[13px] text-danger">
                      {endError}
                    </p>
                  )}
                  <div className="mt-6 flex justify-end gap-2">
                    <AlertDialog.Close
                      render={
                        <Button variant="secondary" disabled={ending}>
                          Cancel
                        </Button>
                      }
                    />
                    <Button variant="danger" onClick={handleEndRoom} disabled={ending}>
                      {ending ? "Ending…" : "End for everyone"}
                    </Button>
                  </div>
                </AlertDialog.Popup>
              </AlertDialog.Portal>
            </AlertDialog.Root>
          )}
        </div>
      </header>

      {(statusBanner || notice) && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-subtle bg-surface px-4 py-2 text-[12px] wide:px-6">
          <span role="status" className="text-secondary">
            {notice || statusBanner}
          </span>
          {status === "error" && (
            <Button size="sm" variant="secondary" onClick={retry}>
              Reconnect
            </Button>
          )}
        </div>
      )}

      {/* Stage + Room Panel */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 wide:grid wide:grid-cols-[minmax(0,1fr)_360px] wide:gap-5 wide:overflow-hidden wide:p-5">
        <div className="flex min-w-0 flex-col wide:min-h-0 wide:overflow-hidden">
          {/* Sticky video stage on mobile; exact 16:9 fit flush-aligned with metadata on desktop */}
          <div className="sticky top-0 z-10 shrink-0 bg-canvas wide:static wide:flex wide:min-h-0 wide:flex-1 wide:shrink wide:items-start wide:justify-start wide:[container-type:size]">
            <PlayerSlot
              kind="stage"
              className="aspect-video w-full wide:w-[min(100cqw,calc(100cqh*16/9))] wide:rounded-[var(--radius-card)]"
              emptyLabel={
                room.you.canControl
                  ? "No video playing. Add a video from the Queue tab to start watching together."
                  : "No video playing. The host will choose a video soon."
              }
            />
          </div>

          <div className="shrink-0">
            <div className="px-4 pt-2 empty:hidden wide:px-0">
              <RoomTelestratorBar toolbarOnly />
            </div>
            <StageControls />
          </div>

          {video && (
            <div className="mt-3 flex shrink-0 flex-col gap-2.5 px-4 wide:px-0">
              <div>
                <h1 className="text-lg font-semibold leading-snug tracking-[-0.015em] text-primary sm:text-xl">
                  {video.title}
                </h1>
                {video.channel && (
                  <p className="mt-1 text-[13px] text-secondary">
                    {video.channelId ? (
                      <Link
                        to="/channel/$id"
                        params={{ id: video.channelId }}
                        className="font-semibold text-primary hover:underline"
                      >
                        {video.channel}
                      </Link>
                    ) : (
                      video.channel
                    )}
                    {video.duration ? ` · ${video.duration}` : ""}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <LikeButton video={video} />
                <SaveToPlaylist video={video} />
                <RoomTelestratorTrigger />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => window.dispatchEvent(new CustomEvent("muse:toggle-stage-fullscreen"))}
                  title="Fullscreen stage (supports Pause-to-Draw)"
                >
                  <CornersOut size={14} aria-hidden />
                  Fullscreen
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="flex min-h-0 flex-col px-4 pb-6 wide:px-0 wide:pb-0">
          <RoomPanel room={room} />
        </div>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/rooms/$id")({
  component: RoomPage,
});
