import { AlertDialog } from "@base-ui/react/alert-dialog";
import { X } from "@phosphor-icons/react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { clearHistory, deleteHistoryItem, historyQuery, historyToVideo } from "../lib/history";
import { usePlayer } from "../lib/player";
import { useSession } from "../lib/session";

function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
    : `${minutes}:${String(rest).padStart(2, "0")}`;
}

function HistoryPage() {
  const { data: session } = useSession();
  const { play } = usePlayer();
  const queryClient = useQueryClient();
  const history = useInfiniteQuery({ ...historyQuery(), enabled: Boolean(session) });
  const items = history.data?.pages.flatMap((page) => page.items) ?? [];
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clearError, setClearError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function remove(videoId: string, title: string) {
    setBusy(videoId);
    setError(null);

    try {
      await deleteHistoryItem(videoId, queryClient);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not remove ${title}.`);
    } finally {
      setBusy(null);
    }
  }

  async function clear() {
    setBusy("clear");
    setClearError(null);

    try {
      await clearHistory(queryClient);
      setConfirmOpen(false);
    } catch (cause) {
      // Keep the dialog open: the alert renders inside it, so it is announced.
      setClearError(cause instanceof Error ? cause.message : "Could not clear history.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-6 py-8 sm:px-10 sm:py-10">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-serif text-4xl italic leading-tight">History</h1>

        {session && items.length > 0 && (
          <AlertDialog.Root
            open={confirmOpen}
            onOpenChange={(next) => {
              setConfirmOpen(next);
              if (!next) setClearError(null);
            }}
          >
            <AlertDialog.Trigger
              disabled={busy !== null}
              className="h-9 shrink-0 rounded-lg border border-line px-4 text-sm font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Clear history
            </AlertDialog.Trigger>
            <AlertDialog.Portal>
              <AlertDialog.Backdrop className="fixed inset-0 bg-black/40 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
              <AlertDialog.Popup className="fixed left-1/2 top-1/2 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-panel p-6 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0">
                <AlertDialog.Title className="font-serif text-2xl italic">
                  Clear watch history?
                </AlertDialog.Title>
                <AlertDialog.Description className="mt-2 text-ink-soft">
                  Every video leaves your history. This cannot be undone.
                </AlertDialog.Description>
                {clearError && (
                  <p role="alert" className="mt-3 text-[13px] text-danger">
                    {clearError}
                  </p>
                )}
                <div className="mt-6 flex justify-end gap-2">
                  <AlertDialog.Close className="h-9 rounded-lg border border-line px-4 text-sm font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
                    Cancel
                  </AlertDialog.Close>
                  <button
                    type="button"
                    onClick={clear}
                    disabled={busy === "clear"}
                    className="h-9 rounded-lg bg-danger px-4 text-sm font-semibold text-panel transition-[filter] duration-150 hover:brightness-110 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
                  >
                    Clear history
                  </button>
                </div>
              </AlertDialog.Popup>
            </AlertDialog.Portal>
          </AlertDialog.Root>
        )}
      </div>

      {!session && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="max-w-[38ch]">
            <h2 className="text-base font-semibold">Sign in to keep history</h2>
            <p className="mt-2 text-ink-soft">
              History lives in muse with your account. Browse and watch without one.
            </p>
            <Link
              to="/sign-in"
              className="mt-4 inline-flex h-9 items-center rounded-lg bg-frame px-4 text-sm font-semibold transition-[filter] duration-150 hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Sign in
            </Link>
          </div>
        </div>
      )}

      {session && history.isPending && (
        <ul aria-label="Loading history" className="mt-8 motion-safe:animate-pulse">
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

      {session && history.isError && (
        <div role="alert" className="mt-8 text-sm">
          <p className="text-danger">{history.error.message}</p>
          <button
            type="button"
            onClick={() => history.refetch()}
            className="mt-3 rounded-lg border border-line px-3 py-1.5 font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Try again
          </button>
        </div>
      )}

      {session && history.isSuccess && items.length === 0 && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="max-w-[38ch]">
            <h2 className="text-base font-semibold">No watch history yet</h2>
            <p className="mt-2 text-ink-soft">
              Videos you watch show up here, so you can pick up where you stopped.
            </p>
          </div>
        </div>
      )}

      {session && items.length > 0 && (
        <div className="mt-8 flex-1">
          <ul aria-label="Watch history" className="divide-y divide-line">
            {items.map((item) => {
              const finished = item.durationSeconds > 0 && item.positionSeconds >= item.durationSeconds - 10;

              return (
                <li key={item.videoId} className="py-2">
                  <div className="relative -mx-2 flex cursor-pointer items-center gap-3 rounded-lg p-2 transition-colors duration-150 hover:bg-ink/[0.04]">
                    <button
                      type="button"
                      onClick={() => play(historyToVideo(item), finished ? 0 : item.positionSeconds)}
                      aria-label={`${finished ? "Play" : "Resume"} ${item.title}`}
                      className="absolute inset-0 cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                    />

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
                      <span className="block aspect-video w-28 shrink-0 rounded-lg bg-line sm:w-40" />
                    )}
                    <span className="min-w-0 flex-1 self-center">
                      <span className="line-clamp-1 block text-sm font-semibold leading-5 sm:line-clamp-2">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block truncate text-[13px] leading-4 text-ink-soft">
                        {item.channel}
                      </span>
                      {item.durationSeconds > 0 && (
                        <span className="mt-1.5 flex items-center gap-2">
                          <progress
                            aria-label={`Watch progress for ${item.title}`}
                            value={item.positionSeconds}
                            max={item.durationSeconds}
                            className="h-1 min-w-0 flex-1 accent-ink"
                          />
                          <span className="shrink-0 text-[12px] leading-4 tabular-nums text-ink-soft">
                            {clock(item.positionSeconds)} of {clock(item.durationSeconds)}
                          </span>
                        </span>
                      )}
                    </span>

                    <button
                      type="button"
                      onClick={() => remove(item.videoId, item.title)}
                      disabled={busy === item.videoId}
                      aria-label={`Remove ${item.title} from history`}
                      className="relative z-10 grid size-8 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                    >
                      <X size={16} aria-hidden />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {history.hasNextPage && (
            <button
              type="button"
              onClick={() => history.fetchNextPage()}
              disabled={history.isFetchingNextPage}
              className="mt-6 h-9 rounded-lg border border-line px-4 text-sm font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {history.isFetchingNextPage ? "Loading…" : "Load more"}
            </button>
          )}

          {history.isFetchNextPageError && (
            <p role="alert" className="mt-3 text-[13px] text-danger">
              Could not load more history.
            </p>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export const Route = createFileRoute("/history")({ component: HistoryPage });
