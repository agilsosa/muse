import { Menu } from "@base-ui/react/menu";
import {
  ArrowSquareOut,
  BookmarkSimple,
  Check,
  DotsThreeVertical,
  LinkSimple,
  Plus,
  ShareNetwork,
  UserCircle,
  UsersThree,
} from "@phosphor-icons/react";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { usePlayerSession } from "../../lib/player/player-session";
import { useRoomSession } from "../../lib/rooms/room-session";
import { createRoom } from "../../lib/rooms/rooms";
import type { Video } from "../../lib/search/search";
import { useSession } from "../../lib/auth/session";
import { SaveToPlaylistDialog } from "../playlists/save-to-playlist";

const itemClass =
  "flex w-full cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-left text-[13px] font-semibold text-primary outline-none transition-colors duration-100 data-highlighted:bg-hover data-disabled:pointer-events-none data-disabled:opacity-50";

export function VideoActionMenu({
  video,
  hideChannelLink = false,
  className = "",
}: {
  video: Video;
  hideChannelLink?: boolean;
  className?: string;
}) {
  const { data: session } = useSession();
  const { inRoom } = usePlayerSession();
  const { room, status, sendQueueAdd, enterRoom } = useRoomSession();
  const navigate = useNavigate();

  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [startingRoom, setStartingRoom] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(feedbackTimerRef.current), []);

  const canQueueToRoom = Boolean(inRoom && room && !room.you.guest && status === "connected");
  const canStartRoom = Boolean(session && !inRoom);
  const canShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";
  const showChannel = Boolean(video.channelId && !hideChannelLink);

  function showFeedback(text: string) {
    setFeedback(text);
    clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => setFeedback(null), 1800);
  }

  function watchUrl() {
    return `${window.location.origin}/watch?v=${encodeURIComponent(video.id)}`;
  }

  function handleQueueAdd() {
    if (sendQueueAdd(video)) {
      showFeedback("Queued");
    }
  }

  async function handleStartRoom() {
    if (startingRoom) return;
    setStartingRoom(true);
    try {
      const { roomId } = await createRoom({
        video,
        positionSeconds: 0,
        playing: true,
        rate: 1,
      });
      enterRoom(roomId);
      void navigate({ to: "/rooms/$id", params: { id: roomId } });
    } catch {
      showFeedback("Could not start room");
    } finally {
      setStartingRoom(false);
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(watchUrl());
      showFeedback("Copied");
    } catch {
      showFeedback("Copy failed");
    }
  }

  async function handleShare() {
    if (!canShare) return;
    try {
      await navigator.share({ title: video.title, url: watchUrl() });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      void handleCopyLink();
    }
  }

  function handleGoToChannel() {
    if (!video.channelId) return;
    void navigate({ to: "/channel/$id", params: { id: video.channelId } });
  }

  function handleOpenYouTube() {
    window.open(
      `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  return (
    <>
      <div
        className={`relative flex shrink-0 items-center ${className}`.trim()}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {feedback && (
          <span
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute right-full top-1/2 z-10 mr-1 inline-flex -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-[var(--radius-control)] border border-subtle bg-elevated px-2 py-0.5 text-[11px] font-semibold text-primary shadow-sm"
          >
            {(feedback === "Copied" || feedback === "Queued") && (
              <Check size={11} weight="bold" className="text-accent" aria-hidden />
            )}
            {feedback}
          </span>
        )}

        <Menu.Root>
          <Menu.Trigger
            aria-label={`More actions for ${video.title}`}
            onClick={(event) => event.stopPropagation()}
            className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-secondary transition-colors duration-150 hover:bg-hover hover:text-primary focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent data-popup-open:bg-hover data-popup-open:text-primary data-popup-open:opacity-100"
          >
            <DotsThreeVertical size={18} weight="bold" aria-hidden />
          </Menu.Trigger>

          <Menu.Portal>
            <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
              <Menu.Popup
                onClick={(event) => event.stopPropagation()}
                className="min-w-52 rounded-[var(--radius-card)] border border-subtle bg-elevated p-1.5 text-primary shadow-[var(--shadow-float)] outline-none transition-[opacity,transform] duration-150 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none"
              >
                {session && (
                  <Menu.Item onClick={() => setPlaylistOpen(true)} className={itemClass}>
                    <BookmarkSimple size={16} className="shrink-0 text-secondary" aria-hidden />
                    Save to playlist
                  </Menu.Item>
                )}

                {canQueueToRoom && (
                  <Menu.Item onClick={handleQueueAdd} className={itemClass}>
                    <Plus size={16} className="shrink-0 text-secondary" aria-hidden />
                    Add to room queue
                  </Menu.Item>
                )}

                {canStartRoom && (
                  <Menu.Item
                    disabled={startingRoom}
                    onClick={() => void handleStartRoom()}
                    className={itemClass}
                  >
                    <UsersThree size={16} className="shrink-0 text-secondary" aria-hidden />
                    {startingRoom ? "Starting room…" : "Watch with friends"}
                  </Menu.Item>
                )}

                {(session || canQueueToRoom) && (
                  <div role="separator" className="my-1 h-px bg-subtle" />
                )}

                <Menu.Item onClick={() => void handleCopyLink()} className={itemClass}>
                  <LinkSimple size={16} className="shrink-0 text-secondary" aria-hidden />
                  Copy link
                </Menu.Item>

                {canShare && (
                  <Menu.Item onClick={() => void handleShare()} className={itemClass}>
                    <ShareNetwork size={16} className="shrink-0 text-secondary" aria-hidden />
                    Share…
                  </Menu.Item>
                )}

                <div role="separator" className="my-1 h-px bg-subtle" />

                {showChannel && (
                  <Menu.Item onClick={handleGoToChannel} className={itemClass}>
                    <UserCircle size={16} className="shrink-0 text-secondary" aria-hidden />
                    Go to channel
                  </Menu.Item>
                )}

                <Menu.Item onClick={handleOpenYouTube} className={itemClass}>
                  <ArrowSquareOut size={16} className="shrink-0 text-secondary" aria-hidden />
                  Open on YouTube
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>

      {session && (
        <SaveToPlaylistDialog
          video={video}
          open={playlistOpen}
          onOpenChange={setPlaylistOpen}
        />
      )}
    </>
  );
}
