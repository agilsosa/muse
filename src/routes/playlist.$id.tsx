import { ArrowDown, ArrowUp, DotsSixVertical, PencilSimple, Trash, X } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { PlaylistCover } from "../components/playlist-cover";
import {
  deletePlaylist,
  playlistColors,
  playlistQuery,
  playlistTone,
  removePlaylistItem,
  reorderPlaylistItems,
  updatePlaylist,
  type PlaylistDetail,
} from "../lib/playlists";
import { usePlayer } from "../lib/player";

const iconButton =
  "grid size-8 shrink-0 place-items-center rounded-lg text-secondary transition-colors duration-150 hover:bg-hover hover:text-primary disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const textButton =
  "h-8 rounded-lg border border-strong bg-surface px-2.5 text-[13px] font-semibold text-primary transition-colors duration-150 hover:bg-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function PlaylistPage() {
  const { id } = Route.useParams();
  const navigate = Route.useNavigate();
  const { playPlaylist, syncPlaylist, clearQueue } = usePlayer();
  const queryClient = useQueryClient();
  const playlist = useQuery(playlistQuery(id));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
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

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-[var(--space-page-x)] py-[var(--space-page-y)]">
      <div className="flex items-start gap-4">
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

            {playlist.data && !editing && (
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
                      className="h-8 rounded-lg px-2.5 text-[13px] font-semibold text-danger transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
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
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <p className="text-[13px] text-ink-soft">
                {count === 0 ? "No videos yet" : `${count} ${count === 1 ? "video" : "videos"}`}
              </p>

              <div role="group" aria-label="Playlist color" className="flex items-center gap-1.5">
                {playlistColors.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`${color} color`}
                    aria-pressed={playlist.data.color === color}
                    disabled={busy === "color"}
                    onClick={() => changeColor(color)}
                    className={`size-4 rounded-full ring-1 ring-ink/25 ring-inset transition-transform duration-150 hover:scale-110 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-pressed:ring-2 aria-pressed:ring-ink aria-pressed:ring-offset-2 aria-pressed:ring-offset-panel ${playlistTone[color]}`}
                  />
                ))}
              </div>
            </div>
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
            This playlist is empty. Play a video, then save it from the watch page.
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
                  className="grid size-6 shrink-0 cursor-grab touch-none select-none place-items-center text-ink-soft active:cursor-grabbing"
                >
                  <DotsSixVertical size={16} aria-hidden />
                </span>

                <button
                  type="button"
                  onClick={() => playPlaylist(playlist.data, item.videoId)}
                  className="flex min-w-0 flex-1 cursor-pointer gap-4 text-left transition-colors duration-150 hover:bg-ink/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  {item.thumbnail ? (
                    <img
                      src={item.thumbnail}
                      alt=""
                      width={160}
                      height={90}
                      loading="lazy"
                      className="aspect-video w-28 shrink-0 rounded-lg bg-line object-cover sm:w-40"
                    />
                  ) : (
                    <div className="aspect-video w-28 shrink-0 rounded-lg bg-line sm:w-40" />
                  )}
                  <div className="min-w-0 self-center">
                    <p className="line-clamp-2 text-sm font-semibold">{item.title}</p>
                    <p className="mt-1 truncate text-[13px] text-ink-soft">
                      {item.channel}
                      {item.duration && <span> · {item.duration}</span>}
                    </p>
                  </div>
                </button>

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
