import { readYoutubeCache, writeYoutubeCache } from "./cache";
import type { Channel, SearchFilters, SearchPage, Video } from "./types";
import {
  isPlayableTitle,
  isUsableThumbnail,
  isYouTubeVideoId,
  pickAvatarUrl,
  pickBestThumbnail,
} from "./url";

export type SearchOptions = {
  db?: D1Database;
  apiKey?: string;
  waitUntil?: (promise: Promise<unknown>) => void;
  colo?: string;
};

type InnerTubeClientSpec = {
  name: "WEB" | "MWEB" | "ANDROID";
  url: string;
  headers: Record<string, string>;
  client: Record<string, unknown>;
};

const CLIENTS: InnerTubeClientSpec[] = [
  {
    name: "WEB",
    url: "https://www.youtube.com/youtubei/v1/search?prettyPrint=false&alt=json",
    headers: {
      Accept: "*/*",
      Origin: "https://www.youtube.com",
      Referer: "https://www.youtube.com/",
      "X-Youtube-Client-Name": "1",
      "X-Youtube-Client-Version": "2.20260401.01.00",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
    },
    client: {
      clientName: "WEB",
      clientVersion: "2.20260401.01.00",
      hl: "en",
      gl: "US",
    },
  },
  {
    name: "MWEB",
    url: "https://m.youtube.com/youtubei/v1/search?prettyPrint=false&alt=json",
    headers: {
      Accept: "*/*",
      Origin: "https://m.youtube.com",
      Referer: "https://m.youtube.com/",
      "X-Youtube-Client-Name": "2",
      "X-Youtube-Client-Version": "2.20260401.01.00",
      "User-Agent":
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.36",
    },
    client: {
      clientName: "MWEB",
      clientVersion: "2.20260401.01.00",
      hl: "en",
      gl: "US",
    },
  },
  {
    name: "ANDROID",
    url: "https://youtubei.googleapis.com/youtubei/v1/search?prettyPrint=false&alt=json",
    headers: {
      Accept: "*/*",
      "X-Youtube-Client-Name": "3",
      "X-Youtube-Client-Version": "20.10.38",
      "User-Agent": "com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip",
      "X-Goog-Api-Format-Version": "2",
    },
    client: {
      clientName: "ANDROID",
      clientVersion: "20.10.38",
      androidSdkVersion: 34,
      hl: "en",
      gl: "US",
    },
  },
];

const FETCH_TIMEOUT_MS = 4_000;
const SUGGEST_TIMEOUT_MS = 4_000;
const PAGE_SIZE = 20;
const MEMORY_TTL_MS = 5 * 60_000;
const D1_SEARCH_TTL_MS = 15 * 60_000;
const D1_API_FALLBACK_TTL_MS = 30 * 60_000;
const D1_SUGGEST_TTL_MS = 60 * 60_000;

function writeVarint(out: number[], value: number) {
  let v = value >>> 0;
  while (v > 0x7f) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
}

function writeVarintField(out: number[], tag: number, value: number) {
  writeVarint(out, tag);
  writeVarint(out, value);
}

const UPLOAD_DATE_ENUM = { today: 2, week: 3, month: 4, year: 5 } as const;
const SEARCH_TYPE_ENUM = { video: 1, channel: 2 } as const;
const DURATION_ENUM = { short: 4, medium: 5, long: 2 } as const;
const FEATURE_TAGS: Record<string, number> = {
  hd: 32,
  subtitles: 40,
  cc: 48,
  "3d": 56,
  live: 64,
  purchased: 72,
  "4k": 112,
  "360": 120,
  location: 184,
  hdr: 200,
  vr180: 208,
};

function bytesToBase64(bytes: number[]): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Encode InnerTube SearchFilter protobuf `params` without loading youtubei.js. */
export function encodeSearchParams(filters: SearchFilters): string | undefined {
  const channelOnly = filters.type === "channel";
  const inner: number[] = [];

  if (filters.date !== "any") {
    writeVarintField(inner, 8, UPLOAD_DATE_ENUM[filters.date]);
  }
  if (filters.type !== "all") {
    writeVarintField(inner, 16, SEARCH_TYPE_ENUM[filters.type]);
  }
  if (filters.duration !== "any" && !channelOnly) {
    writeVarintField(inner, 24, DURATION_ENUM[filters.duration]);
  }
  if (!channelOnly) {
    for (const feature of filters.features) {
      const tag = FEATURE_TAGS[feature];
      if (tag !== undefined) writeVarintField(inner, tag, 1);
    }
  }

  const outer: number[] = [];
  if (filters.sort === "popularity") {
    writeVarintField(outer, 8, 3);
  }
  if (inner.length > 0) {
    writeVarint(outer, 18);
    writeVarint(outer, inner.length);
    outer.push(...inner);
  }

  if (outer.length === 0) return undefined;
  return encodeURIComponent(bytesToBase64(outer));
}

type TextRun = {
  text?: string;
  navigationEndpoint?: { browseEndpoint?: { browseId?: string } };
};

type RichText = {
  simpleText?: string;
  runs?: TextRun[];
};

function readText(field: unknown): string | null {
  if (!field) return null;
  if (typeof field === "string") return field.trim() || null;
  if (typeof field !== "object") return null;
  const rich = field as RichText;
  if (typeof rich.simpleText === "string") return rich.simpleText.trim() || null;
  if (Array.isArray(rich.runs)) {
    const joined = rich.runs
      .map((r) => (typeof r?.text === "string" ? r.text : ""))
      .join("")
      .trim();
    return joined || null;
  }
  return null;
}

function readChannelId(field: unknown): string | null {
  if (!field || typeof field !== "object") return null;
  const runs = (field as RichText).runs;
  if (!Array.isArray(runs)) return null;
  for (const run of runs) {
    const id = run?.navigationEndpoint?.browseEndpoint?.browseId;
    if (typeof id === "string" && id.length > 0) return id;
  }
  return null;
}

type RawThumbnail = { url?: string; width?: number };

type RawRenderer = {
  videoId?: string;
  channelId?: string;
  title?: unknown;
  headline?: unknown;
  displayName?: unknown;
  ownerText?: unknown;
  longBylineText?: unknown;
  shortBylineText?: unknown;
  lengthText?: unknown;
  subscriberCountText?: unknown;
  videoCountText?: unknown;
  thumbnail?: { thumbnails?: RawThumbnail[] };
  thumbnails?: RawThumbnail[];
};

function parseVideoRenderer(raw: RawRenderer): Video | null {
  if (!isYouTubeVideoId(raw.videoId)) return null;
  const title = readText(raw.title) ?? readText(raw.headline);
  if (!isPlayableTitle(title)) return null;

  const thumbnail = pickBestThumbnail(raw.videoId, raw.thumbnail?.thumbnails ?? raw.thumbnails);
  if (!isUsableThumbnail(thumbnail)) return null;

  const byline = raw.ownerText ?? raw.longBylineText ?? raw.shortBylineText;
  const channel = readText(byline) ?? "";
  const channelId = readChannelId(byline);
  const duration = readText(raw.lengthText);

  return {
    id: raw.videoId,
    title,
    channel,
    channelId,
    thumbnail,
    duration,
  };
}

function parseChannelRenderer(raw: RawRenderer): Channel | null {
  const id = typeof raw.channelId === "string" && raw.channelId.length > 0 ? raw.channelId : null;
  if (!id) return null;
  const name = readText(raw.title) ?? readText(raw.displayName) ?? "";
  const subscribers = readText(raw.subscriberCountText) ?? readText(raw.videoCountText);
  const thumbnail = pickAvatarUrl(raw.thumbnail?.thumbnails ?? raw.thumbnails);
  return { id, name, subscribers, thumbnail };
}

type ExtractedPage = {
  videos: Video[];
  channels: Channel[];
  continuation: string | null;
};

function extractSearchResponse(data: unknown): ExtractedPage {
  const videos: Video[] = [];
  const channels: Channel[] = [];
  const videoIds = new Set<string>();
  const channelIds = new Set<string>();
  let continuation: string | null = null;

  function walk(node: unknown) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }

    const obj = node as Record<string, unknown>;

    const videoRaw = (obj.videoRenderer ?? obj.videoWithContextRenderer ?? obj.compactVideoRenderer) as
      | RawRenderer
      | undefined;
    if (videoRaw && typeof videoRaw === "object") {
      const parsed = parseVideoRenderer(videoRaw);
      if (parsed && !videoIds.has(parsed.id)) {
        videoIds.add(parsed.id);
        videos.push(parsed);
      }
      return;
    }

    const channelRaw = (obj.channelRenderer ?? obj.compactChannelRenderer) as RawRenderer | undefined;
    if (channelRaw && typeof channelRaw === "object") {
      const parsed = parseChannelRenderer(channelRaw);
      if (parsed && !channelIds.has(parsed.id)) {
        channelIds.add(parsed.id);
        channels.push(parsed);
      }
      return;
    }

    // Skip playlist/mix/radio renderers so their inner thumbnails aren't misread
    if (obj.playlistRenderer || obj.radioRenderer || obj.lockupViewModel) {
      return;
    }

    if (!continuation) {
      const cmdToken = (
        obj.continuationItemRenderer as
          | { continuationEndpoint?: { continuationCommand?: { token?: unknown } } }
          | undefined
      )?.continuationEndpoint?.continuationCommand?.token;
      if (typeof cmdToken === "string" && cmdToken.length > 0) {
        continuation = cmdToken;
      } else {
        const nextToken = (obj.nextContinuationData as { continuation?: unknown } | undefined)
          ?.continuation;
        if (typeof nextToken === "string" && nextToken.length > 0) {
          continuation = nextToken;
        }
      }
    }

    for (const value of Object.values(obj)) {
      if (value && typeof value === "object") walk(value);
    }
  }

  walk(data);
  return { videos, channels, continuation };
}

async function fetchInnerTubeSearch(
  spec: InnerTubeClientSpec,
  payload: Record<string, unknown>,
): Promise<ExtractedPage> {
  const res = await fetch(spec.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept-Language": "en-US,en;q=0.9",
      ...spec.headers,
    },
    body: JSON.stringify({
      context: { client: spec.client },
      ...payload,
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const json = await res.json();
  return extractSearchResponse(json);
}

async function fetchHtmlResultsSearch(
  query: string,
  encodedParams?: string,
): Promise<ExtractedPage> {
  const spPart = encodedParams ? `&sp=${encodedParams}` : "";
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}${spPart}&hl=en&gl=US`;
  const res = await fetch(url, {
    headers: {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const html = await res.text();
  const marker = "var ytInitialData = ";
  const idx = html.indexOf(marker);
  if (idx === -1) {
    throw new Error("no ytInitialData");
  }
  const start = idx + marker.length;
  const end = html.indexOf(";</script>", start);
  if (end === -1) {
    throw new Error("unterminated ytInitialData");
  }

  const json = JSON.parse(html.slice(start, end));
  return extractSearchResponse(json);
}

function publishedAfterForDate(date: SearchFilters["date"]): string | undefined {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  if (date === "today") return new Date(now - day).toISOString();
  if (date === "week") return new Date(now - 7 * day).toISOString();
  if (date === "month") return new Date(now - 30 * day).toISOString();
  if (date === "year") return new Date(now - 365 * day).toISOString();
  return undefined;
}

type DataApiItem = {
  id?: { kind?: string; videoId?: string; channelId?: string };
  snippet?: {
    title?: string;
    channelTitle?: string;
    channelId?: string;
    thumbnails?: Record<string, { url?: string; width?: number }>;
  };
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

async function fetchDataApiSearch(
  query: string,
  filters: SearchFilters,
  apiKey: string,
): Promise<SearchPage> {
  const params = new URLSearchParams({
    part: "snippet",
    q: query,
    maxResults: String(PAGE_SIZE),
    key: apiKey,
  });

  if (filters.type === "video") params.set("type", "video");
  else if (filters.type === "channel") params.set("type", "channel");
  else params.set("type", "video,channel");

  if (filters.sort === "popularity") params.set("order", "viewCount");

  const after = publishedAfterForDate(filters.date);
  if (after) params.set("publishedAfter", after);

  if (filters.type !== "channel") {
    if (filters.duration !== "any") params.set("videoDuration", filters.duration);
    if (filters.features.includes("live")) params.set("eventType", "live");
    if (filters.features.includes("hd")) params.set("videoDefinition", "high");
    if (filters.features.includes("cc")) params.set("videoLicense", "creativeCommon");
    if (filters.features.includes("subtitles")) params.set("videoCaption", "closedCaption");
  }

  const res = await fetch(`https://youtube.googleapis.com/youtube/v3/search?${params.toString()}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Data API HTTP ${res.status}`);
  }

  const body = (await res.json()) as { items?: DataApiItem[] };
  const videos: Video[] = [];
  const channels: Channel[] = [];

  for (const item of body.items ?? []) {
    const snippet = item.snippet;
    if (!snippet) continue;
    const thumbs = Object.values(snippet.thumbnails ?? {});

    if (item.id?.videoId && isYouTubeVideoId(item.id.videoId)) {
      const title = decodeHtmlEntities((snippet.title ?? "").trim());
      if (!isPlayableTitle(title)) continue;
      const thumbnail = pickBestThumbnail(item.id.videoId, thumbs);
      if (!isUsableThumbnail(thumbnail)) continue;
      videos.push({
        id: item.id.videoId,
        title,
        channel: decodeHtmlEntities((snippet.channelTitle ?? "").trim()),
        channelId: snippet.channelId ?? null,
        thumbnail,
        duration: null,
      });
    } else if (item.id?.channelId) {
      channels.push({
        id: item.id.channelId,
        name: decodeHtmlEntities((snippet.title ?? "").trim()),
        subscribers: null,
        thumbnail: pickAvatarUrl(thumbs),
      });
    }
  }

  return { videos, channels, nextOffset: null };
}

type MemoryEntry = {
  at: number;
  client: InnerTubeClientSpec;
  pool: Video[];
  ids: Set<string>;
  channels: Channel[];
  continuation: string | null;
};

const memoryCache = new Map<string, MemoryEntry>();

function filterKey(filters: SearchFilters): string {
  const features = [...new Set(filters.features)].sort().join(",");
  return [filters.type, filters.date, filters.duration, filters.sort, features].join("|");
}

function scheduleWrite<T>(
  options: SearchOptions | undefined,
  cacheKey: string,
  value: T,
  ttlMs: number,
) {
  if (!options?.db) return;
  const writePromise = writeYoutubeCache(options.db, cacheKey, value, ttlMs);
  if (options.waitUntil) {
    options.waitUntil(writePromise);
  } else {
    void writePromise;
  }
}

export async function searchPage(
  query: string,
  offset: number,
  filters: SearchFilters,
  options?: SearchOptions,
): Promise<SearchPage> {
  const normalized = query.trim().toLowerCase();
  const fKey = filterKey(filters);
  const memKey = `${normalized}\n${fKey}`;
  const d1Key = `search:v1:${normalized}|${fKey}|${offset}`;

  // 1. Check in-memory isolate cache first when we already have enough buffered results.
  let entry = memoryCache.get(memKey);
  if (entry && Date.now() - entry.at <= MEMORY_TTL_MS && entry.pool.length >= offset + PAGE_SIZE) {
    const videos = entry.pool.slice(offset, offset + PAGE_SIZE);
    return {
      videos,
      channels: offset === 0 && filters.type !== "video" ? entry.channels : [],
      nextOffset:
        videos.length === 0 || offset + PAGE_SIZE > 500
          ? null
          : offset + PAGE_SIZE < entry.pool.length || entry.continuation
            ? offset + PAGE_SIZE
            : null,
    };
  }

  // 2. Check D1 cross-PoP cache (works on *.workers.dev, unlike caches.default).
  let staleFallback: SearchPage | null = null;
  if (options?.db) {
    const cached = await readYoutubeCache<SearchPage>(options.db, d1Key);
    if (cached.fresh) return cached.fresh;
    staleFallback = cached.stale;
  }

  // 3. Race WEB, ANDROID, and HTML /results in parallel so a tarpitted endpoint
  //    doesn't stall the request for 18s. Fall back to MWEB if all three fail.
  const params = encodeSearchParams(filters);
  const errors: string[] = [];

  if (!entry || Date.now() - entry.at > MEMORY_TTL_MS) {
    entry = undefined;
    const webSpec = CLIENTS[0];
    const mwebSpec = CLIENTS[1];
    const androidSpec = CLIENTS[2];

    const attempt = async (
      label: string,
      clientForContinuation: InnerTubeClientSpec,
      run: () => Promise<ExtractedPage>,
    ): Promise<{ client: InnerTubeClientSpec; extracted: ExtractedPage }> => {
      try {
        const extracted = await run();
        if (extracted.videos.length === 0 && extracted.channels.length === 0) {
          errors.push(`${label}:empty`);
          throw new Error("empty");
        }
        return { client: clientForContinuation, extracted };
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        if (reason !== "empty") errors.push(`${label}:${reason}`);
        throw err;
      }
    };

    try {
      const winner = await Promise.any([
        attempt("HTML", webSpec, () => fetchHtmlResultsSearch(query, params)),
        attempt("WEB", webSpec, () =>
          fetchInnerTubeSearch(webSpec, { query, ...(params ? { params } : {}) }),
        ),
        attempt("ANDROID", androidSpec, () =>
          fetchInnerTubeSearch(androidSpec, { query, ...(params ? { params } : {}) }),
        ),
      ]);
      entry = {
        at: Date.now(),
        client: winner.client,
        pool: winner.extracted.videos,
        ids: new Set(winner.extracted.videos.map((v) => v.id)),
        channels: winner.extracted.channels,
        continuation: winner.extracted.continuation,
      };
    } catch {
      // One last quick attempt via MWEB before falling back to Data API / stale cache.
      try {
        const fallback = await attempt("MWEB", mwebSpec, () =>
          fetchInnerTubeSearch(mwebSpec, { query, ...(params ? { params } : {}) }),
        );
        entry = {
          at: Date.now(),
          client: fallback.client,
          pool: fallback.extracted.videos,
          ids: new Set(fallback.extracted.videos.map((v) => v.id)),
          channels: fallback.extracted.channels,
          continuation: fallback.extracted.continuation,
        };
      } catch {
        // Handled below via Data API v3 or stale D1 cache.
      }
    }

    if (entry) {
      if (memoryCache.size >= 50) memoryCache.delete(memoryCache.keys().next().value!);
      memoryCache.set(memKey, entry);
    }
  }

  // 4. If all InnerTube clients failed, try official YouTube Data API v3 (if configured),
  //    or serve stale D1 cache if available.
  if (!entry) {
    console.warn("InnerTube search failed across all clients", {
      colo: options?.colo ?? "unknown",
      query: normalized.slice(0, 40),
      offset,
      errors,
    });

    if (options?.apiKey && offset === 0) {
      try {
        const apiPage = await fetchDataApiSearch(query, filters, options.apiKey);
        if (apiPage.videos.length > 0 || apiPage.channels.length > 0) {
          scheduleWrite(options, d1Key, apiPage, D1_API_FALLBACK_TTL_MS);
          return apiPage;
        }
      } catch (apiErr) {
        console.warn("YouTube Data API fallback failed", {
          colo: options?.colo ?? "unknown",
          error: apiErr instanceof Error ? apiErr.message : String(apiErr),
        });
      }
    }

    if (staleFallback) {
      return staleFallback;
    }

    throw new Error(`Search upstream failed (${errors.join(", ")})`);
  }

  // 5. Page through continuations if the requested offset exceeds our current buffer.
  let rounds = 0;
  while (entry.pool.length < offset + PAGE_SIZE && entry.continuation && rounds < 10) {
    try {
      const next = await fetchInnerTubeSearch(entry.client, { continuation: entry.continuation });
      entry.continuation = next.continuation;
      rounds += 1;
      for (const video of next.videos) {
        if (entry.ids.has(video.id)) continue;
        entry.ids.add(video.id);
        entry.pool.push(video);
      }
      if (next.videos.length === 0) break;
    } catch {
      entry.continuation = null;
      break;
    }
  }

  const videos = entry.pool.slice(offset, offset + PAGE_SIZE);
  const nextOffset =
    videos.length === 0 || offset + PAGE_SIZE > 500
      ? null
      : offset + PAGE_SIZE < entry.pool.length || entry.continuation
        ? offset + PAGE_SIZE
        : null;

  const page: SearchPage = {
    videos,
    channels: offset === 0 && filters.type !== "video" ? entry.channels : [],
    nextOffset,
  };

  if (page.videos.length > 0 || page.channels.length > 0) {
    scheduleWrite(options, d1Key, page, D1_SEARCH_TTL_MS);
  } else if (staleFallback) {
    return staleFallback;
  }

  return page;
}

const suggestMemoryCache = new Map<string, { at: number; items: string[] }>();

export async function suggestQueries(query: string, options?: SearchOptions): Promise<string[]> {
  const key = query.trim().toLowerCase();
  const hit = suggestMemoryCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.items;

  const d1Key = `suggest:v1:${key}`;
  let staleItems: string[] | null = null;
  if (options?.db) {
    const cached = await readYoutubeCache<string[]>(options.db, d1Key);
    if (cached.fresh) {
      suggestMemoryCache.set(key, { at: Date.now(), items: cached.fresh });
      return cached.fresh;
    }
    staleItems = cached.stale;
  }

  try {
    const url = `https://suggestqueries-clients6.youtube.com/complete/search?client=youtube&ds=yt&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: { "Accept-Language": "en-US,en;q=0.9" },
      signal: AbortSignal.timeout(SUGGEST_TIMEOUT_MS),
    });
    if (!res.ok) return staleItems ?? [];

    const text = await res.text();
    const start = text.indexOf("(");
    const end = text.lastIndexOf(")");
    if (start === -1 || end <= start) return staleItems ?? [];

    const parsed = JSON.parse(text.slice(start + 1, end)) as [unknown, unknown[]];
    const rawList = Array.isArray(parsed?.[1]) ? parsed[1] : [];
    const items = [
      ...new Set(
        rawList
          .map((entry) => (Array.isArray(entry) && typeof entry[0] === "string" ? entry[0].trim() : ""))
          .filter(Boolean),
      ),
    ].slice(0, 8);

    if (items.length > 0) {
      if (suggestMemoryCache.size >= 100) {
        suggestMemoryCache.delete(suggestMemoryCache.keys().next().value!);
      }
      suggestMemoryCache.set(key, { at: Date.now(), items });
      scheduleWrite(options, d1Key, items, D1_SUGGEST_TTL_MS);
    }

    return items.length > 0 ? items : (staleItems ?? []);
  } catch {
    return staleItems ?? [];
  }
}
