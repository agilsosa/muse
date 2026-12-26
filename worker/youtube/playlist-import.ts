import type { YT } from "youtubei.js";
import type { SpotifyTrack } from "../spotify-playlist";
import { getClient } from "./client";
import type { Video } from "./types";
import { httpsUrl, isPlayableTitle, isUsableThumbnail, isYouTubeVideoId } from "./url";

export type PlaylistSource = "youtube" | "youtube-music" | "spotify";

export type ParsedPlaylistUrl = {
  source: PlaylistSource;
  id: string;
};

export type ParsedYouTubePlaylist = {
  source: "youtube" | "youtube-music";
  id: string;
  title: string;
  videos: Video[];
  truncated: boolean;
};

export type MatchConfidence = "high" | "medium" | "low" | "unmatched";

export type MatchedSpotifyTrack = {
  track: SpotifyTrack;
  match: Video | null;
  confidence: MatchConfidence;
  durationDeltaSeconds: number | null;
};

const YT_LIST_PATTERN = /^[A-Za-z0-9_-]{10,120}$/;
const SPOTIFY_ID_PATTERN = /^[A-Za-z0-9]{22}$/;
const MAX_IMPORT_VIDEOS = 500;
const UNRELIABLE_THUMB_HOST = /(?:yt3|lh\d)\.googleusercontent\.com/i;

function videoThumbnailUrl(id: string, candidate?: string | null): string {
  if (candidate && isUsableThumbnail(candidate) && !UNRELIABLE_THUMB_HOST.test(candidate)) {
    return candidate;
  }
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

export function parsePlaylistUrl(raw: string): ParsedPlaylistUrl | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Support spotify:playlist:<id> URI
  const spotifyUri = trimmed.match(/^spotify:playlist:([A-Za-z0-9]{22})$/);
  if (spotifyUri) {
    return { source: "spotify", id: spotifyUri[1] };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");

  if (host === "open.spotify.com" || host === "play.spotify.com") {
    const match = parsed.pathname.match(/\/playlist\/([A-Za-z0-9]{22})(?:\/|$)/);
    if (match && SPOTIFY_ID_PATTERN.test(match[1])) {
      return { source: "spotify", id: match[1] };
    }
    return null;
  }

  if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com" ||
    host === "youtu.be"
  ) {
    const listId = parsed.searchParams.get("list")?.trim();
    if (listId && YT_LIST_PATTERN.test(listId)) {
      return {
        source: host === "music.youtube.com" ? "youtube-music" : "youtube",
        id: listId,
      };
    }
    return null;
  }

  return null;
}

function textOf(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "object" && "toString" in value) {
    const str = String(value).trim();
    return str && str !== "[object Object]" ? str : null;
  }
  return null;
}

function formatDuration(seconds: number | undefined): string | null {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return null;
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
    : `${minutes}:${String(rest).padStart(2, "0")}`;
}

function parseDurationToSeconds(text: string | null | undefined): number | null {
  if (!text) return null;
  const parts = text.trim().split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

type ThumbnailLike = { url?: string };

type RawPlaylistItem = {
  id?: string;
  video_id?: string;
  content_id?: string;
  content_type?: string;
  title?: unknown;
  author?: { id?: string; name?: string };
  artists?: { name?: string; channel_id?: string }[];
  thumbnails?: ThumbnailLike[];
  thumbnail?: { contents?: ThumbnailLike[] } | ThumbnailLike[];
  best_thumbnail?: ThumbnailLike;
  duration?: { text?: string; seconds?: number };
  metadata?: {
    title?: unknown;
    metadata?: {
      metadata_rows?: { metadata_parts?: { text?: unknown }[] }[];
    };
  };
  content_image?: {
    image?: ThumbnailLike[];
    overlays?: { badges?: { text?: string }[] }[];
  };
};

function pickThumb(...lists: (readonly ThumbnailLike[] | undefined | null)[]): string | null {
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const url = httpsUrl(item?.url);
      if (isUsableThumbnail(url)) return url;
    }
  }
  return null;
}

function toPlaylistVideo(item: unknown): Video | null {
  if (!item || typeof item !== "object") return null;
  const node = item as RawPlaylistItem;
  if (node.content_type && node.content_type !== "VIDEO") return null;

  const id = node.video_id ?? node.content_id ?? node.id;
  if (!isYouTubeVideoId(id)) return null;

  const title = textOf(node.title) ?? textOf(node.metadata?.title);
  if (!isPlayableTitle(title)) return null;

  const artistNames = Array.isArray(node.artists)
    ? node.artists.map((a) => a.name?.trim()).filter(Boolean).join(", ")
    : "";
  const lockupChannel = textOf(
    node.metadata?.metadata?.metadata_rows?.[0]?.metadata_parts?.[0]?.text,
  );
  const channel = node.author?.name?.trim() || artistNames || lockupChannel || "";
  const channelId = node.author?.id ?? node.artists?.[0]?.channel_id ?? null;

  const badgeDuration =
    node.content_image?.overlays
      ?.flatMap((o) => o.badges ?? [])
      .map((b) => textOf(b.text))
      .find((t) => t && /^\d+:\d+/.test(t)) ?? null;
  const duration =
    textOf(node.duration?.text) ?? formatDuration(node.duration?.seconds) ?? badgeDuration;

  const thumbList = Array.isArray(node.thumbnail)
    ? node.thumbnail
    : node.thumbnail?.contents;
  const rawThumb = pickThumb(
    node.best_thumbnail ? [node.best_thumbnail] : null,
    node.content_image?.image,
    node.thumbnails,
    thumbList,
  );
  const thumbnail = videoThumbnailUrl(id, rawThumb);

  return {
    id,
    title,
    channel,
    channelId,
    thumbnail,
    duration,
  };
}

export async function fetchYouTubePlaylist(
  listId: string,
  source: "youtube" | "youtube-music",
): Promise<ParsedYouTubePlaylist> {
  const yt = await getClient();
  const videos: Video[] = [];
  const seen = new Set<string>();
  let title = "Imported playlist";
  let truncated = false;

  const collect = (items: unknown[]) => {
    for (const item of items) {
      if (videos.length >= MAX_IMPORT_VIDEOS) {
        truncated = true;
        return;
      }
      const video = toPlaylistVideo(item);
      if (!video || seen.has(video.id)) continue;
      seen.add(video.id);
      videos.push(video);
    }
  };

  let fetchedViaPrimary = false;
  if (source === "youtube-music") {
    try {
      let mpl = await yt.music.getPlaylist(listId);
      const headerTitle = textOf((mpl.header as { title?: unknown } | undefined)?.title);
      if (headerTitle) title = headerTitle;
      if (Array.isArray(mpl.contents)) collect(mpl.contents);
      let rounds = 0;
      while (mpl.has_continuation && videos.length < MAX_IMPORT_VIDEOS && rounds < 6) {
        mpl = await mpl.getContinuation();
        rounds += 1;
        if (Array.isArray(mpl.contents)) collect(mpl.contents);
      }
      if (mpl.has_continuation) truncated = true;
      fetchedViaPrimary = videos.length > 0;
    } catch {
      fetchedViaPrimary = false;
    }
  }

  if (!fetchedViaPrimary) {
    let pl: YT.Playlist;
    try {
      pl = await yt.getPlaylist(listId);
    } catch {
      throw new Error("This playlist is private or could not be found.");
    }

    const infoTitle = textOf(pl.info?.title);
    if (infoTitle) title = infoTitle;
    if (Array.isArray(pl.videos)) collect(pl.videos);

    let rounds = 0;
    while (pl.has_continuation && videos.length < MAX_IMPORT_VIDEOS && rounds < 6) {
      try {
        pl = await pl.getContinuation();
      } catch {
        break;
      }
      rounds += 1;
      if (Array.isArray(pl.videos)) collect(pl.videos);
    }
    if (pl.has_continuation) truncated = true;
  }

  return { source, id: listId, title, videos, truncated };
}

// --- Spotify Track → YouTube Music Matcher ---

const VERSION_PENALTY_WORDS = [
  "live",
  "cover",
  "karaoke",
  "sped up",
  "slowed",
  "reverb",
  "remix",
  "instrumental",
  "nightcore",
  "8d",
  "acoustic",
];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\([^)]*(feat|ft\.|remaster|deluxe|version|bonus|radio edit)[^)]*\)/gi, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenOverlap(a: string, b: string): number {
  const ta = new Set(normalize(a).split(" ").filter(Boolean));
  const tb = new Set(normalize(b).split(" ").filter(Boolean));
  if (ta.size === 0 || tb.size === 0) return 0;
  let hits = 0;
  for (const token of ta) {
    if (tb.has(token)) hits += 1;
  }
  return hits / Math.max(ta.size, tb.size);
}

function scoreCandidate(
  track: SpotifyTrack,
  candidate: { title: string; channel: string; durationSeconds: number | null; isOfficialSong: boolean },
): { score: number; durationDelta: number | null } {
  let score = candidate.isOfficialSong ? 15 : 0;

  // Title similarity (0..35)
  const normTrack = normalize(track.title);
  const normCand = normalize(candidate.title);
  if (normTrack && normCand && (normCand === normTrack || normCand.includes(normTrack))) {
    score += 35;
  } else {
    score += Math.round(tokenOverlap(track.title, candidate.title) * 30);
  }

  // Artist overlap (0..25)
  const artists = track.artist
    .split(/,|&|feat\.|ft\./i)
    .map((part) => normalize(part))
    .filter((part) => part.length >= 2);
  const combinedCandidate = `${normalize(candidate.channel)} ${normCand}`;
  if (artists.some((artist) => combinedCandidate.includes(artist))) {
    score += 25;
  } else if (artists.length > 0 && tokenOverlap(artists[0], combinedCandidate) >= 0.5) {
    score += 15;
  }

  // Duration delta (-30..+50)
  let durationDelta: number | null = null;
  if (track.durationSeconds !== null && candidate.durationSeconds !== null) {
    durationDelta = Math.abs(candidate.durationSeconds - track.durationSeconds);
    if (durationDelta <= 3) score += 50;
    else if (durationDelta <= 8) score += 32;
    else if (durationDelta <= 15) score += 12;
    else if (durationDelta > 25) score -= 30;
  }

  // Penalize unwanted version variants unless the Spotify title itself asks for them
  const lowerTrack = track.title.toLowerCase();
  const lowerCand = candidate.title.toLowerCase();
  for (const word of VERSION_PENALTY_WORDS) {
    if (lowerCand.includes(word) && !lowerTrack.includes(word)) {
      score -= 35;
      break;
    }
  }

  return { score, durationDelta };
}

function confidenceForScore(score: number): MatchConfidence {
  if (score >= 90) return "high";
  if (score >= 60) return "medium";
  if (score >= 30) return "low";
  return "unmatched";
}

type RawMusicSong = {
  id?: string;
  title?: string;
  artists?: { name?: string; channel_id?: string }[];
  duration?: { text?: string; seconds?: number };
  thumbnail?: { contents?: ThumbnailLike[] };
  thumbnails?: ThumbnailLike[];
};

let musicSearchCooldownUntil = 0;

export async function matchSpotifyTrack(track: SpotifyTrack): Promise<MatchedSpotifyTrack> {
  const yt = await getClient();
  const primaryArtist = track.artist.split(",")[0]?.trim() ?? "";
  const query = `${track.title} ${primaryArtist}`.trim();

  let best: { video: Video; score: number; durationDelta: number | null } | null = null;
  let musicReturnedResults = false;

  // Primary: YouTube Music official song search (skipped temporarily if CF edge IP is throttled)
  if (Date.now() >= musicSearchCooldownUntil) {
    try {
      const res = await yt.music.search(query, { type: "song" });
      const songs = (res.songs?.contents ?? []) as RawMusicSong[];
      musicReturnedResults = songs.length > 0;
      for (const song of songs.slice(0, 5)) {
        if (!isYouTubeVideoId(song.id) || !isPlayableTitle(song.title ?? null)) continue;
        const channel =
          song.artists?.map((a) => a.name?.trim()).filter(Boolean).join(", ") || primaryArtist;
        const channelId = song.artists?.[0]?.channel_id ?? null;
        const durationSeconds =
          song.duration?.seconds ?? parseDurationToSeconds(song.duration?.text);
        const duration = song.duration?.text ?? formatDuration(durationSeconds ?? undefined);
        // Always use i.ytimg.com for video thumbnails (yt3.googleusercontent.com 403s/429s in browsers)
        const thumbnail = `https://i.ytimg.com/vi/${song.id}/hqdefault.jpg`;

        const { score, durationDelta } = scoreCandidate(track, {
          title: song.title!,
          channel,
          durationSeconds,
          isOfficialSong: true,
        });

        if (!best || score > best.score) {
          best = {
            video: { id: song.id, title: song.title!, channel, channelId, thumbnail, duration },
            score,
            durationDelta,
          };
        }
      }
    } catch {
      musicSearchCooldownUntil = Date.now() + 5 * 60_000;
    }
  }

  // Fallback: standard YouTube search (works reliably on Cloudflare Workers datacenter IPs)
  if (!best || best.score < 60) {
    try {
      const feed = await yt.search(query, { type: "video" });
      if (!musicReturnedResults && feed.videos.length > 0) {
        musicSearchCooldownUntil = Date.now() + 5 * 60_000;
      }
      for (const raw of feed.videos.slice(0, 6)) {
        const video = toPlaylistVideo(raw);
        if (!video) continue;
        const durationSeconds = parseDurationToSeconds(video.duration);
        const isTopicOrOfficial =
          /\s-\sTopic$/i.test(video.channel) ||
          /vevo$/i.test(video.channel) ||
          /official\s+audio/i.test(video.title);
        const { score, durationDelta } = scoreCandidate(track, {
          title: video.title,
          channel: video.channel,
          durationSeconds,
          isOfficialSong: isTopicOrOfficial,
        });
        if (!best || score > best.score) {
          best = { video, score, durationDelta };
        }
      }
    } catch {
      // Keep whatever best we already found.
    }
  }

  if (!best || confidenceForScore(best.score) === "unmatched") {
    return {
      track,
      match: null,
      confidence: "unmatched",
      durationDeltaSeconds: null,
    };
  }

  return {
    track,
    match: best.video,
    confidence: confidenceForScore(best.score),
    durationDeltaSeconds: best.durationDelta,
  };
}

export async function matchSpotifyBatch(tracks: SpotifyTrack[]): Promise<MatchedSpotifyTrack[]> {
  const results: MatchedSpotifyTrack[] = new Array(tracks.length);
  let cursor = 0;
  const concurrency = Math.min(2, tracks.length);

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (cursor < tracks.length) {
        const idx = cursor++;
        results[idx] = await matchSpotifyTrack(tracks[idx]);
      }
    }),
  );

  return results;
}
