import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { LoadMore } from "../components/load-more";
import { Button, Skeleton } from "../components/ui";
import { VideoRow } from "../components/video-row";
import { channelQuery } from "../lib/channels";
import { uniqueVideos } from "../lib/search";

function ChannelPage() {
  const { id } = Route.useParams();
  const query = useInfiniteQuery(channelQuery(id));
  const header = query.data?.pages[0]?.channel;
  const videos = uniqueVideos(query.data?.pages.flatMap((page) => page.videos) ?? []);

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-[var(--space-page-x)] py-[var(--space-page-y)]">
      {query.isPending && (
        <div aria-label="Loading channel">
          <Skeleton className="size-12 rounded-full" />
          <Skeleton className="mt-4 h-7 w-48" />
          <ul className="mt-6 flex flex-col gap-3">
            {[0, 1, 2, 3].map((row) => (
              <li key={row} className="flex gap-4 py-2">
                <Skeleton className="aspect-video w-40 shrink-0" />
                <div className="flex flex-1 flex-col gap-2 py-1">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {query.isError && (
        <div role="alert" className="text-sm">
          <p className="text-danger">{query.error.message}</p>
          <Button size="sm" variant="secondary" onClick={() => query.refetch()} className="mt-3">
            Try again
          </Button>
        </div>
      )}

      {query.data && header && (
        <>
          <header className="flex items-center gap-4">
            {header.thumbnail ? (
              <img
                src={header.thumbnail}
                alt=""
                width={48}
                height={48}
                className="size-12 rounded-full bg-hover object-cover"
              />
            ) : (
              <div
                aria-hidden
                className="grid size-12 place-items-center rounded-full bg-accent-subtle text-base font-semibold text-primary"
              >
                {header.name.charAt(0)}
              </div>
            )}

            <h1 className="text-2xl font-semibold tracking-[-0.025em] text-primary">
              {header.name}
            </h1>
          </header>

          <section className="mt-6 flex-1">
            <h2 className="text-[13px] font-semibold text-secondary">Videos</h2>

            {videos.length > 0 ? (
              <ul aria-label="Channel videos" className="mt-2 divide-y divide-subtle">
                {videos.map((video) => (
                  <VideoRow key={video.id} video={video} showChannel={false} />
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-secondary">No videos yet</p>
            )}

            <LoadMore
              hasMore={Boolean(query.hasNextPage)}
              loading={query.isFetchingNextPage}
              error={query.isFetchNextPageError ? "Could not load more videos." : null}
              onLoad={() => query.fetchNextPage()}
            />
          </section>
        </>
      )}
    </div>
  );
}

export const Route = createFileRoute("/channel/$id")({ component: ChannelPage });
