import type { YT } from "youtubei.js";
import { getClient } from "./client";
import type { Video } from "./types";
import { httpsUrl } from "./url";

export type ChannelHeader = { id: string; name: string; thumbnail: string | null };
export type ChannelPage = {
  channel: ChannelHeader;
  videos: Video[];
  nextOffset: number | null;
};

type RawChannelVideo = {
  video_id?: string;
  content_id?: string;
  content_type?: string;
  title?: { toString(): string };
  metadata?: { title?: { toString(): string } };
  content_image?: { image?: { url?: string }[] };
  duration?: { text?: string };
};

// Channel tabs mix regular video renderers with LockupView cards. Both expose an id,
// a title and a thumbnail, just under different names.
function toChannelVideo(item: unknown, header: ChannelHeader): Video | null {
  const node = item as RawChannelVideo;
  if (node.content_type && node.content_type !== "VIDEO") return null;

  const id = node.video_id ?? node.content_id;
  if (!id) return null;

  return {
    id,
    title: node.title?.toString() ?? node.metadata?.title?.toString() ?? "Untitled",
    channel: header.name,
    channelId: header.id,
    thumbnail: httpsUrl(node.content_image?.image?.[0]?.url),
    duration: node.duration?.text ?? null,
  };
}

const pageSize = 20;
type Entry = {
  at: number;
  tab: YT.Channel | null;
  pool: Video[];
  ids: Set<string>;
  channel: ChannelHeader;
  pending: Promise<void>;
};
const cache = new Map<string, Entry>();
const ttl = 5 * 60_000;

function collect(tab: YT.Channel, header: ChannelHeader, pool: Video[], ids: Set<string>) {
  for (const item of tab.videos) {
    const video = toChannelVideo(item, header);
    if (!video || ids.has(video.id)) continue;
    ids.add(video.id);
    pool.push(video);
  }
}

export async function channelPage(id: string, offset: number): Promise<ChannelPage | null> {
  let entry = cache.get(id);
  if (!entry || Date.now() - entry.at > ttl) {
    let root: YT.Channel;
    try {
      root = await (await getClient()).getChannel(id);
    } catch {
      return null;
    }

    // A real channel can have no Videos tab; that is an empty page, not a failure.
    let tab: YT.Channel | null = null;
    try {
      tab = await root.getVideos();
    } catch {
      tab = null;
    }

    const channel: ChannelHeader = {
      id,
      name: root.metadata.title ?? "Channel",
      thumbnail: httpsUrl(root.metadata.avatar?.[0]?.url),
    };
    const pool: Video[] = [];
    const ids = new Set<string>();
    if (tab) collect(tab, channel, pool, ids);

    entry = { at: Date.now(), tab, pool, ids, channel, pending: Promise.resolve() };
    if (cache.size >= 50) cache.delete(cache.keys().next().value!);
    cache.set(id, entry);
  }

  // One request pages at a time: a continuation is a cursor shared by the cache entry.
  const current = entry;
  current.pending = current.pending.catch(() => {}).then(async () => {
    let rounds = 0;
    while (current.pool.length < offset + pageSize && current.tab?.has_continuation && rounds < 10) {
      current.tab = (await current.tab.getContinuation()) as YT.Channel;
      rounds += 1;
      collect(current.tab, current.channel, current.pool, current.ids);
    }
  });
  await current.pending;

  const videos = current.pool.slice(offset, offset + pageSize);
  const nextOffset =
    videos.length === 0 || offset + pageSize > 500
      ? null
      : offset + pageSize < current.pool.length || Boolean(current.tab?.has_continuation)
        ? offset + pageSize
        : null;

  return { channel: entry.channel, videos, nextOffset };
}
