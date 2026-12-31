import { Dialog } from "@base-ui/react/dialog";
import { Select } from "@base-ui/react/select";
import {
  ArrowLeft,
  CaretDown,
  Check,
  DownloadSimple,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  commitPlaylistImport,
  detectSourceLabel,
  matchSpotifyTracksBatch,
  parseImportUrl,
  type MatchConfidence,
  type PlaylistSource,
} from "../../lib/library/playlist-import";
import { playlistColors, playlistTone, type Playlist } from "../../lib/library/playlists";
import type { Video } from "../../lib/search/search";
import { Badge, Button, IconButton } from "../ui";

type PreviewRow = {
  key: string;
  video: Video | null;
  sourceLabel?: string;
  confidence: MatchConfidence;
  selected: boolean;
};

type Step = "input" | "matching" | "preview";

const BATCH_SIZE = 3;

export function ImportPlaylistDialog({
  open,
  onOpenChange,
  existingPlaylists,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingPlaylists: Playlist[];
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const abortRef = useRef<AbortController | null>(null);

  const [step, setStep] = useState<Step>("input");
  const [url, setUrl] = useState("");
  const [source, setSource] = useState<PlaylistSource | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Matching progress (Spotify)
  const [matchTotal, setMatchTotal] = useState(0);
  const [matchDone, setMatchDone] = useState(0);
  const [rows, setRows] = useState<PreviewRow[]>([]);

  // Destination settings
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(playlistColors[0]);
  const [targetPlaylistId, setTargetPlaylistId] = useState("");

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      setStep("input");
      setUrl("");
      setSource(null);
      setTruncated(false);
      setParsing(false);
      setCommitting(false);
      setError(null);
      setMatchTotal(0);
      setMatchDone(0);
      setRows([]);
      setMode("new");
      setName("");
      setColor(playlistColors[0]);
      setTargetPlaylistId(existingPlaylists[0]?.id ?? "");
    }
  }, [open, existingPlaylists]);

  const detectedSource = detectSourceLabel(url);
  const matchedRows = rows.filter((r) => r.video !== null);
  const selectedRows = rows.filter((r) => r.video !== null && r.selected);
  const unmatchedCount = rows.filter((r) => r.video === null).length;
  const lowConfidenceCount = rows.filter((r) => r.confidence === "low").length;

  function cancelActiveWork() {
    abortRef.current?.abort();
    abortRef.current = null;
    setParsing(false);
    setStep("input");
  }

  async function handleParse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanUrl = url.trim();
    if (!cleanUrl || parsing) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setParsing(true);
    setError(null);

    try {
      const parsed = await parseImportUrl(cleanUrl, controller.signal);
      if (controller.signal.aborted) return;

      setSource(parsed.source);
      setName(parsed.title.slice(0, 60));
      setTruncated(parsed.truncated);
      setTargetPlaylistId(existingPlaylists[0]?.id ?? "");

      if (parsed.source === "spotify") {
        if (parsed.tracks.length === 0) {
          setError("No importable tracks were found in this Spotify playlist.");
          setParsing(false);
          return;
        }

        setParsing(false);
        setStep("matching");
        setMatchTotal(parsed.tracks.length);
        setMatchDone(0);
        setRows([]);

        const collected: PreviewRow[] = [];
        for (let i = 0; i < parsed.tracks.length; i += BATCH_SIZE) {
          if (controller.signal.aborted) return;
          if (i > 0) {
            await new Promise((resolve) => setTimeout(resolve, 350));
            if (controller.signal.aborted) return;
          }
          const batch = parsed.tracks.slice(i, i + BATCH_SIZE);
          const { results } = await matchSpotifyTracksBatch(batch, controller.signal);
          if (controller.signal.aborted) return;

          results.forEach((res, offset) => {
            const idx = i + offset;
            collected.push({
              key: `${idx}-${res.match?.id ?? "unmatched"}`,
              video: res.match,
              sourceLabel: `${res.track.title}${res.track.artist ? ` — ${res.track.artist}` : ""}`,
              confidence: res.confidence,
              selected: res.match !== null && (res.confidence === "high" || res.confidence === "medium"),
            });
          });

          setMatchDone(Math.min(i + BATCH_SIZE, parsed.tracks.length));
          setRows([...collected]);
        }

        setStep("preview");
      } else {
        if (parsed.videos.length === 0) {
          setError("This playlist has no playable videos.");
          setParsing(false);
          return;
        }

        setRows(
          parsed.videos.map((video, idx) => ({
            key: `${idx}-${video.id}`,
            video,
            confidence: "high",
            selected: true,
          })),
        );
        setParsing(false);
        setStep("preview");
      }
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : "Could not load that playlist.");
      setParsing(false);
      setStep("input");
    }
  }

  function toggleRow(key: string) {
    setRows((prev) =>
      prev.map((row) =>
        row.key === key && row.video ? { ...row, selected: !row.selected } : row,
      ),
    );
  }

  function setAllSelected(selected: boolean) {
    setRows((prev) => prev.map((row) => (row.video ? { ...row, selected } : row)));
  }

  async function handleCommit() {
    const videos = selectedRows
      .map((r) => r.video)
      .filter((v): v is Video => v !== null);
    if (videos.length === 0 || committing) return;

    if (mode === "new" && !name.trim()) {
      setError("Enter a playlist name.");
      return;
    }
    if (mode === "existing" && !targetPlaylistId) {
      setError("Choose an existing playlist.");
      return;
    }

    setCommitting(true);
    setError(null);

    try {
      const result = await commitPlaylistImport({
        mode,
        name: mode === "new" ? name.trim() : undefined,
        color: mode === "new" ? color : undefined,
        targetPlaylistId: mode === "existing" ? targetPlaylistId : undefined,
        videos,
      });

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["playlists"] }),
        queryClient.invalidateQueries({ queryKey: ["playlist", result.playlistId] }),
      ]);

      onOpenChange(false);
      void navigate({ to: "/playlist/$id", params: { id: result.playlistId } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not import playlist. Try again.");
    } finally {
      setCommitting(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/45 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 flex max-h-[min(86dvh,680px)] w-[min(94vw,560px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-subtle bg-elevated text-primary shadow-[var(--shadow-float)] transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0">
          <div className="flex items-center justify-between border-b border-subtle px-4 py-3">
            <div className="flex items-center gap-2">
              {step === "preview" && (
                <IconButton
                  size="sm"
                  onClick={() => {
                    setStep("input");
                    setError(null);
                  }}
                  aria-label="Back"
                >
                  <ArrowLeft size={15} aria-hidden />
                </IconButton>
              )}
              <Dialog.Title className="text-base font-semibold text-primary">
                Import playlist
              </Dialog.Title>
            </div>
            <Dialog.Close
              render={
                <IconButton size="sm" aria-label="Close">
                  <X size={16} aria-hidden />
                </IconButton>
              }
            />
          </div>

          {step === "input" && (
            <form onSubmit={handleParse} className="flex flex-col gap-4 p-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="import-playlist-url" className="text-[13px] font-semibold text-primary">
                    Playlist URL
                  </label>
                  {detectedSource && <Badge variant="accent">{detectedSource}</Badge>}
                </div>

                <input
                  id="import-playlist-url"
                  type="url"
                  value={url}
                  onChange={(event) => {
                    setUrl(event.target.value);
                    setError(null);
                  }}
                  placeholder="https://www.youtube.com/playlist?list=... or Spotify URL"
                  autoFocus
                  autoComplete="off"
                  className="mt-1.5 h-10 w-full rounded-lg border border-strong bg-surface px-3 text-sm text-primary placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />

                <p className="mt-2 text-[12px] leading-5 text-secondary">
                  Supports public or unlisted YouTube &amp; YouTube Music playlists (up to 500
                  videos) and public Spotify playlists (first 100 tracks, matched on YouTube Music).
                </p>
              </div>

              {error && (
                <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[13px] text-danger">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={parsing || url.trim().length === 0}
                >
                  <DownloadSimple size={15} aria-hidden />
                  {parsing ? "Loading playlist…" : "Continue"}
                </Button>
              </div>
            </form>
          )}

          {step === "matching" && (
            <div className="flex flex-col gap-4 p-5">
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-primary">
                    Matching Spotify tracks on YouTube Music…
                  </p>
                  <span className="text-[12px] tabular-nums text-secondary">
                    {matchDone} / {matchTotal}
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-hover">
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-200"
                    style={{
                      width: `${matchTotal > 0 ? Math.round((matchDone / matchTotal) * 100) : 0}%`,
                    }}
                  />
                </div>
                <p className="mt-2 text-[12px] tabular-nums text-secondary">
                  {matchedRows.length} matched
                  {unmatchedCount > 0 ? ` · ${unmatchedCount} unmatched` : ""}
                </p>
              </div>

              <div className="flex justify-end">
                <Button type="button" variant="secondary" size="sm" onClick={cancelActiveWork}>
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {step === "preview" && (
            <>
              <div className="flex flex-col gap-3 border-b border-subtle px-4 py-3">
                {existingPlaylists.length > 0 && (
                  <div className="flex items-center gap-1.5" role="group" aria-label="Import destination">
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
                      onClick={() => {
                        setMode("existing");
                        if (!targetPlaylistId && existingPlaylists[0]) {
                          setTargetPlaylistId(existingPlaylists[0].id);
                        }
                      }}
                      className={`h-7 rounded-md px-2.5 text-[12px] font-semibold transition-colors duration-150 ${
                        mode === "existing"
                          ? "bg-active text-primary"
                          : "text-secondary hover:bg-hover hover:text-primary"
                      }`}
                    >
                      Add to existing
                    </button>
                  </div>
                )}

                {mode === "new" ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="text"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="Playlist name"
                      maxLength={60}
                      aria-label="Playlist name"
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
                    items={existingPlaylists.map((pl) => ({
                      value: pl.id,
                      label: `${pl.name} (${pl.itemCount} ${pl.itemCount === 1 ? "video" : "videos"})`,
                    }))}
                    value={targetPlaylistId || null}
                    onValueChange={(next) => {
                      if (next !== null) setTargetPlaylistId(next);
                    }}
                  >
                    <Select.Trigger
                      aria-label="Choose existing playlist"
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
                            {existingPlaylists.map((pl) => (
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

                {truncated && (
                  <p className="text-[12px] text-secondary">
                    {source === "spotify"
                      ? "Spotify public embeds cap at 100 tracks; showing the first 100."
                      : "This playlist has more than 500 videos; showing the first 500."}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-secondary">
                  <span className="tabular-nums">
                    {selectedRows.length} of {matchedRows.length} selected
                    {lowConfidenceCount > 0 ? ` · ${lowConfidenceCount} low confidence` : ""}
                    {unmatchedCount > 0 ? ` · ${unmatchedCount} unmatched` : ""}
                  </span>
                  {matchedRows.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setAllSelected(selectedRows.length < matchedRows.length)}
                      className="font-semibold text-primary hover:underline"
                    >
                      {selectedRows.length < matchedRows.length ? "Select all" : "Deselect all"}
                    </button>
                  )}
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-2">
                <ul className="flex flex-col gap-0.5">
                  {rows.map((row) => {
                    if (!row.video) {
                      return (
                        <li
                          key={row.key}
                          className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 opacity-60"
                        >
                          <WarningCircle size={15} className="shrink-0 text-muted" aria-hidden />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] text-secondary">{row.sourceLabel}</p>
                            <p className="text-[11px] text-muted">No match found</p>
                          </div>
                        </li>
                      );
                    }

                    return (
                      <li key={row.key}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={row.selected}
                          onClick={() => toggleRow(row.key)}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          <span
                            aria-hidden
                            className={`grid size-4 shrink-0 place-items-center rounded border transition-colors duration-150 ${
                              row.selected
                                ? "border-accent bg-accent text-accent-fg"
                                : "border-strong bg-surface"
                            }`}
                          >
                            {row.selected && <Check size={11} weight="bold" />}
                          </span>

                          {row.video.thumbnail && (
                            <img
                              src={row.video.thumbnail}
                              alt=""
                              width={56}
                              height={32}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="aspect-video w-14 shrink-0 rounded bg-hover object-cover"
                            />
                          )}

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-semibold text-primary">
                              {row.video.title}
                            </p>
                            <p className="truncate text-[11px] text-secondary">
                              {row.video.channel}
                              {row.video.duration ? ` · ${row.video.duration}` : ""}
                            </p>
                            {row.confidence === "low" && row.sourceLabel && (
                              <p className="truncate text-[11px] text-muted">
                                Spotify: {row.sourceLabel}
                              </p>
                            )}
                          </div>

                          {row.confidence === "low" && (
                            <Badge variant="neutral" className="shrink-0">
                              Check match
                            </Badge>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {error && (
                <p role="alert" className="border-t border-subtle px-4 py-2 text-[12px] text-danger">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-subtle px-4 py-3">
                <Button type="button" variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={committing || selectedRows.length === 0}
                  onClick={handleCommit}
                >
                  {committing
                    ? "Importing…"
                    : `Import ${selectedRows.length} ${selectedRows.length === 1 ? "video" : "videos"}`}
                </Button>
              </div>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
