import { BookmarkSimple, Plus } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  addPlaylistItem,
  createPlaylist,
  playlistColors,
  playlistTone,
  playlistsQuery,
} from "../lib/playlists";
import type { Video } from "../lib/search";
import { useSession } from "../lib/session";

export function SaveToPlaylist({ video }: { video: Video }) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const lists = useQuery({ ...playlistsQuery(video.id), enabled: Boolean(session) });
  const saved = lists.data?.some((item) => item.saved === 1) ?? false;
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(playlistColors[0]);
  const [message, setMessage] = useState<string | null>(null);

  if (!session) return null;

  async function save(playlistId: string, label: string) {
    setPending(true);
    setMessage(null);

    try {
      await addPlaylistItem(playlistId, video);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["playlists"] }),
        queryClient.invalidateQueries({ queryKey: ["playlist", playlistId] }),
      ]);
      setMessage(`Saved to ${label}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    setPending(true);
    setMessage(null);

    try {
      const created = await createPlaylist(trimmed, color);
      await addPlaylistItem(created.id, video);
      await queryClient.invalidateQueries({ queryKey: ["playlists"] });
      setName("");
      setCreating(false);
      setMessage(`Saved to ${created.name}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create the playlist.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => {
          setOpen(!open);
          setCreating(false);
          setMessage(null);
        }}
        aria-expanded={open}
        aria-label={saved ? "Saved to playlist" : "Save to playlist"}
        className="flex h-[var(--control-h-sm)] w-fit items-center gap-2 rounded-lg border border-strong bg-surface px-2.5 text-[12px] font-semibold text-primary transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <BookmarkSimple size={16} weight={saved ? "fill" : "regular"} aria-hidden />
        Save to playlist
      </button>

      {open && (
        <div className="w-full rounded-xl border border-subtle bg-elevated p-3 text-left shadow-[var(--shadow-float)]">
          <p className="text-[12px] font-semibold text-ink-soft">Save to playlist</p>

          {lists.isPending && <p className="mt-2 text-[13px] text-ink-soft">Loading playlists…</p>}

          {lists.isError && (
            <div role="alert" className="mt-2 text-[13px]">
              <p className="text-danger">{lists.error.message}</p>
              <button
                type="button"
                onClick={() => lists.refetch()}
                className="mt-2 rounded-lg border border-line px-2.5 py-1 text-[12px] font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Try again
              </button>
            </div>
          )}

          {lists.data && lists.data.length === 0 && (
            <p className="mt-2 text-[13px] text-ink-soft">No playlists yet.</p>
          )}

          {lists.data && lists.data.length > 0 && (
            <ul className="mt-2 flex max-h-40 flex-col gap-0.5 overflow-y-auto">
              {lists.data.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => save(item.id, item.name)}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    <span className="min-w-0 flex-1 truncate">{item.name}</span>
                    {item.saved === 1 && <BookmarkSimple size={14} weight="fill" aria-hidden />}
                    <span className="text-[12px] tabular-nums text-ink-soft">{item.itemCount}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!creating && (
            <button
              type="button"
              onClick={() => {
                setCreating(true);
                setMessage(null);
              }}
              className="mt-2 flex h-8 w-full items-center gap-2 rounded-lg border border-line px-2 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <Plus size={14} aria-hidden />
              New playlist
            </button>
          )}

          {creating && (
            <form onSubmit={create} className="mt-2 flex flex-col gap-1.5">
              <label htmlFor="new-playlist-name" className="sr-only">
                New playlist name
              </label>

              <div role="group" aria-label="Playlist color" className="flex items-center gap-1.5">
                {playlistColors.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-label={`${value} color`}
                    aria-pressed={color === value}
                    onClick={() => setColor(value)}
                    className={`size-4 rounded-full ring-1 ring-ink/25 ring-inset transition-transform duration-150 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-pressed:ring-2 aria-pressed:ring-ink aria-pressed:ring-offset-2 aria-pressed:ring-offset-panel ${playlistTone[value]}`}
                  />
                ))}
              </div>

              <div className="flex gap-1.5">
                <input
                  id="new-playlist-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="New playlist"
                  maxLength={60}
                  autoComplete="off"
                  className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-2 text-[13px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                />
                <button
                  type="submit"
                  disabled={pending || name.trim().length === 0}
                  className="h-8 rounded-lg bg-accent px-2.5 text-[12px] font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Create
                </button>
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="h-8 rounded-lg border border-line px-2 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {message && (
            <p role="status" className="mt-2 text-[12px] text-ink-soft">
              {message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
