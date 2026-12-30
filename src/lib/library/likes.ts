import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { request } from "../api";
import type { Video } from "../search/search";

export type LikedVideo = {
  videoId: string;
  title: string;
  channel: string;
  channelId: string | null;
  thumbnail: string | null;
  duration: string | null;
};

export type LikesPage = {
  likes: LikedVideo[];
  liked?: boolean;
  nextOffset: number | null;
};

const pageSize = 30;

export function toVideo(item: LikedVideo): Video {
  return {
    id: item.videoId,
    title: item.title,
    channel: item.channel,
    channelId: item.channelId,
    thumbnail: item.thumbnail,
    duration: item.duration,
  };
}

export const likesQuery = (videoId: string) =>
  queryOptions({
    queryKey: ["likes", videoId],
    queryFn: async ({ signal }) =>
      request<LikesPage>(`/likes?videoId=${encodeURIComponent(videoId)}&limit=1`, { signal }),
    staleTime: 30_000,
  });

export const likedVideosQuery = () =>
  infiniteQueryOptions({
    queryKey: ["liked-videos"],
    queryFn: async ({ pageParam, signal }) =>
      request<LikesPage>(`/likes?limit=${pageSize}&offset=${pageParam}`, { signal }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset,
    staleTime: 30_000,
  });

export async function likeVideo(video: Video) {
  await request(`/likes/${video.id}`, {
    method: "PUT",
    body: JSON.stringify({
      title: video.title,
      channel: video.channel,
      channelId: video.channelId ?? null,
      thumbnail: video.thumbnail ?? null,
      duration: video.duration ?? null,
    }),
  });
}

export async function unlikeVideo(videoId: string) {
  await request(`/likes/${videoId}`, { method: "DELETE" });
}
