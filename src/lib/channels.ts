import { infiniteQueryOptions } from "@tanstack/react-query";
import { request } from "./api";
import type { Video } from "./search";

export type ChannelHeader = { id: string; name: string; thumbnail: string | null };
export type ChannelPageData = {
  channel: ChannelHeader;
  videos: Video[];
  nextOffset: number | null;
};

export function channelQuery(id: string) {
  return infiniteQueryOptions({
    queryKey: ["channel", id],
    queryFn: async ({ pageParam, signal }) =>
      request<ChannelPageData>(`/channels/${encodeURIComponent(id)}?offset=${pageParam}`, { signal }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    staleTime: 5 * 60_000,
  });
}
