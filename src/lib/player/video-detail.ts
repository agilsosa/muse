import { queryOptions } from "@tanstack/react-query";
import type { VideoDetail } from "../../../worker/youtube/types";
import { request } from "../api";

export type { VideoDetail };

export const videoDetailQuery = (id: string) =>
  queryOptions({
    queryKey: ["video-detail", id] as const,
    queryFn: ({ signal }) => request<VideoDetail>(`/videos/${encodeURIComponent(id)}`, { signal }),
    staleTime: 5 * 60_000,
    retry: 1,
  });
