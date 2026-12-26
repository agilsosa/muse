import { Popover } from "@base-ui/react/popover";
import { BookmarkSimple, Check, Plus, X } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import {
  addPlaylistItem,
  createPlaylist,
  playlistColors,
  playlistTone,
  playlistsQuery,
  removePlaylistItem,
  type Playlist,
} from "../lib/playlists";
import type { Video } from "../lib/search";
import { useSession } from "../lib/session";
import { Button, IconButton, Skeleton } from "./ui";

export function SaveToPlaylist({ video }: { video: Video }) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const lists = useQuery({ ...playlistsQuery(video.id), enabled: Boolean(session) });
  const savedCount = lists.data?.filter((item) => item.saved === 1).length ?? 0;
  const saved = savedCount > 0;

  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creatingSubmit, setCreatingSubmit] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(playlistColors[0]);
  const [error, setError] = useState<string | null>(null);

  if (!session) return null;

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      setCreating(false);
      setError(null);
    }
  }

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
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger
        render={
          <Button
            size="sm"
            variant="secondary"
            aria-label={saved ? `Saved in ${savedCount} playlist${savedCount === 1 ? "" : "s"}` : "Save to playlist"}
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
          <Popover.Popup className="w-72 rounded-xl border border-subtle bg-elevated text-primary shadow-[var(--shadow-float)] transition-[opacity,transform] duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none">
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

            <div className="p-2">
              {lists.isPending && (
                <div aria-label="Loading playlists" className="flex flex-col gap-1.5 p-1">
                  {[0, 1, 2].map((idx) => (
                    <Skeleton key={idx} className="h-8 w-full rounded-lg" />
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
                <ul className="flex max-h-52 flex-col gap-0.5 overflow-y-auto">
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
                          className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-[13px] transition-colors duration-150 hover:bg-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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
                  className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-[13px] font-semibold text-secondary transition-colors duration-150 hover:bg-hover hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <Plus size={14} aria-hidden />
                  New playlist
                </button>
              ) : (
                <form onSubmit={handleCreate} className="flex flex-col gap-2 p-1">
                  <label htmlFor="new-playlist-name" className="sr-only">
                    New playlist name
                  </label>

                  <input
                    id="new-playlist-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Playlist name"
                    maxLength={60}
                    autoComplete="off"
                    autoFocus
                    className="h-8 w-full rounded-lg border border-strong bg-surface px-2.5 text-[13px] text-primary placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
