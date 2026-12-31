import { Menu } from "@base-ui/react/menu";
import {
  ArrowDown,
  ArrowUp,
  CaretDown,
  Check,
  Copy,
  DotsSixVertical,
  LinkSimple,
  LockSimple,
  PencilSimple,
  Play,
  Plus,
  Trash,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ROOM_MAX_QUEUE } from "../../worker/room-types";
import { PlaylistCover } from "../components/playlists/playlist-cover";
import { Badge, Button } from "../components/ui";
import { DurationBadge } from "../components/video/duration-badge";
import {
  copyPlaylist,
  deletePlaylist,
  playlistColors,
  playlistQuery,
  playlistTone,
  removePlaylistItem,
  reorderPlaylistItems,
  toVideo,
  updatePlaylist,
  type PlaylistDetail,
  type PlaylistVisibility,
} from "../lib/library/playlists";
import { usePlayerSession } from "../lib/player/player-session";
import { useRoomSession } from "../lib/rooms/room-session";
import { createRoom } from "../lib/rooms/rooms";
import { useSession } from "../lib/auth/session";

const visibilityOptions: {
  id: PlaylistVisibility;
  label: string;
  description: string;
}[] = [
  { id: "private", label: "Private", description: "Only you can view" },
  { id: "friends", label: "Friends", description: "Your muse friends can view" },
  { id: "unlisted", label: "Anyone with link", description: "Anyone with the URL can view" },
];

function VisibilityIcon({ visibility, size = 14 }: { visibility: PlaylistVisibility; size?: number }) {
  if (visibility === "friends") return <UsersThree size={size} aria-hidden />;
  if (visibility === "unlisted") return <LinkSimple size={size} aria-hidden />;
  return <LockSimple size={size} aria-hidden />;
}

const iconButton =
  "grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-secondary transition-colors duration-150 hover:bg-hover hover:text-primary disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const textButton =
  "h-8 rounded-[var(--radius-control)] border border-strong bg-surface px-3 text-[13px] font-semibold text-primary transition-colors duration-150 hover:bg-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function PlaylistPage() {
  const { id } = Route.useParams();
  const navigate = Route.useNavigate();
  const { data: session } = useSession();
  const roomSession = useRoomSession();
  const { playPlaylist, syncPlaylist, clearQueue } = usePlayerSession();
  const queryClient = useQueryClient();
  const playlist = useQuery(playlistQuery(id));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roomNotice, setRoomNotice] = useState<string | null>(null);
  const [queuedId, setQueuedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const dragRef = useRef<{
    from: number;
    pointerId: number;
    startY: number;
    started: boolean;
    ghost: HTMLElement;
  } | null>(null);
  const overRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      dragRef.current?.ghost.remove();
    };
  }, []);

  function moved(from: number, to: number) {
    const current = playlist.data;
    if (!current || to < 0 || to >= current.items.length || from === to) return null;

    const items = [...current.items];
    const [entry] = items.splice(from, 1);
    items.splice(to, 0, entry);
    return items;
  }

  async function saveOrder(items: PlaylistDetail["items"]) {
    const current = playlist.data;
    if (!current) return;

    setBusy("order");
    setError(null);
    queryClient.setQueryData(["playlist", id], { ...current, items });
    syncPlaylist({ ...current, items });

    try {
      await reorderPlaylistItems(id, items.map((item) => item.videoId));
    } catch (cause) {
      queryClient.setQueryData(["playlist", id], current);
      syncPlaylist(current);
      setError(cause instanceof Error ? cause.message : "Could not save the new order.");
    } finally {
      setBusy(null);
    }
  }

  function setOver(value: number | null) {
    overRef.current = value;
    setOverIndex(value);
  }

  function finishDrag(drop: boolean) {
    const drag = dragRef.current;
    if (!drag) return;

    if (drop && drag.started && overRef.current !== null) {
      const items = moved(drag.from, overRef.current);
      if (items) saveOrder(items);
    }

    drag.ghost.remove();
    dragRef.current = null;
    setDragIndex(null);
    setOver(null);
  }

  async function rename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = draftName.trim();
    if (!name || !playlist.data) return;

    setBusy("name");
    setError(null);

    try {
      const updated = await updatePlaylist(id, { name });
      queryClient.setQueryData(["playlist", id], { ...playlist.data, name: updated.name });
      syncPlaylist({ ...playlist.data, name: updated.name });
      await queryClient.invalidateQueries({ queryKey: ["playlists"] });
      setEditing(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not rename the playlist.");
    } finally {
      setBusy(null);
    }
  }

  async function changeColor(color: string) {
    const current = playlist.data;
    if (!current || current.color === color) return;

    setBusy("color");
    setError(null);

    try {
      await updatePlaylist(id, { color });
      queryClient.setQueryData(["playlist", id], { ...current, color });
      await queryClient.invalidateQueries({ queryKey: ["playlists"] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not change the color.");
    } finally {
      setBusy(null);
    }
  }

  async function changeVisibility(visibility: PlaylistVisibility) {
    const current = playlist.data;
    if (!current || current.visibility === visibility) return;

    setBusy("visibility");
    setError(null);
    queryClient.setQueryData(["playlist", id], { ...current, visibility });

    try {
      await updatePlaylist(id, { visibility });
      await queryClient.invalidateQueries({ queryKey: ["playlists"] });
    } catch (cause) {
      queryClient.setQueryData(["playlist", id], current);
      setError(cause instanceof Error ? cause.message : "Could not update visibility.");
    } finally {
      setBusy(null);
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/playlist/${id}`);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setError("Could not copy the link.");
    }
  }

  async function handleCopyPlaylist() {
    if (!playlist.data || busy === "copy") return;
    setBusy("copy");
    setError(null);
    try {
      const { playlistId } = await copyPlaylist(id);
      await queryClient.invalidateQueries({ queryKey: ["playlists"] });
      void navigate({ to: "/playlist/$id", params: { id: playlistId } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save a copy.");
    } finally {
      setBusy(null);
    }
  }

  async function handleStartRoom() {
    const data = playlist.data;
    if (!data || data.items.length === 0 || busy === "room") return;
    if (!session) {
      void navigate({ to: "/sign-in" });
      return;
    }

    setBusy("room");
    setError(null);
    try {
      const first = toVideo(data.items[0]);
      const rest = data.items.slice(1, 51).map(toVideo);
      const { roomId } = await createRoom({
        video: first,
        positionSeconds: 0,
        playing: true,
        rate: 1,
        queue: rest.length > 0 ? rest : undefined,
      });
      roomSession.enterRoom(roomId);
      void navigate({ to: "/rooms/$id", params: { id: roomId } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start a room. Try again.");
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("delete");
    setError(null);

    try {
      await deletePlaylist(id);
      clearQueue();
      queryClient.removeQueries({ queryKey: ["playlist", id] });
      await queryClient.invalidateQueries({ queryKey: ["playlists"] });
      navigate({ to: "/" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete the playlist.");
      setBusy(null);
    }
  }

  async function removeItem(videoId: string, title: string) {
    setBusy(videoId);
    setError(null);

    try {
      await removePlaylistItem(id, videoId);
      const items = playlist.data?.items.filter((item) => item.videoId !== videoId) ?? [];
      queryClient.setQueryData(["playlist", id], { ...playlist.data, items });
      if (playlist.data) syncPlaylist({ ...playlist.data, items });
      await queryClient.invalidateQueries({ queryKey: ["playlists"] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not remove ${title}.`);
    } finally {
      setBusy(null);
    }
  }

  async function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    const items = moved(index, target);
    if (items) await saveOrder(items);
  }

  const count = playlist.data?.items.length ?? 0;
  const isOwner = Boolean(playlist.data?.isOwner);
  const currentVisibility: PlaylistVisibility = playlist.data?.visibility ?? "private";
  const currentVisibilityLabel =
    visibilityOptions.find((opt) => opt.id === currentVisibility)?.label ?? "Private";

  const activeRoom = roomSession.room;
  const canControlRoom = Boolean(activeRoom?.you.canControl && roomSession.status === "connected");
  const canQueueRoom = Boolean(
    activeRoom && !activeRoom.you.guest && roomSession.status === "connected",
  );

  function handleQueueSingle(item: PlaylistDetail["items"][number]) {
    if (!activeRoom || !canQueueRoom) return;
    if (activeRoom.queue.length >= ROOM_MAX_QUEUE) {
      setRoomNotice(`The room queue is full (${ROOM_MAX_QUEUE} videos max).`);
      return;
    }
    if (roomSession.sendQueueAdd(toVideo(item))) {
      setQueuedId(item.videoId);
      setRoomNotice(null);
      window.setTimeout(() => {
        setQueuedId((prev) => (prev === item.videoId ? null : prev));
      }, 1800);
    }
  }

  function handlePlayAll() {
    if (!playlist.data || playlist.data.items.length === 0) return;
    setRoomNotice(null);

    if (!activeRoom) {
      playPlaylist(playlist.data);
      return;
    }

    if (roomSession.status !== "connected") {
      setRoomNotice("Still connecting to the room. Try again in a moment.");
      return;
    }

    if (canControlRoom) {
      playPlaylist(playlist.data);
      return;
    }

    if (canQueueRoom) {
      const slots = Math.max(0, ROOM_MAX_QUEUE - activeRoom.queue.length);
      if (slots === 0) {
        setRoomNotice(`The room queue is full (${ROOM_MAX_QUEUE} videos max).`);
        return;
      }
      const toAdd = playlist.data.items.slice(0, slots);
      let added = 0;
      for (const item of toAdd) {
        if (roomSession.sendQueueAdd(toVideo(item))) added += 1;
      }
      if (added > 0) {
        setRoomNotice(
          `Added ${added} ${added === 1 ? "video" : "videos"} to the room queue.`,
        );
      }
      return;
    }

    setRoomNotice("Sign in or leave the room to play from playlists.");
  }

  function handlePlayItem(item: PlaylistDetail["items"][number]) {
    if (!playlist.data) return;
    setRoomNotice(null);

    if (!activeRoom) {
      playPlaylist(playlist.data, item.videoId);
      return;
    }

    if (roomSession.status !== "connected") {
      setRoomNotice("Still connecting to the room. Try again in a moment.");
      return;
    }

    if (canControlRoom) {
      playPlaylist(playlist.data, item.videoId);
      return;
    }

    if (canQueueRoom) {
      handleQueueSingle(item);
      setRoomNotice(
        `Only the host can switch playback. Added “${item.title}” to the room queue.`,
      );
      return;
    }

    setRoomNotice("Sign in or leave the room to play videos.");
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-[var(--space-page-x)] py-[var(--space-page-y)]">
      <div
        className="flex items-start gap-5 border border-subtle bg-surface/75 p-5 sm:p-6"
        style={{ borderRadius: "var(--radius-card)" }}
      >
        {playlist.data && (
          <PlaylistCover
            thumbnails={playlist.data.items.map((item) => item.thumbnail)}
            color={playlist.data.color}
            className="size-20 shrink-0 sm:size-24"
          />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
            {editing ? (
              <form onSubmit={rename} className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <label htmlFor="playlist-name" className="sr-only">
                  Playlist name
                </label>
                <input
                  id="playlist-name"
                  value={draftName}
                  onChange={(event) => setDraftName(event.target.value)}
                  maxLength={60}
                  autoFocus
                  className="h-10 min-w-0 flex-1 rounded-lg border border-strong bg-surface px-3 text-xl font-semibold tracking-[-0.02em] text-primary transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
                <button type="submit" disabled={busy === "name" || draftName.trim().length === 0} className={textButton}>
                  Save
                </button>
                <button type="button" onClick={() => setEditing(false)} className={textButton}>
                  Cancel
                </button>
              </form>
            ) : (
              <h1 className="min-w-0 text-2xl font-semibold tracking-[-0.025em] text-primary">
                {playlist.data?.name ?? "Playlist"}
              </h1>
            )}

            {playlist.data && !editing && isOwner && (
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(playlist.data?.name ?? "");
                    setEditing(true);
                    setConfirmingDelete(false);
                    setError(null);
                  }}
                  aria-label="Rename playlist"
                  className={iconButton}
                >
                  <PencilSimple size={18} aria-hidden />
                </button>

                {confirmingDelete ? (
                  <>
                    <button
                      type="button"
                      onClick={remove}
                      disabled={busy === "delete"}
                      className="h-8 rounded-lg px-2.5 text-[13px] font-semibold text-danger transition-colors duration-150 hover:bg-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      Delete playlist
                    </button>
                    <button type="button" onClick={() => setConfirmingDelete(false)} className={textButton}>
                      Keep
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(true)}
                    aria-label="Delete playlist"
                    className={iconButton}
                  >
                    <Trash size={18} aria-hidden />
                  </button>
                )}
              </div>
            )}
          </div>

          {playlist.data && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
              <p className="text-[13px] tabular-nums text-secondary">
                {!isOwner && (
                  <>
                    <span>
                      By{" "}
                      {playlist.data.owner.username
                        ? `@${playlist.data.owner.username}`
                        : playlist.data.owner.name}
                    </span>
                    <span> · </span>
                  </>
                )}
                {count === 0 ? "No videos yet" : `${count} ${count === 1 ? "video" : "videos"}`}
              </p>

              {!isOwner && (
                <Badge variant="neutral">
                  <VisibilityIcon visibility={currentVisibility} size={12} />
                  {currentVisibility === "friends" ? "Friends" : "Shared"}
                </Badge>
              )}

              {isOwner && (
                <div role="group" aria-label="Playlist color" className="flex items-center gap-1.5">
                  {playlistColors.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={`${color} color`}
                      aria-pressed={playlist.data.color === color}
                      disabled={busy === "color"}
                      onClick={() => changeColor(color)}
                      className={`size-4 rounded-full transition-transform duration-150 hover:scale-110 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-offset-2 aria-pressed:ring-offset-canvas ${playlistTone[color]}`}
                    />
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                {count > 0 && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={handlePlayAll}
                  >
                    {activeRoom && !canControlRoom && canQueueRoom ? (
                      <>
                        <Plus size={14} weight="bold" aria-hidden />
                        Queue all
                      </>
                    ) : (
                      <>
                        <Play size={13} weight="fill" aria-hidden />
                        {activeRoom ? "Play in room" : "Play all"}
                      </>
                    )}
                  </Button>
                )}

                {count > 0 && !roomSession.room && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleStartRoom}
                    disabled={busy === "room"}
                    title={session ? "Start a watch room with this playlist" : "Sign in to start a room"}
                  >
                    <UsersThree size={14} aria-hidden />
                    {busy === "room" ? "Starting…" : "Watch with friends"}
                  </Button>
                )}

                {isOwner && (
                  <Menu.Root>
                    <Menu.Trigger
                      disabled={busy === "visibility"}
                      className="inline-flex h-[var(--control-h-sm)] items-center gap-1.5 rounded-[var(--radius-control)] border border-strong bg-surface px-2.5 text-[12px] font-semibold text-primary transition-colors duration-150 hover:bg-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent data-popup-open:bg-hover"
                    >
                      <VisibilityIcon visibility={currentVisibility} size={14} />
                      <span>{currentVisibilityLabel}</span>
                      <CaretDown size={12} className="text-muted" aria-hidden />
                    </Menu.Trigger>

                    <Menu.Portal>
                      <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
                        <Menu.Popup className="w-60 rounded-[var(--radius-card)] border border-subtle bg-elevated p-1.5 text-primary shadow-[var(--shadow-float)] outline-none transition-[opacity,transform] duration-150 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none">
                          {visibilityOptions.map((opt) => {
                            const selected = opt.id === currentVisibility;
                            return (
                              <Menu.Item
                                key={opt.id}
                                onClick={() => changeVisibility(opt.id)}
                                className="flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-thumb)] px-2.5 py-2 text-left outline-none transition-colors duration-100 data-highlighted:bg-hover"
                              >
                                <span className="mt-0.5 text-secondary">
                                  <VisibilityIcon visibility={opt.id} size={15} />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-[13px] font-semibold text-primary">
                                    {opt.label}
                                  </span>
                                  <span className="block text-[11px] text-secondary">
                                    {opt.description}
                                  </span>
                                </span>
                                {selected && (
                                  <Check size={14} weight="bold" className="mt-0.5 text-accent" aria-hidden />
                                )}
                              </Menu.Item>
                            );
                          })}
                        </Menu.Popup>
                      </Menu.Positioner>
                    </Menu.Portal>
                  </Menu.Root>
                )}

                {(!isOwner || currentVisibility !== "private") && (
                  <Button size="sm" variant="secondary" onClick={handleCopyLink}>
                    {copiedLink ? (
                      <>
                        <Check size={14} weight="bold" aria-hidden />
                        Copied
                      </>
                    ) : (
                      <>
                        <LinkSimple size={14} aria-hidden />
                        Copy link
                      </>
                    )}
                  </Button>
                )}

                {!isOwner && session && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleCopyPlaylist}
                    disabled={busy === "copy"}
                  >
                    <Copy size={14} aria-hidden />
                    {busy === "copy" ? "Saving…" : "Save a copy"}
                  </Button>
                )}
              </div>
            </div>
          )}

          {roomNotice && (
            <p role="status" className="mt-2.5 text-[13px] text-secondary">
              {roomNotice}
            </p>
          )}
        </div>
      </div>

      <div className="mt-8 flex-1">
        {playlist.isPending && (
          <ul aria-label="Loading playlist" className="motion-safe:animate-pulse">
            {[0, 1, 2].map((row) => (
              <li key={row} className="flex gap-4 py-4">
                <div className="aspect-video w-40 shrink-0 rounded-lg bg-line" />
                <div className="flex flex-1 flex-col gap-2 py-1">
                  <div className="h-4 w-3/4 rounded bg-line" />
                  <div className="h-3 w-1/3 rounded bg-line" />
                </div>
              </li>
            ))}
          </ul>
        )}

        {playlist.isError && (
          <div role="alert" className="text-sm">
            <p className="text-danger">{playlist.error.message}</p>
            {playlist.error.message.includes("Sign in") ? (
              <Link
                to="/sign-in"
                className="mt-3 inline-flex h-9 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Sign in
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => playlist.refetch()}
                className="mt-3 rounded-lg border border-line px-3 py-1.5 font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Try again
              </button>
            )}
          </div>
        )}

        {playlist.data && playlist.data.items.length === 0 && (
          <p className="text-sm text-secondary">
            No videos in this playlist yet.
          </p>
        )}

        {playlist.data && playlist.data.items.length > 0 && (
          <ul aria-label="Playlist videos" className="divide-y divide-line">
            {playlist.data.items.map((item, index) => (
              <li
                key={item.videoId}
                data-index={index}
                className={`flex items-center gap-1.5 py-4 transition duration-150 ${
                  dragIndex === index
                    ? "opacity-45"
                    : overIndex === index && dragIndex !== null
                      ? "rounded-lg bg-ink/5 ring-2 ring-ink/30 ring-inset"
                      : ""
                }`}
              >
                {isOwner && (
                  <span
                    onPointerDown={(event) => {
                      if (busy === "order" || event.button !== 0) return;
                      const row = event.currentTarget.closest("li");
                      if (!row) return;

                      event.preventDefault();
                      const rect = row.getBoundingClientRect();
                      const ghost = row.cloneNode(true) as HTMLElement;
                      ghost.setAttribute("aria-hidden", "true");
                      Object.assign(ghost.style, {
                        position: "fixed",
                        left: `${rect.left}px`,
                        top: `${rect.top}px`,
                        width: `${rect.width}px`,
                        boxSizing: "border-box",
                        pointerEvents: "none",
                        zIndex: "60",
                        background: "var(--bg-elevated)",
                        borderRadius: "12px",
                        boxShadow: "var(--shadow-float)",
                        opacity: "0.95",
                        transition: "none",
                        willChange: "transform",
                      });
                      document.body.appendChild(ghost);

                      dragRef.current = {
                        from: index,
                        pointerId: event.pointerId,
                        startY: event.clientY,
                        started: false,
                        ghost,
                      };
                      event.currentTarget.setPointerCapture(event.pointerId);
                    }}
                    onPointerMove={(event) => {
                      const drag = dragRef.current;
                      if (!drag || drag.pointerId !== event.pointerId) return;

                      const delta = event.clientY - drag.startY;
                      if (!drag.started) {
                        if (Math.abs(delta) < 4) return;
                        drag.started = true;
                        setDragIndex(drag.from);
                      }

                      event.preventDefault();
                      drag.ghost.style.transform = `translate3d(0, ${delta}px, 0)`;

                      if (event.clientY < 96) window.scrollBy(0, -12);
                      else if (event.clientY > window.innerHeight - 96) window.scrollBy(0, 12);

                      const target = document
                        .elementFromPoint(event.clientX, event.clientY)
                        ?.closest<HTMLElement>("li[data-index]");
                      const over = target ? Number(target.dataset.index) : null;
                      if (over !== null && over !== overRef.current) setOver(over);
                    }}
                    onPointerUp={(event) => {
                      if (dragRef.current?.pointerId !== event.pointerId) return;
                      event.currentTarget.releasePointerCapture?.(event.pointerId);

                      const target = document
                        .elementFromPoint(event.clientX, event.clientY)
                        ?.closest<HTMLElement>("li[data-index]");
                      setOver(target ? Number(target.dataset.index) : null);
                      finishDrag(Boolean(target));
                    }}
                    onPointerCancel={() => finishDrag(false)}
                    aria-hidden
                    title="Drag to reorder"
                    className="grid size-6 shrink-0 cursor-grab touch-none select-none place-items-center text-secondary active:cursor-grabbing"
                  >
                    <DotsSixVertical size={16} aria-hidden />
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => handlePlayItem(item)}
                  className="flex min-w-0 flex-1 cursor-pointer gap-4 text-left transition-colors duration-150 hover:bg-ink/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-[var(--radius-thumb)] bg-line sm:w-40">
                    {item.thumbnail && (
                      <img
                        src={item.thumbnail}
                        alt=""
                        width={160}
                        height={90}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="size-full object-cover"
                      />
                    )}
                    <DurationBadge duration={item.duration} size="sm" />
                  </div>
                  <div className="min-w-0 self-center">
                    <p className="line-clamp-2 text-sm font-semibold">{item.title}</p>
                    <p className="mt-1 truncate text-[13px] text-ink-soft">{item.channel}</p>
                  </div>
                </button>

                {canQueueRoom && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => handleQueueSingle(item)}
                    aria-label={`Add ${item.title} to room queue`}
                    className="shrink-0"
                  >
                    {queuedId === item.videoId ? (
                      <>
                        <Check size={14} weight="bold" aria-hidden />
                        Queued
                      </>
                    ) : (
                      <>
                        <Plus size={14} weight="bold" aria-hidden />
                        Queue
                      </>
                    )}
                  </Button>
                )}

                {isOwner && (
                  <>
                    <button
                      type="button"
                      onClick={() => move(index, -1)}
                      disabled={index === 0 || busy === "order"}
                      aria-label={`Move ${item.title} up`}
                      className={iconButton}
                    >
                      <ArrowUp size={16} aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(index, 1)}
                      disabled={index === playlist.data.items.length - 1 || busy === "order"}
                      aria-label={`Move ${item.title} down`}
                      className={iconButton}
                    >
                      <ArrowDown size={16} aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(item.videoId, item.title)}
                      disabled={busy === item.videoId}
                      aria-label={`Remove ${item.title}`}
                      className={iconButton}
                    >
                      <X size={16} aria-hidden />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}

        {error && (
          <p role="alert" className="mt-3 text-[13px] text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

export const Route = createFileRoute("/playlist/$id")({ component: PlaylistPage });
