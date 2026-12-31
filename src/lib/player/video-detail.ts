import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import type { RelatedVideosPage, VideoDetail } from "../../../worker/youtube/types";
import { request } from "../api";

export type { RelatedVideosPage, VideoDetail };

export const videoDetailQuery = (id: string) =>
  queryOptions({
    queryKey: ["video-detail", id] as const,
    queryFn: ({ signal }) => request<VideoDetail>(`/videos/${encodeURIComponent(id)}`, { signal }),
    staleTime: 5 * 60_000,
    retry: 1,
  });

export const relatedVideosInfiniteQuery = (id: string) =>
  infiniteQueryOptions({
    queryKey: ["video-related", id] as const,
    queryFn: ({ pageParam, signal }) =>
      request<RelatedVideosPage>(
        `/videos/${encodeURIComponent(id)}/related?page=${pageParam}`,
        { signal },
      ),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.nextPage,
    staleTime: 5 * 60_000,
    retry: 1,
  });
