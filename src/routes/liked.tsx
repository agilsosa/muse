import { X } from "@phosphor-icons/react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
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
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-6 py-8 sm:px-10 sm:py-10">
      <h1 className="font-serif text-4xl italic leading-tight">Liked</h1>

      {!session && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="max-w-[38ch]">
            <h2 className="text-base font-semibold">Sign in to keep likes</h2>
            <p className="mt-2 text-ink-soft">
              Likes live in muse with your account. Browse and watch without one.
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

      {session && likes.isPending && (
        <ul aria-label="Loading liked videos" className="mt-8 motion-safe:animate-pulse">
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

      {session && likes.isError && (
        <div role="alert" className="mt-8 text-sm">
          <p className="text-danger">{likes.error.message}</p>
          <button
            type="button"
            onClick={() => likes.refetch()}
            className="mt-3 rounded-lg border border-line px-3 py-1.5 font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Try again
          </button>
        </div>
      )}

      {session && likes.isSuccess && items.length === 0 && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="max-w-[38ch]">
            <h2 className="text-base font-semibold">No likes yet</h2>
            <p className="mt-2 text-ink-soft">
              Use the heart in the dock while a video plays. Liked videos show up here.
            </p>
          </div>
        </div>
      )}

      {session && items.length > 0 && (
        <div className="mt-8 flex-1">
          <ul aria-label="Liked videos" className="divide-y divide-line">
            {items.map((item) => (
              <li key={item.videoId} className="py-2">
                <div className="relative -mx-2 flex cursor-pointer items-center gap-3 rounded-lg p-2 transition-colors duration-150 hover:bg-ink/[0.04]">
                  <button
                    type="button"
                    onClick={() => play(toVideo(item))}
                    aria-label={`Play ${item.title}`}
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
                    <span className="line-clamp-2 block text-sm font-semibold">{item.title}</span>
                    <span className="mt-1 block truncate text-[13px] text-ink-soft">
                      {item.channel}
                      {item.duration && <span> · {item.duration}</span>}
                    </span>
                  </span>

                  <button
                    type="button"
                    onClick={() => remove(item.videoId, item.title)}
                    disabled={busy === item.videoId}
                    aria-label={`Remove ${item.title} from likes`}
                    className="relative z-10 grid size-8 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    <X size={16} aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          {likes.hasNextPage && (
            <button
              type="button"
              onClick={() => likes.fetchNextPage()}
              disabled={likes.isFetchingNextPage}
              className="mt-6 h-9 rounded-lg border border-line px-4 text-sm font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {likes.isFetchingNextPage ? "Loading…" : "Load more"}
            </button>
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
