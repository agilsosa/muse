import type { YT } from "youtubei.js";
import { getClient } from "./client";
import type {
  ChannelHeader,
  ChannelPage,
  ChannelPlaylist,
  ChannelSort,
  ChannelTab,
  Video,
} from "./types";
import { httpsUrl, isUsableThumbnail, isYouTubeVideoId, pickAvatarUrl } from "./url";

type ThumbnailLike = { url?: string; width?: number };

type RawChannelVideo = {
  id?: string;
  video_id?: string;
  content_id?: string;
  content_type?: string;
  entity_id?: string;
  title?: { toString(): string };
  thumbnails?: ThumbnailLike[];
  best_thumbnail?: ThumbnailLike;
  thumbnail?: ThumbnailLike[];
  duration?: { text?: string };
  published?: { toString(): string };
  short_view_count?: { toString(): string };
  view_count?: { toString(): string };
  views?: { toString(): string };
  overlay_metadata?: {
    primary_text?: { toString(): string };
    secondary_text?: { toString(): string };
  };
  metadata?: {
    title?: { toString(): string };
    metadata?: {
      metadata_rows?: { metadata_parts?: { text?: { toString(): string } }[] }[];
    };
  };
  content_image?: {
    image?: ThumbnailLike[];
    overlays?: { badges?: { text?: string }[] }[];
  };
};

type RawChannelPlaylist = {
  id?: string;
  content_id?: string;
  title?: { toString(): string };
  metadata?: {
    title?: { toString(): string };
    metadata?: {
      metadata_rows?: { metadata_parts?: { text?: { toString(): string } }[] }[];
    };
  };
  thumbnails?: ThumbnailLike[];
  content_image?: {
    primary_thumbnail?: { image?: ThumbnailLike[] };
    image?: ThumbnailLike[];
    overlays?: { badges?: { text?: string }[] }[];
  };
  video_count?: { toString(): string };
  video_count_short?: { toString(): string };
};

type RawHeader = {
  type?: string;
  author?: { name?: string; thumbnails?: ThumbnailLike[] };
  banner?: ThumbnailLike[] | { image?: ThumbnailLike[] };
  mobile_banner?: ThumbnailLike[];
  subscribers?: { toString(): string };
  videos_count?: { toString(): string };
  channel_handle?: { toString(): string };
  content?: {
    title?: { text?: { toString(): string } };
    image?: {
      avatar?: { image?: ThumbnailLike[] };
      image?: ThumbnailLike[];
    };
    banner?: { image?: ThumbnailLike[] };
    description?: { description?: { toString(): string } };
    metadata?: {
      metadata_rows?: { metadata_parts?: { text?: { toString(): string } }[] }[];
    };
  };
};

function textOf(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "object" && "toString" in value) {
    const str = String(value).trim();
    return str && str !== "[object Object]" ? str : null;
  }
  return null;
}

function pickThumbnail(...lists: (readonly ThumbnailLike[] | undefined | null)[]): string | null {
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const url = httpsUrl(item?.url);
      if (isUsableThumbnail(url)) return url;
    }
  }
  return null;
}

function extractHeader(id: string, root: YT.Channel): ChannelHeader {
  const header = root.header as RawHeader | undefined;
  const content = header?.content;

  let handle = textOf(header?.channel_handle);
  let subscribers = textOf(header?.subscribers);
  let videoCount = textOf(header?.videos_count);

  const metaParts =
    content?.metadata?.metadata_rows
      ?.flatMap((row) => row.metadata_parts ?? [])
      .map((part) => textOf(part.text))
      .filter((part): part is string => Boolean(part)) ?? [];

  for (const part of metaParts) {
    if (!handle && part.startsWith("@")) handle = part;
    else if (!subscribers && /subscriber/i.test(part)) subscribers = part;
    else if (!videoCount && /video/i.test(part)) videoCount = part;
  }

  const name =
    textOf(root.metadata?.title) ??
    textOf(content?.title?.text) ??
    textOf(header?.author?.name) ??
    "Channel";

  const description =
    textOf(root.metadata?.description) ??
    textOf(content?.description?.description) ??
    null;

  const thumbnail = pickAvatarUrl(
    content?.image?.avatar?.image,
    content?.image?.image,
    header?.author?.thumbnails,
    root.metadata?.avatar,
    root.metadata?.thumbnail,
  );

  const headerBanner = Array.isArray(header?.banner)
    ? header.banner
    : header?.banner?.image;
  const banner = pickThumbnail(content?.banner?.image, headerBanner, header?.mobile_banner);

  const availableTabs: ChannelTab[] = [];
  if (root.has_videos) availableTabs.push("videos");
  if (root.has_live_streams) availableTabs.push("live");
  if (root.has_playlists) availableTabs.push("playlists");
  if (availableTabs.length === 0) availableTabs.push("videos");

  return {
    id,
    name,
    handle,
    subscribers,
    videoCount,
    description,
    thumbnail,
    banner,
    availableTabs,
    canSearch: Boolean(root.has_search),
  };
}

// Channel tabs mix regular video renderers, ShortsLockupView, and LockupView cards.
function toChannelVideo(item: unknown, header: ChannelHeader): Video | null {
  const node = item as RawChannelVideo;
  if (node.content_type && node.content_type !== "VIDEO") return null;

  const rawId = node.video_id ?? node.content_id ?? node.id;
  if (!isYouTubeVideoId(rawId)) return null;

  const title =
    textOf(node.title) ??
    textOf(node.metadata?.title) ??
    textOf(node.overlay_metadata?.primary_text) ??
    "Untitled";

  const metaParts =
    node.metadata?.metadata?.metadata_rows
      ?.flatMap((row) => row.metadata_parts ?? [])
      .map((part) => textOf(part.text))
      .filter((part): part is string => Boolean(part)) ?? [];

  let viewCount =
    textOf(node.short_view_count) ??
    textOf(node.view_count) ??
    textOf(node.views) ??
    textOf(node.overlay_metadata?.secondary_text);
  let publishedText = textOf(node.published);

  for (const part of metaParts) {
    if (!viewCount && /(view|watching)/i.test(part)) viewCount = part;
    else if (!publishedText && /(ago|streamed|premiered|scheduled)/i.test(part)) {
      publishedText = part;
    } else if (!viewCount && /^\d[\d.,]*[KMB]?$/i.test(part)) {
      viewCount = `${part} views`;
    }
  }

  const badgeDuration =
    node.content_image?.overlays
      ?.flatMap((o) => o.badges ?? [])
      .map((b) => textOf(b.text))
      .find((text) => text && /^\d+:\d+/.test(text)) ?? null;

  const thumbnail =
    pickThumbnail(
      node.best_thumbnail ? [node.best_thumbnail] : null,
      node.content_image?.image,
      node.thumbnails,
      node.thumbnail,
    ) ?? `https://i.ytimg.com/vi/${rawId}/hqdefault.jpg`;

  return {
    id: rawId,
    title,
    channel: header.name,
    channelId: header.id,
    thumbnail,
    duration: textOf(node.duration?.text) ?? badgeDuration,
    publishedText: publishedText ?? null,
    viewCount: viewCount ?? null,
  };
}

function toChannelPlaylist(item: unknown): ChannelPlaylist | null {
  const node = item as RawChannelPlaylist;
  const id = node.id ?? node.content_id;
  if (!id || typeof id !== "string") return null;

  const title = textOf(node.title) ?? textOf(node.metadata?.title);
  if (!title) return null;

  const badgeCount =
    node.content_image?.overlays
      ?.flatMap((o) => o.badges ?? [])
      .map((b) => textOf(b.text))
      .find((text) => text && /video/i.test(text)) ?? null;

  const thumbnail = pickThumbnail(
    node.content_image?.primary_thumbnail?.image,
    node.content_image?.image,
    node.thumbnails,
  );

  return {
    id,
    title,
    thumbnail,
    videoCount: textOf(node.video_count_short) ?? textOf(node.video_count) ?? badgeCount,
  };
}

const pageSize = 24;
type Entry = {
  at: number;
  feed: YT.Channel | null;
  videos: Video[];
  playlists: ChannelPlaylist[];
  ids: Set<string>;
  channel: ChannelHeader;
  pending: Promise<void>;
};

const cache = new Map<string, Entry>();
const ttl = 5 * 60_000;

function collectFromFeed(
  feed: YT.Channel,
  tab: ChannelTab,
  header: ChannelHeader,
  videos: Video[],
  playlists: ChannelPlaylist[],
  ids: Set<string>,
) {
  if (tab === "playlists") {
    const rawPlaylists = Array.isArray((feed as { playlists?: unknown[] }).playlists)
      ? (feed as { playlists: unknown[] }).playlists
      : [];
    for (const item of rawPlaylists) {
      const pl = toChannelPlaylist(item);
      if (!pl || ids.has(pl.id)) continue;
      ids.add(pl.id);
      playlists.push(pl);
    }
    return;
  }

  for (const item of feed.videos) {
    const video = toChannelVideo(item, header);
    if (!video || ids.has(video.id)) continue;
    ids.add(video.id);
    videos.push(video);
  }
}

const sortLabels: Record<ChannelSort, string> = {
  latest: "Latest",
  popular: "Popular",
  oldest: "Oldest",
};

export async function channelPage(
  id: string,
  offset: number,
  options?: { tab?: ChannelTab; sort?: ChannelSort; query?: string | null },
): Promise<ChannelPage | null> {
  const tab: ChannelTab = options?.tab ?? "videos";
  const sort: ChannelSort = options?.sort ?? "latest";
  const query = options?.query?.trim() || null;

  const cacheKey = `${id}|${tab}|${sort}|${query ?? ""}`;
  let entry = cache.get(cacheKey);

  if (!entry || Date.now() - entry.at > ttl) {
    let root: YT.Channel;
    try {
      root = await (await getClient()).getChannel(id);
    } catch {
      return null;
    }

    const channel = extractHeader(id, root);

    let feed: YT.Channel | null = null;
    try {
      if (query) {
        feed = await root.search(query);
      } else if (tab === "live") {
        feed = await root.getLiveStreams();
      } else if (tab === "playlists") {
        feed = await root.getPlaylists();
      } else {
        feed = await root.getVideos();
        if (feed && sort !== "latest") {
          try {
            const label = sortLabels[sort];
            const filtered = await feed.applyFilter(label);
            feed = filtered as unknown as YT.Channel;
          } catch {
            // Some channels do not expose Popular/Oldest sort chips; keep Latest.
          }
        }
      }
    } catch {
      feed = null;
    }

    const videos: Video[] = [];
    const playlists: ChannelPlaylist[] = [];
    const ids = new Set<string>();
    if (feed) {
      collectFromFeed(feed, query ? "videos" : tab, channel, videos, playlists, ids);
    }

    entry = {
      at: Date.now(),
      feed,
      videos,
      playlists,
      ids,
      channel,
      pending: Promise.resolve(),
    };
    if (cache.size >= 80) cache.delete(cache.keys().next().value!);
    cache.set(cacheKey, entry);
  }

  const current = entry;
  const activeTab: ChannelTab = query ? "videos" : tab;

  current.pending = current.pending.catch(() => {}).then(async () => {
    let rounds = 0;
    const listLen = () => (activeTab === "playlists" ? current.playlists.length : current.videos.length);
    while (listLen() < offset + pageSize && current.feed?.has_continuation && rounds < 10) {
      current.feed = (await current.feed.getContinuation()) as unknown as YT.Channel;
      rounds += 1;
      collectFromFeed(
        current.feed,
        activeTab,
        current.channel,
        current.videos,
        current.playlists,
        current.ids,
      );
    }
  });
  await current.pending;

  const isPlaylists = activeTab === "playlists";
  const videos = isPlaylists ? [] : current.videos.slice(offset, offset + pageSize);
  const playlists = isPlaylists ? current.playlists.slice(offset, offset + pageSize) : [];
  const totalLoaded = isPlaylists ? current.playlists.length : current.videos.length;
  const pageCount = isPlaylists ? playlists.length : videos.length;

  const nextOffset =
    pageCount === 0 || offset + pageSize > 2000
      ? null
      : offset + pageSize < totalLoaded || Boolean(current.feed?.has_continuation)
        ? offset + pageSize
        : null;

  return {
    channel: entry.channel,
    tab,
    sort,
    query,
    videos,
    playlists,
    nextOffset,
  };
}
