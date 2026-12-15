import { queryOptions } from "@tanstack/react-query";
import { request } from "./api";
import type { LikedVideo, LikesPage } from "./likes";

export const recentLikesQuery = () =>
  queryOptions({
    queryKey: ["likes", "recent"],
    queryFn: async ({ signal }) => request<LikesPage>("/likes?limit=30", { signal }),
    staleTime: 30_000,
  });

export function favouriteChannels(likes: LikedVideo[], limit = 6) {
  const seen = new Set<string>();
  const channels: { channelId: string; channel: string }[] = [];

  for (const like of likes) {
    if (!like.channelId || seen.has(like.channelId)) continue;
    seen.add(like.channelId);
    channels.push({ channelId: like.channelId, channel: like.channel });
    if (channels.length === limit) break;
  }

  return channels;
}
