import { getClient } from "./client";
import type { Video } from "./types";

type RawVideo = {
  video_id?: string;
  title?: { toString(): string };
  author?: { name?: string };
  best_thumbnail?: { url?: string };
  duration?: { text?: string };
};

function toVideo(item: unknown): Video | null {
  const video = item as RawVideo;
  if (!video.video_id) return null;

  return {
    id: video.video_id,
    title: video.title?.toString() ?? "Untitled",
    channel: video.author?.name ?? "",
    thumbnail: video.best_thumbnail?.url ?? null,
    duration: video.duration?.text ?? null,
  };
}

const cache = new Map<string, { at: number; videos: Video[] }>();
const ttl = 5 * 60_000;

export async function searchVideos(query: string): Promise<Video[]> {
  const hit = cache.get(query);
  if (hit && Date.now() - hit.at < ttl) return hit.videos;

  const youtube = await getClient();
  const results = await youtube.search(query, { type: "video" });
  let videos = results.videos.map(toVideo).filter((video): video is Video => video !== null);

  // YouTube sometimes answers "No results found" to the video filter for a
  // session while the unfiltered query still works. Fall back so search stays up.
  if (videos.length === 0) {
    const fallback = await youtube.search(query);
    videos = fallback.videos.map(toVideo).filter((video): video is Video => video !== null);
  }

  if (videos.length > 0) {
    cache.set(query, { at: Date.now(), videos });
    if (cache.size > 50) cache.delete(cache.keys().next().value!);
  }

  return videos;
}
