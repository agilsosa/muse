import type { Channel, SearchPage, Video } from "../../worker/youtube/types";

export type { Channel, SearchPage, Video };

export async function fetchSearch(
  query: string,
  offset: number,
  signal: AbortSignal,
): Promise<SearchPage> {
  const response = await fetch(`/api/search?q=${encodeURIComponent(query)}&offset=${offset}`, {
    signal,
  });
  const body = (await response.json()) as Partial<SearchPage> & { error?: string };

  if (!response.ok || !body.videos) {
    throw new Error(body.error ?? "Search failed. Try again.");
  }

  return { videos: body.videos, channels: body.channels ?? [], nextOffset: body.nextOffset ?? null };
}
