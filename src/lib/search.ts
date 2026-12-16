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

export function uniqueVideos(videos: Video[]): Video[] {
  const seen = new Set<string>();
  const unique: Video[] = [];

  for (const video of videos) {
    if (seen.has(video.id)) continue;
    seen.add(video.id);
    unique.push(video);
  }

  return unique;
}

export async function fetchSuggestions(query: string, signal: AbortSignal): Promise<string[]> {
  const response = await fetch(`/api/search/suggest?q=${encodeURIComponent(query)}`, { signal });
  const body = (await response.json().catch(() => ({}))) as { suggestions?: string[] };
  return Array.isArray(body.suggestions) ? body.suggestions : [];
}
