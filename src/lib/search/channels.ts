import { infiniteQueryOptions } from "@tanstack/react-query";
import type {
  ChannelHeader,
  ChannelPage,
  ChannelPlaylist,
  ChannelSort,
  ChannelTab,
} from "../../../worker/youtube/types";
import { request } from "../api";

export type { ChannelHeader, ChannelPage, ChannelPlaylist, ChannelSort, ChannelTab };

export function channelQuery(
  id: string,
  options?: { tab?: ChannelTab; sort?: ChannelSort; query?: string | null },
) {
  const tab: ChannelTab = options?.tab ?? "videos";
  const sort: ChannelSort = options?.sort ?? "latest";
  const query = options?.query?.trim() || null;

  return infiniteQueryOptions({
    queryKey: ["channel", id, tab, sort, query ?? ""],
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({
        offset: String(pageParam),
        tab,
        sort,
      });
      if (query) params.set("q", query);
      return request<ChannelPage>(`/channels/${encodeURIComponent(id)}?${params}`, { signal });
    },
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    staleTime: 5 * 60_000,
  });
}
