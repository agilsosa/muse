import { queryOptions } from "@tanstack/react-query";
import { request } from "./api";
import type { Video } from "./search";

export type LikedVideo = {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string | null;
  duration: string | null;
};

export function toVideo(item: LikedVideo): Video {
  return {
    id: item.videoId,
    title: item.title,
    channel: item.channel,
    thumbnail: item.thumbnail,
    duration: item.duration,
  };
}

export const likesQuery = () =>
  queryOptions({
    queryKey: ["likes"],
    queryFn: async ({ signal }) =>
      (await request<{ likes: LikedVideo[] }>("/likes", { signal })).likes,
    staleTime: 30_000,
  });

export async function likeVideo(video: Video) {
  await request(`/likes/${video.id}`, {
    method: "PUT",
    body: JSON.stringify({
      title: video.title,
      channel: video.channel,
      thumbnail: video.thumbnail ?? null,
      duration: video.duration ?? null,
    }),
  });
}

export async function unlikeVideo(videoId: string) {
  await request(`/likes/${videoId}`, { method: "DELETE" });
}
