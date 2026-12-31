import { AlertDialog } from "@base-ui/react/alert-dialog";
import { X } from "@phosphor-icons/react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "../components/layout/page-header";
import { Button, IconButton, Skeleton, buttonClassName } from "../components/ui";
import { DurationBadge } from "../components/video/duration-badge";
import { clearHistory, deleteHistoryItem, historyQuery, historyToVideo } from "../lib/library/history";
import { usePlayerSession } from "../lib/player/player-session";
import { useSession } from "../lib/auth/session";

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
  const { play } = usePlayerSession();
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
      setClearError(cause instanceof Error ? cause.message : "Could not clear history.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[1440px] flex-col px-[var(--space-page-x)] py-[var(--space-page-y)]">
      <PageHeader
        title="History"
        actions={
          session && items.length > 0 ? (
            <AlertDialog.Root
              open={confirmOpen}
              onOpenChange={(next) => {
                setConfirmOpen(next);
                if (!next) setClearError(null);
              }}
            >
              <AlertDialog.Trigger
                disabled={busy !== null}
                render={
                  <Button size="sm" variant="secondary">
                    Clear history
                  </Button>
                }
              />
              <AlertDialog.Portal>
                <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/45 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
                <AlertDialog.Popup
                  className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 border border-subtle bg-elevated p-6 shadow-[var(--shadow-float)] transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0"
                  style={{ borderRadius: "var(--radius-card)" }}
                >
                  <AlertDialog.Title className="text-lg font-semibold text-primary">
                    Clear watch history?
                  </AlertDialog.Title>
                  <AlertDialog.Description className="mt-2 text-sm text-secondary">
                    Every video leaves your history. This cannot be undone.
                  </AlertDialog.Description>
                  {clearError && (
                    <p role="alert" className="mt-3 text-[13px] text-danger">
                      {clearError}
                    </p>
                  )}
                  <div className="mt-6 flex justify-end gap-2">
                    <AlertDialog.Close render={<Button variant="secondary">Cancel</Button>} />
                    <Button variant="danger" onClick={clear} disabled={busy === "clear"}>
                      Clear history
                    </Button>
                  </div>
                </AlertDialog.Popup>
              </AlertDialog.Portal>
            </AlertDialog.Root>
          ) : undefined
        }
      />

      {!session && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div
            className="max-w-[38ch] border border-subtle bg-surface p-6"
            style={{ borderRadius: "var(--radius-card)" }}
          >
            <h2 className="text-base font-semibold text-primary">Sign in to keep history</h2>
            <Link
              to="/sign-in"
              className={buttonClassName({ variant: "primary", className: "mt-4" })}
            >
              Sign in
            </Link>
          </div>
        </div>
      )}

      {session && history.isPending && (
        <ul aria-label="Loading history" className="mt-6 flex flex-col gap-3">
          {[0, 1, 2].map((row) => (
            <li key={row} className="flex gap-4 py-2">
              <Skeleton className="aspect-video w-40 shrink-0" />
              <div className="flex flex-1 flex-col gap-2 py-1">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </li>
          ))}
        </ul>
      )}

      {session && history.isError && (
        <div role="alert" className="mt-6 text-sm">
          <p className="text-danger">{history.error.message}</p>
          <Button size="sm" variant="secondary" onClick={() => history.refetch()} className="mt-3">
            Try again
          </Button>
        </div>
      )}

      {session && history.isSuccess && items.length === 0 && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="max-w-[38ch] text-center">
            <h2 className="text-base font-semibold text-primary">No watch history yet</h2>
            <p className="mt-2 text-sm text-secondary">
              Videos you watch show up here.
            </p>
          </div>
        </div>
      )}

      {session && items.length > 0 && (
        <div className="mt-6 flex-1">
          <ul aria-label="Watch history" className="divide-y divide-subtle">
            {items.map((item) => {
              const finished =
                item.durationSeconds > 0 && item.positionSeconds >= item.durationSeconds - 10;
              const pct =
                item.durationSeconds > 0
                  ? Math.min(100, Math.round((item.positionSeconds / item.durationSeconds) * 100))
                  : 0;

              return (
                <li key={item.videoId} className="py-[var(--space-row-y)]">
                  <div className="-mx-2 flex items-center gap-3 rounded-lg p-2 transition-colors duration-150 hover:bg-hover">
                    <button
                      type="button"
                      onClick={() =>
                        play(historyToVideo(item), finished ? 0 : item.positionSeconds)
                      }
                      aria-label={`${finished ? "Play" : "Resume"} ${item.title}`}
                      className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-hover sm:w-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      {item.thumbnail && (
                        <img
                          src={item.thumbnail}
                          alt=""
                          width={160}
                          height={90}
                          loading="lazy"
                          className="size-full object-cover"
                        />
                      )}
                      <DurationBadge
                        duration={
                          item.duration ?? (item.durationSeconds > 0 ? clock(item.durationSeconds) : null)
                        }
                        size="sm"
                        className={item.durationSeconds > 0 ? "bottom-2" : ""}
                      />
                      {item.durationSeconds > 0 && (
                        <span className="absolute inset-x-0 bottom-0 h-1 bg-black/40">
                          <span
                            className="block h-full bg-accent"
                            style={{ width: `${pct}%` }}
                          />
                        </span>
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() =>
                          play(historyToVideo(item), finished ? 0 : item.positionSeconds)
                        }
                        className="line-clamp-1 text-left text-sm font-semibold leading-snug text-primary hover:underline sm:line-clamp-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        {item.title}
                      </button>
                      <p className="mt-0.5 truncate text-[13px] text-secondary">{item.channel}</p>
                      {item.durationSeconds > 0 && (
                        <p className="mt-1 text-[12px] tabular-nums text-muted">
                          {clock(item.positionSeconds)} of {clock(item.durationSeconds)}
                        </p>
                      )}
                    </div>

                    <IconButton
                      size="md"
                      onClick={() => remove(item.videoId, item.title)}
                      disabled={busy === item.videoId}
                      aria-label={`Remove ${item.title} from history`}
                    >
                      <X size={16} aria-hidden />
                    </IconButton>
                  </div>
                </li>
              );
            })}
          </ul>

          {history.hasNextPage && (
            <Button
              variant="secondary"
              onClick={() => history.fetchNextPage()}
              disabled={history.isFetchingNextPage}
              className="mt-6"
            >
              {history.isFetchingNextPage ? "Loading…" : "Load more"}
            </Button>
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
