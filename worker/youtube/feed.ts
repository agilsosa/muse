import { channelPage } from "./channel";
import { fetchDataApiVideoDetails } from "./search";
import type { Video } from "./types";
import { httpsUrl, isPlayableTitle, isUsableThumbnail, isYouTubeVideoId } from "./url";

export type SubscribedChannelInput = {
  channelId: string;
  name: string;
  thumbnail: string | null;
};

export type FeedVideo = Video & {
  publishedAt: number | null;
  channelThumbnail: string | null;
};

export type SubscriptionsFeedPage = {
  videos: FeedVideo[];
  nextOffset: number | null;
  partialFailureCount: number;
};

type RawFeedVideo = Omit<FeedVideo, "channelThumbnail">;

type CachedChannelFeed = {
  at: number;
  byId: Map<string, RawFeedVideo>;
  nextInnerTubeOffset: number | null;
};

const feedCache = new Map<string, CachedChannelFeed>();
const FEED_TTL_MS = 5 * 60_000;
const MAX_FEED_CACHE = 200;
const CONCURRENCY = 6;
const MAX_FEED_OFFSET = 2000;
const MAX_BACKFILL_ROUNDS = 3;

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCodePoint(n) : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : "";
    });
}

function formatRelativeTime(timestampMs: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - timestampMs) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  const years = Math.floor(days / 365);
  return `${years}y ago`;
}

// Converts YouTube relative strings (both full "3 weeks ago" and compact LockupView "3d ago", "1mo ago")
// into an approximate epoch ms timestamp so InnerTube backfill sorts chronologically.
function estimateTimestampFromRelativeText(
  text: string | null | undefined,
  now: number,
  tieBreakerMs = 0,
): number | null {
  if (!text) return null;
  const match = text
    .toLowerCase()
    .match(
      /(\d+)\s*(months?|mos?|mo|years?|yrs?|y|weeks?|wks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b\s*ago/,
    );
  if (!match) return null;

  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount < 0) return null;

  const unit = match[2];
  let unitMs = 0;
  if (unit.startsWith("mo")) unitMs = 30 * 86_400_000;
  else if (unit.startsWith("y")) unitMs = 365 * 86_400_000;
  else if (unit.startsWith("w")) unitMs = 7 * 86_400_000;
  else if (unit.startsWith("d")) unitMs = 86_400_000;
  else if (unit.startsWith("h")) unitMs = 3_600_000;
  else if (unit.startsWith("m")) unitMs = 60_000;
  else if (unit.startsWith("s")) unitMs = 1_000;

  return now - amount * unitMs - tieBreakerMs;
}

function parseAtomFeed(xml: string, channelId: string, fallbackName: string): RawFeedVideo[] {
  const results: RawFeedVideo[] = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
  let match: RegExpExecArray | null;

  while ((match = entryRegex.exec(xml)) !== null) {
    const block = match[1];
    const idMatch = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
    const id = idMatch?.[1]?.trim();
    if (!isYouTubeVideoId(id)) continue;

    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
    const title = titleMatch ? decodeXmlEntities(titleMatch[1]).trim() : null;
    if (!isPlayableTitle(title)) continue;

    const authorMatch = block.match(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>/);
    const channel = authorMatch
      ? decodeXmlEntities(authorMatch[1]).trim() || fallbackName
      : fallbackName;

    const publishedMatch = block.match(/<published>([^<]+)<\/published>/);
    const parsedTime = publishedMatch ? Date.parse(publishedMatch[1].trim()) : NaN;
    const publishedAt = Number.isFinite(parsedTime) ? parsedTime : null;

    const thumbMatch = block.match(/<media:thumbnail[^>]+url="([^"]+)"/);
    const rawThumb = httpsUrl(thumbMatch ? decodeXmlEntities(thumbMatch[1]) : undefined);
    const thumbnail = isUsableThumbnail(rawThumb)
      ? rawThumb
      : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

    results.push({
      id,
      title,
      channel,
      channelId,
      thumbnail,
      duration: null,
      publishedAt,
      publishedText: publishedAt ? formatRelativeTime(publishedAt) : null,
      viewCount: null,
    });
  }

  return results;
}

function setCachedFeed(channelId: string, entry: CachedChannelFeed) {
  if (feedCache.size >= MAX_FEED_CACHE && !feedCache.has(channelId)) {
    const oldest = feedCache.keys().next().value;
    if (oldest) feedCache.delete(oldest);
  }
  feedCache.set(channelId, entry);
}

function mergeInnerTubeVideos(
  entry: CachedChannelFeed,
  videos: Video[],
  baseOrderOffset: number,
  now: number,
) {
  // Anchor to the oldest timestamp already known for this channel so older InnerTube pages
  // never jump ahead of newer RSS/earlier videos.
  let oldestKnownTs = now;
  for (const item of entry.byId.values()) {
    if (item.publishedAt !== null && item.publishedAt < oldestKnownTs) {
      oldestKnownTs = item.publishedAt;
    }
  }

  let lastEstimatedTs = oldestKnownTs;
  for (let i = 0; i < videos.length; i += 1) {
    const v = videos[i];
    const existing = entry.byId.get(v.id);
    if (existing) {
      // Enrich RSS entry with duration and viewCount from InnerTube while keeping exact RSS timestamp
      if (!existing.duration && v.duration) existing.duration = v.duration;
      if (!existing.viewCount && v.viewCount) existing.viewCount = v.viewCount;
      if (existing.publishedAt !== null && existing.publishedAt < lastEstimatedTs) {
        lastEstimatedTs = existing.publishedAt;
      }
      continue;
    }

    const tieBreaker = (baseOrderOffset + i) * 1000;
    const rawEstimate = estimateTimestampFromRelativeText(v.publishedText, now, tieBreaker);
    const estimated =
      rawEstimate !== null
        ? Math.min(rawEstimate, lastEstimatedTs - 1000)
        : lastEstimatedTs - (i + 1) * 60_000;
    lastEstimatedTs = estimated;

    entry.byId.set(v.id, {
      ...v,
      publishedAt: estimated,
      publishedText: v.publishedText ?? formatRelativeTime(estimated, now),
    });
  }
}

async function ensureChannelInitialFeed(
  channel: SubscribedChannelInput,
): Promise<{ entry: CachedChannelFeed | null; failed: boolean }> {
  const cached = feedCache.get(channel.channelId);
  if (cached && Date.now() - cached.at < FEED_TTL_MS) {
    return { entry: cached, failed: false };
  }

  try {
    const res = await fetch(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channel.channelId)}`,
      {
        headers: {
          Accept: "application/atom+xml, application/xml, text/xml;q=0.9",
        },
        signal: AbortSignal.timeout(4000),
      },
    );

    if (res.ok) {
      const xml = await res.text();
      const videos = parseAtomFeed(xml, channel.channelId, channel.name);
      const byId = new Map<string, RawFeedVideo>();
      for (const video of videos) {
        byId.set(video.id, video);
      }
      const entry: CachedChannelFeed = {
        at: Date.now(),
        byId,
        nextInnerTubeOffset: 0,
      };
      setCachedFeed(channel.channelId, entry);
      return { entry, failed: false };
    }
  } catch {
    // Fall through to InnerTube fallback below.
  }

  // Fallback: fetch first page of channel videos via InnerTube
  try {
    const page = await channelPage(channel.channelId, 0, { tab: "videos", sort: "latest" });
    if (page) {
      const entry: CachedChannelFeed = {
        at: Date.now(),
        byId: new Map(),
        nextInnerTubeOffset: page.nextOffset,
      };
      mergeInnerTubeVideos(entry, page.videos, 0, Date.now());
      setCachedFeed(channel.channelId, entry);
      return { entry, failed: false };
    }
  } catch {
    // Ignore fallback failure and count as partial failure.
  }

  return { entry: null, failed: true };
}

async function extendChannelFeed(
  channel: SubscribedChannelInput,
  entry: CachedChannelFeed,
): Promise<void> {
  if (entry.nextInnerTubeOffset === null) return;
  const offset = entry.nextInnerTubeOffset;
  try {
    const page = await channelPage(channel.channelId, offset, { tab: "videos", sort: "latest" });
    if (!page) {
      entry.nextInnerTubeOffset = null;
      return;
    }
    mergeInnerTubeVideos(entry, page.videos, offset, Date.now());
    entry.nextInnerTubeOffset = page.nextOffset;
  } catch {
    entry.nextInnerTubeOffset = null;
  }
}

async function runPool<T>(items: T[], worker: (item: T) => Promise<void>) {
  let cursor = 0;
  const count = Math.min(CONCURRENCY, items.length);
  await Promise.all(
    Array.from({ length: count }, async () => {
      while (cursor < items.length) {
        const idx = cursor++;
        await worker(items[idx]);
      }
    }),
  );
}

function collectMerged(
  channels: SubscribedChannelInput[],
  entries: Map<string, CachedChannelFeed>,
  now: number,
): FeedVideo[] {
  const byId = new Map<string, FeedVideo>();

  for (const channel of channels) {
    const entry = entries.get(channel.channelId);
    if (!entry) continue;
    for (const raw of entry.byId.values()) {
      const video: FeedVideo = {
        ...raw,
        publishedText:
          raw.publishedAt && raw.publishedText && /^\d+[mhdw]|^Just now|^(\d+(mo|y) ago)/.test(raw.publishedText)
            ? formatRelativeTime(raw.publishedAt, now)
            : raw.publishedText,
        channelThumbnail: channel.thumbnail,
      };
      const existing = byId.get(video.id);
      if (!existing || (video.publishedAt ?? 0) > (existing.publishedAt ?? 0)) {
        byId.set(video.id, video);
      }
    }
  }

  return [...byId.values()].sort((a, b) => (b.publishedAt ?? -1) - (a.publishedAt ?? -1));
}

export async function fetchSubscriptionsFeed(
  channels: SubscribedChannelInput[],
  options: { offset: number; limit: number; apiKey?: string },
): Promise<SubscriptionsFeedPage> {
  if (channels.length === 0) {
    return { videos: [], nextOffset: null, partialFailureCount: 0 };
  }

  const entries = new Map<string, CachedChannelFeed>();
  let partialFailureCount = 0;

  await runPool(channels, async (channel) => {
    const { entry, failed } = await ensureChannelInitialFeed(channel);
    if (failed || !entry) {
      partialFailureCount += 1;
      return;
    }
    entries.set(channel.channelId, entry);
  });

  const { offset, limit } = options;
  const targetCount = offset + limit;
  let sorted = collectMerged(channels, entries, Date.now());

  // If the user scrolled past the 15-video-per-channel RSS window, backfill older uploads via InnerTube.
  let rounds = 0;
  while (sorted.length < targetCount && rounds < MAX_BACKFILL_ROUNDS) {
    const expandable = channels.filter((ch) => {
      const entry = entries.get(ch.channelId);
      return entry && entry.nextInnerTubeOffset !== null;
    });
    if (expandable.length === 0) break;

    rounds += 1;
    await runPool(expandable, async (channel) => {
      const entry = entries.get(channel.channelId);
      if (entry) await extendChannelFeed(channel, entry);
    });

    sorted = collectMerged(channels, entries, Date.now());
  }

  let page = sorted.slice(offset, offset + limit);

  // Enrich RSS-sourced videos on the returned page with duration & view counts.
  const missingDuration = page.filter((video) => !video.duration);
  if (missingDuration.length > 0) {
    if (options.apiKey) {
      const details = await fetchDataApiVideoDetails(
        missingDuration.map((video) => video.id),
        options.apiKey,
      );
      if (details.size > 0) {
        page = page.map((video) => {
          const detail = details.get(video.id);
          if (!detail) return video;
          const nextDuration = video.duration ?? detail.duration;
          const nextViewCount = video.viewCount ?? detail.viewCount;
          if (video.channelId) {
            const cached = entries.get(video.channelId)?.byId.get(video.id);
            if (cached) {
              if (!cached.duration && nextDuration) cached.duration = nextDuration;
              if (!cached.viewCount && nextViewCount) cached.viewCount = nextViewCount;
            }
          }
          return { ...video, duration: nextDuration, viewCount: nextViewCount };
        });
      }
    } else {
      const channelMap = new Map(channels.map((ch) => [ch.channelId, ch]));
      const toEnrich: SubscribedChannelInput[] = [];
      const seenChannels = new Set<string>();
      for (const video of missingDuration) {
        if (!video.channelId || seenChannels.has(video.channelId)) continue;
        const entry = entries.get(video.channelId);
        const channel = channelMap.get(video.channelId);
        if (channel && entry && entry.nextInnerTubeOffset === 0) {
          seenChannels.add(video.channelId);
          toEnrich.push(channel);
          if (toEnrich.length >= 12) break;
        }
      }
      if (toEnrich.length > 0) {
        await runPool(toEnrich, async (channel) => {
          const entry = entries.get(channel.channelId);
          if (entry) await extendChannelFeed(channel, entry);
        });
        sorted = collectMerged(channels, entries, Date.now());
        page = sorted.slice(offset, offset + limit);
      }
    }
  }

  const anyMoreRemote = channels.some((ch) => {
    const entry = entries.get(ch.channelId);
    return entry && entry.nextInnerTubeOffset !== null;
  });

  const hasMore =
    page.length > 0 &&
    offset + limit < MAX_FEED_OFFSET &&
    (offset + limit < sorted.length || anyMoreRemote);

  return {
    videos: page,
    nextOffset: hasMore ? offset + limit : null,
    partialFailureCount,
  };
}
