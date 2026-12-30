import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { request } from "../api";
import type { Video } from "../search/search";

export type SubscribedChannel = {
  channelId: string;
  name: string;
  handle: string | null;
  thumbnail: string | null;
  createdAt: number;
};

export type SubscriptionsResponse = {
  subscriptions: SubscribedChannel[];
  subscribed?: boolean;
};

export type FeedVideo = Video & {
  publishedAt: number | null;
  channelThumbnail: string | null;
};

export type SubscriptionsFeedResponse = {
  videos: FeedVideo[];
  nextOffset: number | null;
  channelCount: number;
  partialFailureCount: number;
};

export function subscriptionsQuery() {
  return queryOptions({
    queryKey: ["subscriptions"],
    queryFn: ({ signal }) => request<SubscriptionsResponse>("/subscriptions", { signal }),
    staleTime: 60_000,
  });
}

export function subscriptionFeedQuery(channelId?: string | null) {
  return infiniteQueryOptions({
    queryKey: ["subscriptions", "feed", channelId ?? "all"],
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ offset: String(pageParam), limit: "24" });
      if (channelId) params.set("channelId", channelId);
      return request<SubscriptionsFeedResponse>(`/subscriptions/feed?${params}`, { signal });
    },
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    staleTime: 2 * 60_000,
  });
}

export function subscribeChannel(channel: {
  id: string;
  name: string;
  handle?: string | null;
  thumbnail?: string | null;
}) {
  return request<{ subscribed: true }>(
    `/subscriptions/${encodeURIComponent(channel.id)}`,
    {
      method: "PUT",
      body: JSON.stringify({
        name: channel.name,
        handle: channel.handle ?? null,
        thumbnail: channel.thumbnail ?? null,
      }),
    },
  );
}

export function unsubscribeChannel(channelId: string) {
  return request<{ subscribed: false }>(
    `/subscriptions/${encodeURIComponent(channelId)}`,
    { method: "DELETE" },
  );
}
