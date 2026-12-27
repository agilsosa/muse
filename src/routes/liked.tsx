import { X } from "@phosphor-icons/react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "../components/page-header";
import { Button, IconButton, Skeleton, buttonClassName } from "../components/ui";
import { likedVideosQuery, toVideo, unlikeVideo } from "../lib/likes";
import { usePlayer } from "../lib/player";
import { useSession } from "../lib/session";

function LikedPage() {
  const { data: session } = useSession();
  const { play } = usePlayer();
  const queryClient = useQueryClient();
  const likes = useInfiniteQuery({ ...likedVideosQuery(), enabled: Boolean(session) });
  const items = likes.data?.pages.flatMap((page) => page.likes) ?? [];
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(videoId: string, title: string) {
    setBusy(videoId);
    setError(null);

    try {
      await unlikeVideo(videoId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["liked-videos"] }),
        queryClient.invalidateQueries({ queryKey: ["likes"] }),
      ]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not remove ${title}.`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[1440px] flex-col px-[var(--space-page-x)] py-[var(--space-page-y)]">
      <PageHeader
        eyebrow="Saved favorites"
        title="Liked videos"
        subtitle={
          session && items.length > 0
            ? `${items.length} video${items.length === 1 ? "" : "s"} in your liked collection.`
            : "Videos you hearted across Muse."
        }
      />

      {!session && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div
            className="max-w-[38ch] border border-subtle bg-surface p-6"
            style={{ borderRadius: "var(--radius-card)" }}
          >
            <h2 className="text-base font-semibold text-primary">Sign in to keep likes</h2>
            <p className="mt-2 text-sm leading-6 text-secondary">
              Likes live in muse with your account. Browse and watch without one.
            </p>
            <Link
              to="/sign-in"
              className={buttonClassName({ variant: "primary", className: "mt-4" })}
            >
              Sign in
            </Link>
          </div>
        </div>
      )}

      {session && likes.isPending && (
        <ul aria-label="Loading liked videos" className="mt-6 flex flex-col gap-3">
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

      {session && likes.isError && (
        <div role="alert" className="mt-6 text-sm">
          <p className="text-danger">{likes.error.message}</p>
          <Button size="sm" variant="secondary" onClick={() => likes.refetch()} className="mt-3">
            Try again
          </Button>
        </div>
      )}

      {session && likes.isSuccess && items.length === 0 && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="max-w-[38ch] text-center">
            <h2 className="text-base font-semibold text-primary">No likes yet</h2>
            <p className="mt-2 text-sm text-secondary">
              Use the heart while watching a video. Liked videos show up here.
            </p>
          </div>
        </div>
      )}

      {session && items.length > 0 && (
        <div className="mt-6 flex-1">
          <ul aria-label="Liked videos" className="divide-y divide-subtle">
            {items.map((item) => (
              <li key={item.videoId} className="py-[var(--space-row-y)]">
                <div className="-mx-2 flex items-center gap-3 rounded-lg p-2 transition-colors duration-150 hover:bg-hover">
                  <button
                    type="button"
                    onClick={() => play(toVideo(item))}
                    aria-label={`Play ${item.title}`}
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
                    {item.duration && (
                      <span className="absolute bottom-1 right-1 rounded bg-player/85 px-1 py-0.5 text-[10px] font-semibold tabular-nums text-player-fg">
                        {item.duration}
                      </span>
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => play(toVideo(item))}
                      className="line-clamp-2 text-left text-sm font-semibold leading-snug text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      {item.title}
                    </button>
                    <p className="mt-1 truncate text-[13px] text-secondary">{item.channel}</p>
                  </div>

                  <IconButton
                    size="md"
                    onClick={() => remove(item.videoId, item.title)}
                    disabled={busy === item.videoId}
                    aria-label={`Remove ${item.title} from likes`}
                  >
                    <X size={16} aria-hidden />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>

          {likes.hasNextPage && (
            <Button
              variant="secondary"
              onClick={() => likes.fetchNextPage()}
              disabled={likes.isFetchingNextPage}
              className="mt-6"
            >
              {likes.isFetchingNextPage ? "Loading…" : "Load more"}
            </Button>
          )}

          {likes.isFetchNextPageError && (
            <p role="alert" className="mt-3 text-[13px] text-danger">
              Could not load more liked videos.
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

export const Route = createFileRoute("/liked")({ component: LikedPage });
