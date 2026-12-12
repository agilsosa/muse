import type { Video } from "../../worker/youtube/types";

export type { Video };

export async function fetchSearch(query: string, signal: AbortSignal): Promise<Video[]> {
  const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal });
  const body = (await response.json()) as { videos?: Video[]; error?: string };

  if (!response.ok || !body.videos) {
    throw new Error(body.error ?? "Search failed. Try again.");
  }

  return body.videos;
}
