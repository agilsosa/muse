import { MagnifyingGlass } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { fetchSearch, type SearchFilters, type Video } from "../../lib/search/search";
import { DurationBadge } from "../video/duration-badge";

const defaultFilters: SearchFilters = {
  type: "all",
  date: "any",
  duration: "any",
  sort: "relevance",
  features: [],
};

export function RoomVideoPicker({
  onPick,
  currentVideoId,
  defaultOpen = false,
  idPrefix = "room-video",
  openLabel,
  placeholder = "Search YouTube for a video",
  hint,
}: {
  onPick: (video: Video) => void;
  currentVideoId?: string;
  defaultOpen?: boolean;
  idPrefix?: string;
  openLabel?: string;
  placeholder?: string;
  hint?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const id = setTimeout(() => setDebounced(term.trim()), 300);
    return () => clearTimeout(id);
  }, [term]);

  const results = useQuery({
    queryKey: ["room-search", debounced],
    queryFn: ({ signal }) => fetchSearch(debounced, 0, defaultFilters, signal),
    enabled: open && debounced.length > 0,
    staleTime: 2 * 60_000,
    retry: false,
  });

  const videos = results.data?.videos ?? [];

  return (
    <section className="rounded-xl border border-line">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 rounded-xl px-4 py-3 text-left text-sm font-semibold transition-colors duration-150 hover:bg-ink/[0.03] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
      >
        <MagnifyingGlass size={16} aria-hidden />
        {openLabel ?? (currentVideoId ? "Change video" : "Pick a video")}
      </button>

      {open && (
        <div className="border-t border-line p-4">
          <label htmlFor={`${idPrefix}-search`} className="sr-only">
            {placeholder}
          </label>
          <input
            id={`${idPrefix}-search`}
            type="search"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder={placeholder}
            autoComplete="off"
            className="h-10 w-full rounded-lg border border-line bg-transparent px-3 text-sm transition-colors duration-150 placeholder:text-ink-soft/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          />

          {debounced.length === 0 && (
            <p className="mt-3 text-[13px] text-ink-soft">
              {hint ?? "Search for something to watch together. Only you and the room see the picker."}
            </p>
          )}

          {results.isPending && debounced.length > 0 && (
            <ul aria-label="Searching videos" className="mt-3 flex flex-col gap-3 motion-safe:animate-pulse">
              {[0, 1, 2].map((row) => (
                <li key={row} className="flex items-center gap-3">
                  <div className="aspect-video w-24 shrink-0 rounded-lg bg-line" />
                  <div className="min-w-0 flex-1">
                    <div className="h-4 w-3/4 rounded bg-line" />
                    <div className="mt-2 h-3 w-1/2 rounded bg-line" />
                  </div>
                </li>
              ))}
            </ul>
          )}

          {results.isError && (
            <div role="alert" className="mt-3 text-sm">
              <p className="text-danger">{results.error.message}</p>
              <button
                type="button"
                onClick={() => results.refetch()}
                className="mt-2 rounded-lg border border-line px-3 py-1.5 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Try again
              </button>
            </div>
          )}

          {results.isSuccess && videos.length === 0 && (
            <p className="mt-3 text-[13px] text-ink-soft">No videos found. Try another search.</p>
          )}

          {videos.length > 0 && (
            <ul aria-label="Search results" className="mt-3 flex max-h-80 flex-col gap-1 overflow-y-auto">
              {videos.slice(0, 10).map((video) => (
                <li key={video.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onPick(video);
                      setOpen(false);
                      setTerm("");
                      setDebounced("");
                    }}
                    className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors duration-150 hover:bg-ink/[0.04] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
                  >
                    <span className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-[var(--radius-thumb)] bg-line">
                      {video.thumbnail && (
                        <img
                          src={video.thumbnail}
                          alt=""
                          width={96}
                          height={54}
                          loading="lazy"
                          className="size-full object-cover"
                        />
                      )}
                      <DurationBadge duration={video.duration} size="sm" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block text-sm font-semibold">{video.title}</span>
                      <span className="mt-1 block truncate text-[12px] text-ink-soft">
                        {video.channel}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
