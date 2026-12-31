import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { BookmarkSimple, Check, Plus, X } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import {
  addPlaylistItem,
  createPlaylist,
  playlistColors,
  playlistTone,
  playlistsQuery,
  removePlaylistItem,
  type Playlist,
} from "../../lib/library/playlists";
import type { Video } from "../../lib/search/search";
import { useSession } from "../../lib/auth/session";
import { Button, IconButton, Skeleton } from "../ui";

function SaveToPlaylistBody({ video, open }: { video: Video; open: boolean }) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const lists = useQuery({
    ...playlistsQuery(video.id),
    enabled: Boolean(session) && open,
  });

  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creatingSubmit, setCreatingSubmit] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(playlistColors[0]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setCreating(false);
      setError(null);
    }
  }, [open]);

  async function toggle(item: Playlist) {
    setBusyId(item.id);
    setError(null);
    const wasSaved = item.saved === 1;

    try {
      if (wasSaved) {
        await removePlaylistItem(item.id, video.id);
      } else {
        await addPlaylistItem(item.id, video);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["playlists"] }),
        queryClient.invalidateQueries({ queryKey: ["playlist", item.id] }),
      ]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update playlist. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    setCreatingSubmit(true);
    setError(null);

    try {
      const created = await createPlaylist(trimmed, color);
      await addPlaylistItem(created.id, video);
      await queryClient.invalidateQueries({ queryKey: ["playlists"] });
      setName("");
      setCreating(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the playlist.");
    } finally {
      setCreatingSubmit(false);
    }
  }

  return (
    <>
      <div className="p-2">
        {lists.isPending && (
          <div aria-label="Loading playlists" className="flex flex-col gap-1.5 p-1">
            {[0, 1, 2].map((idx) => (
              <Skeleton key={idx} className="h-8 w-full rounded-[var(--radius-control)]" />
            ))}
          </div>
        )}

        {lists.isError && (
          <div role="alert" className="p-2 text-[12px]">
            <p className="text-danger">{lists.error.message}</p>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => lists.refetch()}
              className="mt-2"
            >
              Try again
            </Button>
          </div>
        )}

        {lists.data && lists.data.length === 0 && !creating && (
          <p className="px-2 py-3 text-center text-[13px] text-secondary">
            No playlists yet. Create one below.
          </p>
        )}

        {lists.data && lists.data.length > 0 && (
          <ul className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
            {lists.data.map((item) => {
              const isSaved = item.saved === 1;
              const isBusy = busyId === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isSaved}
                    disabled={isBusy || creatingSubmit}
                    onClick={() => toggle(item)}
                    className="flex w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-left text-[13px] transition-colors duration-100 hover:bg-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <span
                      aria-hidden
                      className={`grid size-4 shrink-0 place-items-center rounded border transition-colors duration-150 ${
                        isSaved
                          ? "border-accent bg-accent text-accent-fg"
                          : "border-strong bg-surface"
                      }`}
                    >
                      {isSaved && <Check size={11} weight="bold" />}
                    </span>
                    <span
                      aria-hidden
                      className={`h-3 w-1 shrink-0 rounded-full ${playlistTone[item.color] ?? "bg-accent"}`}
                    />
                    <span className="min-w-0 flex-1 truncate font-semibold text-primary">
                      {item.name}
                    </span>
                    <span className="text-[11px] tabular-nums text-muted">
                      {item.itemCount}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {error && (
          <p role="alert" className="mt-2 px-2 text-[12px] text-danger">
            {error}
          </p>
        )}
      </div>

      <div className="border-t border-subtle p-2">
        {!creating ? (
          <button
            type="button"
            onClick={() => {
              setCreating(true);
              setError(null);
            }}
            className="flex h-[var(--control-h-sm)] w-full items-center gap-2 rounded-[var(--radius-control)] px-2.5 text-[13px] font-semibold text-secondary transition-colors duration-150 hover:bg-hover hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <Plus size={14} aria-hidden />
            New playlist
          </button>
        ) : (
          <form onSubmit={handleCreate} className="flex flex-col gap-2 p-1">
            <label htmlFor={`new-playlist-name-${video.id}`} className="sr-only">
              New playlist name
            </label>

            <input
              id={`new-playlist-name-${video.id}`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Playlist name"
              maxLength={60}
              autoComplete="off"
              autoFocus
              className="h-[var(--control-h-sm)] w-full rounded-[var(--radius-control)] border border-strong bg-surface px-3 text-[13px] text-primary placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            />

            <div className="flex items-center justify-between gap-2">
              <div role="group" aria-label="Playlist color" className="flex items-center gap-2">
                {playlistColors.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-label={`${value} color`}
                    aria-pressed={color === value}
                    onClick={() => setColor(value)}
                    className={`size-4 rounded-full transition-transform duration-150 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-offset-2 aria-pressed:ring-offset-elevated ${playlistTone[value]}`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setCreating(false);
                    setName("");
                    setError(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  disabled={creatingSubmit || name.trim().length === 0}
                >
                  {creatingSubmit ? "Saving…" : "Create"}
                </Button>
              </div>
            </div>
          </form>
        )}
      </div>
    </>
  );
}

export function SaveToPlaylistDialog({
  video,
  open,
  onOpenChange,
}: {
  video: Video;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: session } = useSession();
  if (!session) return null;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/45 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup
          onClick={(event) => event.stopPropagation()}
          className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,340px)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[var(--radius-card)] border border-subtle bg-elevated text-primary shadow-[var(--shadow-float)] outline-none transition-[opacity,transform] duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none"
        >
          <div className="flex items-center justify-between gap-3 border-b border-subtle px-3.5 py-2.5">
            <div className="min-w-0">
              <Dialog.Title className="text-[14px] font-semibold text-primary">
                Save to playlist
              </Dialog.Title>
              <p className="mt-0.5 truncate text-[12px] text-secondary">{video.title}</p>
            </div>
            <Dialog.Close
              render={
                <IconButton size="sm" aria-label="Close">
                  <X size={14} aria-hidden />
                </IconButton>
              }
            />
          </div>

          <SaveToPlaylistBody video={video} open={open} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function SaveToPlaylist({ video }: { video: Video }) {
  const { data: session } = useSession();
  const lists = useQuery({ ...playlistsQuery(video.id), enabled: Boolean(session) });
  const savedCount = lists.data?.filter((item) => item.saved === 1).length ?? 0;
  const saved = savedCount > 0;
  const [open, setOpen] = useState(false);

  if (!session) return null;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button
            size="sm"
            variant="secondary"
            aria-label={
              saved
                ? `Saved in ${savedCount} playlist${savedCount === 1 ? "" : "s"}`
                : "Save to playlist"
            }
          >
            <BookmarkSimple
              size={15}
              weight={saved ? "fill" : "regular"}
              className={saved ? "text-accent" : ""}
              aria-hidden
            />
            {saved ? "Saved" : "Save"}
          </Button>
        }
      />

      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={6} className="z-50">
          <Popover.Popup className="w-72 rounded-[var(--radius-card)] border border-subtle bg-elevated text-primary shadow-[var(--shadow-float)] outline-none transition-[opacity,transform] duration-150 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none">
            <div className="flex items-center justify-between border-b border-subtle px-3 py-2.5">
              <Popover.Title className="text-[13px] font-semibold text-primary">
                Save to playlist
              </Popover.Title>
              <Popover.Close
                render={
                  <IconButton size="sm" aria-label="Close">
                    <X size={14} aria-hidden />
                  </IconButton>
                }
              />
            </div>

            <SaveToPlaylistBody video={video} open={open} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
