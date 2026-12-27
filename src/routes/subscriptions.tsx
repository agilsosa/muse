import { Dialog } from "@base-ui/react/dialog";
import {
  ArrowsClockwise,
  Check,
  Plus,
  SlidersHorizontal,
  X,
} from "@phosphor-icons/react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ChannelAvatar } from "../components/channel-avatar";
import { LoadMore } from "../components/load-more";
import { PageHeader } from "../components/page-header";
import { SubscribeButton } from "../components/subscribe-button";
import { Button, IconButton, Skeleton, buttonClassName } from "../components/ui";
import { usePlayerSession } from "../lib/player-session";
import { usePreferences, type CardStyle } from "../lib/preferences";
import { useRoomSession } from "../lib/room-session";
import { useSession } from "../lib/session";
import {
  subscriptionFeedQuery,
  subscriptionsQuery,
  type FeedVideo,
} from "../lib/subscriptions";

function FeedCard({ video, cardStyle }: { video: FeedVideo; cardStyle: CardStyle }) {
  const { play, inRoom } = usePlayerSession();
  const { room, status, sendQueueAdd } = useRoomSession();
  const [queued, setQueued] = useState(false);

  const canQueueToRoom = Boolean(inRoom && room && !room.you.guest && status === "connected");

  function handleQueue() {
    if (sendQueueAdd(video)) {
      setQueued(true);
      setTimeout(() => setQueued(false), 1800);
    }
  }

  const wrapperClass =
    cardStyle === "framed"
      ? "group flex flex-col border border-subtle bg-surface/75 p-2.5 transition-colors duration-200 hover:border-strong hover:bg-surface"
      : cardStyle === "elevated"
        ? "group flex flex-col border border-subtle bg-surface/90 p-2 ring-4 ring-black/10 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-strong motion-reduce:hover:translate-y-0"
        : "group flex flex-col";

  return (
    <li
      className={wrapperClass}
      style={cardStyle !== "borderless" ? { borderRadius: "var(--radius-card)" } : undefined}
    >
      <div className="relative">
        <button
          type="button"
          onClick={() => play(video)}
          aria-label={`Play ${video.title}`}
          className="block w-full overflow-hidden bg-hover text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          style={{ borderRadius: "var(--radius-thumb)" }}
        >
          <div className="relative aspect-video w-full overflow-hidden">
            {video.thumbnail && (
              <img
                src={video.thumbnail}
                alt=""
                width={360}
                height={202}
                loading="lazy"
                className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.02] motion-reduce:transition-none"
              />
            )}
            {video.duration && (
              <span className="absolute bottom-1.5 right-1.5 rounded bg-player/85 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-player-fg">
                {video.duration}
              </span>
            )}
          </div>
        </button>

        {canQueueToRoom && (
          <button
            type="button"
            onClick={handleQueue}
            aria-label={`Add ${video.title} to room queue`}
            className={`absolute right-2 top-2 inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold shadow-sm transition-opacity duration-150 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              queued
                ? "bg-accent text-accent-fg opacity-100"
                : "bg-player/85 text-player-fg opacity-0 group-hover:opacity-100"
            }`}
          >
            {queued ? <Check size={12} weight="bold" aria-hidden /> : <Plus size={12} aria-hidden />}
            {queued ? "Queued" : "Queue"}
          </button>
        )}
      </div>

      <div className="mt-2.5 flex items-start gap-2.5 px-0.5">
        {video.channelId ? (
          <Link
            to="/channel/$id"
            params={{ id: video.channelId }}
            aria-label={video.channel}
            className="mt-0.5 shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <ChannelAvatar name={video.channel} src={video.channelThumbnail} size="xs" />
          </Link>
        ) : (
          <ChannelAvatar name={video.channel} src={video.channelThumbnail} size="xs" className="mt-0.5" />
        )}

        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => play(video)}
            className="line-clamp-2 text-left text-[13px] font-semibold leading-snug text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {video.title}
          </button>

          <p className="mt-0.5 truncate text-[12px] text-secondary">
            {video.channelId ? (
              <Link
                to="/channel/$id"
                params={{ id: video.channelId }}
                className="transition-colors duration-150 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {video.channel}
              </Link>
            ) : (
              video.channel
            )}
            {video.publishedText && (
              <span className="tabular-nums text-muted"> · {video.publishedText}</span>
            )}
          </p>
        </div>
      </div>
    </li>
  );
}

function SubscriptionsPage() {
  const { data: session } = useSession();
  const { preferences } = usePreferences();
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [manageOpen, setManageOpen] = useState(false);

  const subs = useQuery({
    ...subscriptionsQuery(),
    enabled: Boolean(session),
  });

  const subscribedList = subs.data?.subscriptions ?? [];
  const activeChannel =
    selectedChannelId && subscribedList.some((c) => c.channelId === selectedChannelId)
      ? subscribedList.find((c) => c.channelId === selectedChannelId) ?? null
      : null;

  const feed = useInfiniteQuery({
    ...subscriptionFeedQuery(activeChannel?.channelId ?? null),
    enabled: Boolean(session && subscribedList.length > 0),
  });

  const videos = (() => {
    const seen = new Set<string>();
    const list: FeedVideo[] = [];
    for (const page of feed.data?.pages ?? []) {
      for (const item of page.videos) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        list.push(item);
      }
    }
    return list;
  })();

  const partialFailureCount = feed.data?.pages[0]?.partialFailureCount ?? 0;
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !feed.hasNextPage || feed.isFetchingNextPage || feed.isFetchNextPageError) return;

    const scrollRoot = el.closest("main");
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void feed.fetchNextPage();
        }
      },
      { root: scrollRoot, rootMargin: "500px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [feed.hasNextPage, feed.isFetchingNextPage, feed.isFetchNextPageError, feed.fetchNextPage]);

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[1440px] flex-col px-[var(--space-page-x)] py-[var(--space-page-y)]">
      <PageHeader
        eyebrow="Chronological feed"
        title="Subscriptions"
        subtitle={
          session && subscribedList.length > 0
            ? `${subscribedList.length} ${subscribedList.length === 1 ? "channel" : "channels"} followed`
            : "Latest uploads from channels you follow, without algorithmic noise."
        }
        actions={
          session && subscribedList.length > 0 ? (
            <>
              <Button size="sm" variant="secondary" onClick={() => setManageOpen(true)}>
                <SlidersHorizontal size={14} aria-hidden />
                Manage
              </Button>
              <IconButton
                size="md"
                variant="secondary"
                onClick={() => feed.refetch()}
                disabled={feed.isFetching}
                aria-label="Refresh subscription feed"
                title="Refresh feed"
              >
                <ArrowsClockwise
                  size={16}
                  className={feed.isFetching ? "animate-spin" : ""}
                  aria-hidden
                />
              </IconButton>
            </>
          ) : undefined
        }
      />

      {!session && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="max-w-[38ch] rounded-xl border border-subtle bg-surface p-6">
            <h2 className="text-base font-semibold text-primary">
              Sign in to follow channels
            </h2>
            <p className="mt-2 text-sm leading-6 text-secondary">
              Your subscriptions live in muse and give you a clean chronological feed of new
              uploads from channels you follow.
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

      {session && subs.isPending && (
        <div className="mt-6" aria-label="Loading subscriptions">
          <div className="flex gap-2">
            {[0, 1, 2, 3].map((idx) => (
              <Skeleton key={idx} className="h-8 w-28 rounded-lg" />
            ))}
          </div>
          <ul className="mt-6 grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <li key={idx}>
                <Skeleton className="aspect-video w-full rounded-xl" />
                <Skeleton className="mt-2.5 h-4 w-5/6" />
                <Skeleton className="mt-1.5 h-3 w-1/2" />
              </li>
            ))}
          </ul>
        </div>
      )}

      {session && subs.isError && (
        <div role="alert" className="mt-6 rounded-xl border border-subtle bg-surface p-6 text-sm">
          <p className="text-danger">{subs.error.message}</p>
          <Button size="sm" variant="secondary" onClick={() => subs.refetch()} className="mt-3">
            Try again
          </Button>
        </div>
      )}

      {session && subs.isSuccess && subscribedList.length === 0 && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="max-w-[40ch] rounded-xl border border-subtle bg-surface p-6">
            <h2 className="text-base font-semibold text-primary">No subscriptions yet</h2>
            <p className="mt-2 text-sm leading-6 text-secondary">
              Subscribe to any channel from a video, search result, or channel page to see their
              latest uploads here in chronological order.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                to="/search"
                search={{ q: "" }}
                className={buttonClassName({ variant: "primary", size: "sm" })}
              >
                Search channels
              </Link>
              <Link
                to="/"
                className={buttonClassName({ variant: "secondary", size: "sm" })}
              >
                Explore Home
              </Link>
            </div>
          </div>
        </div>
      )}

      {session && subscribedList.length > 0 && (
        <>
          {/* Channel Filter Strip */}
          <div
            role="tablist"
            aria-label="Filter by subscribed channel"
            className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!activeChannel}
              onClick={() => setSelectedChannelId(null)}
              className={`h-8 shrink-0 rounded-lg border px-3 text-[13px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                !activeChannel
                  ? "border-accent bg-accent text-accent-fg"
                  : "border-subtle bg-surface text-secondary hover:bg-hover hover:text-primary"
              }`}
            >
              All
            </button>

            {subscribedList.map((channel) => {
              const selected = activeChannel?.channelId === channel.channelId;
              return (
                <button
                  key={channel.channelId}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setSelectedChannelId(channel.channelId)}
                  className={`inline-flex h-8 max-w-48 shrink-0 items-center gap-2 rounded-lg border pl-1.5 pr-3 text-[13px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    selected
                      ? "border-accent bg-accent text-accent-fg"
                      : "border-subtle bg-surface text-secondary hover:bg-hover hover:text-primary"
                  }`}
                >
                  <ChannelAvatar
                    name={channel.name}
                    src={channel.thumbnail}
                    size="xs"
                    className="size-5 text-[10px]"
                  />
                  <span className="truncate">{channel.name}</span>
                </button>
              );
            })}
          </div>

          {activeChannel && (
            <div className="mt-3 flex items-center justify-between gap-2 text-[12px] text-secondary">
              <span>Showing latest uploads from {activeChannel.name}</span>
              <Link
                to="/channel/$id"
                params={{ id: activeChannel.channelId }}
                className="font-semibold text-primary hover:underline"
              >
                Open channel
              </Link>
            </div>
          )}

          {partialFailureCount > 0 && (
            <p role="status" className="mt-3 text-[12px] text-muted">
              {partialFailureCount === 1
                ? "1 channel couldn't be refreshed right now."
                : `${partialFailureCount} channels couldn't be refreshed right now.`}
            </p>
          )}

          <section aria-label="Latest uploads" className="mt-5 flex-1">
            {feed.isPending && (
              <ul
                aria-label="Loading subscription feed"
                className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              >
                {Array.from({ length: 12 }).map((_, idx) => (
                  <li key={idx}>
                    <Skeleton className="aspect-video w-full rounded-xl" />
                    <Skeleton className="mt-2.5 h-4 w-5/6" />
                    <Skeleton className="mt-1.5 h-3 w-1/2" />
                  </li>
                ))}
              </ul>
            )}

            {feed.isError && (
              <div role="alert" className="rounded-xl border border-subtle bg-surface p-6 text-sm">
                <p className="text-danger">{feed.error.message}</p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => feed.refetch()}
                  className="mt-3"
                >
                  Try again
                </Button>
              </div>
            )}

            {feed.isSuccess && videos.length === 0 && (
              <div className="rounded-xl border border-subtle bg-surface p-6 text-sm text-secondary">
                <p>No recent uploads found right now.</p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => feed.refetch()}
                  className="mt-3"
                >
                  Refresh
                </Button>
              </div>
            )}

            {videos.length > 0 && (
              <>
                <ul className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {videos.map((video) => (
                    <FeedCard key={video.id} video={video} cardStyle={preferences.cardStyle} />
                  ))}
                </ul>

                <div ref={sentinelRef} />
                <LoadMore
                  hasMore={Boolean(feed.hasNextPage)}
                  loading={feed.isFetchingNextPage}
                  error={feed.isFetchNextPageError ? "Could not load more uploads." : null}
                  onLoad={() => feed.fetchNextPage()}
                />
              </>
            )}
          </section>
        </>
      )}

      {/* Manage Subscriptions Dialog */}
      <Dialog.Root open={manageOpen} onOpenChange={setManageOpen}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/45 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
          <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 flex max-h-[min(80dvh,560px)] w-[min(92vw,480px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-subtle bg-elevated shadow-[var(--shadow-float)] transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0">
            <div className="flex items-center justify-between border-b border-subtle px-4 py-3">
              <Dialog.Title className="text-base font-semibold text-primary">
                Manage subscriptions ({subscribedList.length})
              </Dialog.Title>
              <Dialog.Close
                render={
                  <IconButton size="sm" aria-label="Close">
                    <X size={16} aria-hidden />
                  </IconButton>
                }
              />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {subscribedList.length === 0 ? (
                <p className="p-4 text-center text-sm text-secondary">No subscribed channels.</p>
              ) : (
                <ul className="divide-y divide-subtle">
                  {subscribedList.map((channel) => (
                    <li
                      key={channel.channelId}
                      className="flex items-center justify-between gap-3 px-2 py-2.5"
                    >
                      <Link
                        to="/channel/$id"
                        params={{ id: channel.channelId }}
                        onClick={() => setManageOpen(false)}
                        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg transition-colors duration-150 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <ChannelAvatar
                          name={channel.name}
                          src={channel.thumbnail}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-primary">
                            {channel.name}
                          </p>
                          {channel.handle && (
                            <p className="truncate text-[12px] text-secondary">
                              {channel.handle}
                            </p>
                          )}
                        </div>
                      </Link>
                      <SubscribeButton
                        channel={{
                          id: channel.channelId,
                          name: channel.name,
                          handle: channel.handle,
                          thumbnail: channel.thumbnail,
                        }}
                        size="sm"
                        className="shrink-0"
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

export const Route = createFileRoute("/subscriptions")({ component: SubscriptionsPage });
