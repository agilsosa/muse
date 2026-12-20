import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { LoadMore } from "../components/load-more";
import { VideoRow } from "../components/video-row";
import { channelQuery } from "../lib/channels";
import { uniqueVideos } from "../lib/search";

function ChannelPage() {
  const { id } = Route.useParams();
  const query = useInfiniteQuery(channelQuery(id));
  const header = query.data?.pages[0]?.channel;
  const videos = uniqueVideos(query.data?.pages.flatMap((page) => page.videos) ?? []);

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-6 py-8 sm:px-10 sm:py-10">
      {query.isPending && (
        <div aria-label="Loading channel" className="motion-safe:animate-pulse">
          <div className="size-12 rounded-full bg-line" />
          <div className="mt-4 h-7 w-48 rounded bg-line" />
          <ul className="mt-8">
            {[0, 1, 2, 3].map((row) => (
              <li key={row} className="flex gap-4 py-4">
                <div className="aspect-video w-40 shrink-0 rounded-lg bg-line" />
                <div className="flex flex-1 flex-col gap-2 py-1">
                  <div className="h-4 w-3/4 rounded bg-line" />
                  <div className="h-3 w-1/3 rounded bg-line" />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {query.isError && (
        <div role="alert" className="text-sm">
          <p className="text-danger">{query.error.message}</p>
          <button
            type="button"
            onClick={() => query.refetch()}
            className="mt-3 rounded-lg border border-line px-3 py-1.5 font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Try again
          </button>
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
                className="size-12 rounded-full bg-line object-cover"
              />
            ) : (
              <div
                aria-hidden
                className="grid size-12 place-items-center rounded-full bg-frame text-base font-semibold"
              >
                {header.name.charAt(0)}
              </div>
            )}

            <h1 className="font-serif text-4xl italic leading-tight">{header.name}</h1>
          </header>

          <section className="mt-8 flex-1">
            <h2 className="text-[12px] font-semibold text-ink-soft">Videos</h2>

            {videos.length > 0 ? (
              <ul aria-label="Channel videos" className="divide-y divide-line">
                {videos.map((video) => (
                  <VideoRow key={video.id} video={video} showChannel={false} />
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-ink-soft">No videos yet</p>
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
