import { Dialog } from "@base-ui/react/dialog";
import { Select } from "@base-ui/react/select";
import { CaretDown, Check, GitMerge, X } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { mergePlaylists } from "../../lib/library/playlist-import";
import { playlistColors, playlistTone, type Playlist } from "../../lib/library/playlists";
import { Button, IconButton } from "../ui";

export function MergePlaylistsDialog({
  open,
  onOpenChange,
  playlists,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  playlists: Playlist[];
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(playlistColors[0]);
  const [targetPlaylistId, setTargetPlaylistId] = useState("");
  const [deleteSources, setDeleteSources] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setSelectedIds([]);
      setMode("new");
      setName("");
      setColor(playlistColors[0]);
      setTargetPlaylistId(playlists[0]?.id ?? "");
      setDeleteSources(false);
      setSubmitting(false);
      setError(null);
    } else if (!targetPlaylistId && playlists[0]) {
      setTargetPlaylistId(playlists[0].id);
    }
  }, [open, playlists, targetPlaylistId]);

  function toggleSource(id: string) {
    setError(null);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedIds.length < 2 || submitting) return;

    if (mode === "new" && !name.trim()) {
      setError("Enter a name for the merged playlist.");
      return;
    }
    if (mode === "existing" && !targetPlaylistId) {
      setError("Choose a destination playlist.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const result = await mergePlaylists({
        sourcePlaylistIds: selectedIds,
        mode,
        name: mode === "new" ? name.trim() : undefined,
        color: mode === "new" ? color : undefined,
        targetPlaylistId: mode === "existing" ? targetPlaylistId : undefined,
        deleteSources,
      });

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["playlists"] }),
        queryClient.invalidateQueries({ queryKey: ["playlist"] }),
      ]);

      onOpenChange(false);
      void navigate({ to: "/playlist/$id", params: { id: result.playlistId } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not merge playlists. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/45 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 flex max-h-[min(86dvh,640px)] w-[min(94vw,480px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-subtle bg-elevated text-primary shadow-[var(--shadow-float)] transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0">
          <div className="flex items-center justify-between border-b border-subtle px-4 py-3">
            <Dialog.Title className="text-base font-semibold text-primary">
              Merge playlists
            </Dialog.Title>
            <Dialog.Close
              render={
                <IconButton size="sm" aria-label="Close">
                  <X size={16} aria-hidden />
                </IconButton>
              }
            />
          </div>

          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-[13px] font-semibold text-primary">
                    Choose playlists to combine
                  </p>
                  <span className="text-[12px] tabular-nums text-secondary">
                    {selectedIds.length} selected
                  </span>
                </div>
                <p className="mt-0.5 text-[12px] text-secondary">
                  Duplicate videos are removed automatically while keeping order.
                </p>

                <ul className="mt-2.5 flex max-h-52 flex-col gap-1 overflow-y-auto rounded-xl border border-subtle bg-surface p-1.5">
                  {playlists.map((item) => {
                    const checked = selectedIds.includes(item.id);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          onClick={() => toggleSource(item.id)}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          <span
                            aria-hidden
                            className={`grid size-4 shrink-0 place-items-center rounded border transition-colors duration-150 ${
                              checked
                                ? "border-accent bg-accent text-accent-fg"
                                : "border-strong bg-elevated"
                            }`}
                          >
                            {checked && <Check size={11} weight="bold" />}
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
              </div>

              <div className="flex flex-col gap-2.5">
                <div className="flex items-center gap-1.5" role="group" aria-label="Merge destination">
                  <button
                    type="button"
                    aria-pressed={mode === "new"}
                    onClick={() => setMode("new")}
                    className={`h-7 rounded-md px-2.5 text-[12px] font-semibold transition-colors duration-150 ${
                      mode === "new"
                        ? "bg-active text-primary"
                        : "text-secondary hover:bg-hover hover:text-primary"
                    }`}
                  >
                    New playlist
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === "existing"}
                    onClick={() => setMode("existing")}
                    className={`h-7 rounded-md px-2.5 text-[12px] font-semibold transition-colors duration-150 ${
                      mode === "existing"
                        ? "bg-active text-primary"
                        : "text-secondary hover:bg-hover hover:text-primary"
                    }`}
                  >
                    Into existing
                  </button>
                </div>

                {mode === "new" ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="text"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="Merged playlist name"
                      maxLength={60}
                      aria-label="Merged playlist name"
                      className="h-9 min-w-0 flex-1 rounded-lg border border-strong bg-surface px-3 text-sm text-primary placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    />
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
                  </div>
                ) : (
                  <Select.Root
                    items={playlists.map((pl) => ({
                      value: pl.id,
                      label: `${pl.name} (${pl.itemCount} ${pl.itemCount === 1 ? "video" : "videos"})`,
                    }))}
                    value={targetPlaylistId || null}
                    onValueChange={(next) => {
                      if (next !== null) setTargetPlaylistId(next);
                    }}
                  >
                    <Select.Trigger
                      aria-label="Destination playlist"
                      className="flex h-[var(--control-h-md)] w-full items-center justify-between gap-2 rounded-[var(--radius-control)] border border-strong bg-surface px-3.5 text-left text-sm text-primary transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent data-popup-open:bg-hover"
                    >
                      <Select.Value className="truncate" />
                      <Select.Icon className="flex shrink-0 text-secondary">
                        <CaretDown size={14} aria-hidden />
                      </Select.Icon>
                    </Select.Trigger>
                    <Select.Portal>
                      <Select.Positioner sideOffset={6} align="start" className="z-[60]">
                        <Select.Popup className="max-h-60 min-w-[var(--anchor-width)] overflow-y-auto rounded-[var(--radius-card)] border border-subtle bg-elevated p-1.5 text-primary shadow-[var(--shadow-float)] outline-none transition-[opacity,transform] duration-150 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none">
                          <Select.List>
                            {playlists.map((pl) => (
                              <Select.Item
                                key={pl.id}
                                value={pl.id}
                                className="flex cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] outline-none transition-colors duration-100 data-highlighted:bg-hover data-selected:font-semibold"
                              >
                                <Select.ItemText className="truncate">
                                  {pl.name} ({pl.itemCount}{" "}
                                  {pl.itemCount === 1 ? "video" : "videos"})
                                </Select.ItemText>
                                <Select.ItemIndicator className="flex shrink-0 text-accent">
                                  <Check size={12} weight="bold" aria-hidden />
                                </Select.ItemIndicator>
                              </Select.Item>
                            ))}
                          </Select.List>
                        </Select.Popup>
                      </Select.Positioner>
                    </Select.Portal>
                  </Select.Root>
                )}

                <label className="mt-1 flex cursor-pointer items-center gap-2.5 text-[13px] text-secondary">
                  <input
                    type="checkbox"
                    checked={deleteSources}
                    onChange={(event) => setDeleteSources(event.target.checked)}
                    className="size-4 rounded border-strong accent-[var(--accent)]"
                  />
                  <span>Delete source playlists after merging</span>
                </label>
              </div>

              {error && (
                <p role="alert" className="text-[12px] text-danger">
                  {error}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-subtle px-4 py-3">
              <Button type="button" variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={submitting || selectedIds.length < 2}
              >
                <GitMerge size={14} aria-hidden />
                {submitting ? "Merging…" : "Merge playlists"}
              </Button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
