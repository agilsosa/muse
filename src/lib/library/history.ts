import { infiniteQueryOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import { request } from "../api";
import type { Video } from "../search/search";
import { clearWatchProgress } from "../player/watch-progress";

export type HistoryItem = {
  videoId: string;
  title: string;
  channel: string;
  channelId: string | null;
  thumbnail: string | null;
  duration: string | null;
  positionSeconds: number;
  durationSeconds: number;
  updatedAt: number;
};

export type HistoryPage = {
  items: HistoryItem[];
  nextOffset: number | null;
};

const pageSize = 30;
const maxDurationSeconds = 24 * 60 * 60;

export function historyToVideo(item: HistoryItem): Video {
  return {
    id: item.videoId,
    title: item.title,
    channel: item.channel,
    channelId: item.channelId,
    thumbnail: item.thumbnail,
    duration: item.duration,
  };
}

export const historyQuery = () =>
  infiniteQueryOptions({
    queryKey: ["history", "list"],
    queryFn: async ({ pageParam, signal }) =>
      request<HistoryPage>(`/history?limit=${pageSize}&offset=${pageParam}`, { signal }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset,
  });

export const latestHistoryQuery = () =>
  queryOptions({
    queryKey: ["history", "latest"],
    queryFn: async ({ signal }) => request<HistoryPage>("/history?limit=1", { signal }),
  });

export async function saveServerProgress(
  video: Video,
  positionSeconds: number,
  durationSeconds: number,
  queryClient?: QueryClient,
): Promise<void> {
  if (!(positionSeconds > 0) || !(durationSeconds > 0) || durationSeconds > maxDurationSeconds) return;

  try {
    await request(`/history/${video.id}`, {
      method: "PUT",
      body: JSON.stringify({
        title: video.title,
        channel: video.channel,
        channelId: video.channelId ?? null,
        thumbnail: video.thumbnail ?? null,
        duration: video.duration ?? null,
        positionSeconds,
        durationSeconds,
      }),
    });
    await queryClient?.invalidateQueries({ queryKey: ["history", "latest"] });
  } catch (error) {
    // Progress is a nicety: a failed write must not interrupt playback.
    console.error("Could not save watch progress.", error);
  }
}

export async function deleteHistoryItem(videoId: string, queryClient?: QueryClient): Promise<void> {
  await request(`/history/${videoId}`, { method: "DELETE" });
  await queryClient?.invalidateQueries({ queryKey: ["history"] });
}

export async function clearHistory(queryClient?: QueryClient): Promise<void> {
  await request("/history", { method: "DELETE" });
  clearWatchProgress();
  await Promise.all([
    queryClient?.invalidateQueries({ queryKey: ["history"] }),
    queryClient?.invalidateQueries({ queryKey: ["home-recommendations"] }),
  ]);
}
