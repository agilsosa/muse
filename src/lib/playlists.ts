import { queryOptions } from "@tanstack/react-query";
import type { Video } from "./search";

export type Playlist = {
  id: string;
  name: string;
  color: string;
  itemCount: number;
  saved?: number;
};

export type PlaylistItem = {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string | null;
  duration: string | null;
};

export type PlaylistDetail = Omit<Playlist, "itemCount"> & { items: PlaylistItem[] };

export function toVideo(item: PlaylistItem): Video {
  return {
    id: item.videoId,
    title: item.title,
    channel: item.channel,
    thumbnail: item.thumbnail,
    duration: item.duration,
  };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: init?.body ? { "content-type": "application/json" } : undefined,
  });
  const body = (await response.json().catch(() => ({}))) as { error?: string };

  if (!response.ok) throw new Error(body.error ?? "Something went wrong. Try again.");

  return body as T;
}

export const playlistsQuery = (videoId?: string) =>
  queryOptions({
    queryKey: ["playlists", videoId ?? "all"],
    queryFn: async ({ signal }) => {
      const query = videoId ? `?videoId=${encodeURIComponent(videoId)}` : "";
      return (await request<{ playlists: Playlist[] }>(`/playlists${query}`, { signal })).playlists;
    },
    staleTime: 30_000,
  });

export const playlistQuery = (id: string) =>
  queryOptions({
    queryKey: ["playlist", id],
    queryFn: async ({ signal }) =>
      (await request<{ playlist: PlaylistDetail }>(`/playlists/${id}`, { signal })).playlist,
  });

export async function createPlaylist(name: string, color: string) {
  const body = await request<{ playlist: Playlist }>("/playlists", {
    method: "POST",
    body: JSON.stringify({ name, color }),
  });

  return body.playlist;
}

export async function addPlaylistItem(playlistId: string, video: Video) {
  await request(`/playlists/${playlistId}/items`, {
    method: "POST",
    body: JSON.stringify({ ...video, thumbnail: video.thumbnail ?? null, duration: video.duration ?? null }),
  });
}

export async function removePlaylistItem(playlistId: string, videoId: string) {
  await request(`/playlists/${playlistId}/items/${videoId}`, { method: "DELETE" });
}

export async function updatePlaylist(playlistId: string, patch: { name?: string; color?: string }) {
  const body = await request<{ playlist: Playlist }>(`/playlists/${playlistId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });

  return body.playlist;
}

export async function deletePlaylist(playlistId: string) {
  await request(`/playlists/${playlistId}`, { method: "DELETE" });
}

export async function reorderPlaylistItems(playlistId: string, videoIds: string[]) {
  await request(`/playlists/${playlistId}/items/order`, {
    method: "PUT",
    body: JSON.stringify({ videoIds }),
  });
}

export const playlistColors = ["coral", "sage", "mist", "plum"] as const;

export const playlistTone: Record<string, string> = {
  coral: "bg-tone-coral",
  sage: "bg-tone-sage",
  mist: "bg-tone-mist",
  plum: "bg-tone-plum",
};
