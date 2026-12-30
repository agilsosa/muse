import type { SpotifyTrack } from "../../../worker/spotify-playlist";
import type {
  MatchConfidence,
  MatchedSpotifyTrack,
  PlaylistSource,
} from "../../../worker/youtube/playlist-import";
import { request } from "../api";
import type { Video } from "../search/search";

export type { MatchConfidence, MatchedSpotifyTrack, PlaylistSource, SpotifyTrack };

export type ParseImportResponse =
  | {
      source: "youtube" | "youtube-music";
      title: string;
      videos: Video[];
      truncated: boolean;
    }
  | {
      source: "spotify";
      title: string;
      tracks: SpotifyTrack[];
      truncated: boolean;
    };

export function detectSourceLabel(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed.includes("spotify.com/playlist/") || trimmed.startsWith("spotify:playlist:")) {
    return "Spotify";
  }
  if (trimmed.includes("music.youtube.com") && trimmed.includes("list=")) {
    return "YouTube Music";
  }
  if ((trimmed.includes("youtube.com") || trimmed.includes("youtu.be")) && trimmed.includes("list=")) {
    return "YouTube";
  }
  return null;
}

export function parseImportUrl(url: string, signal?: AbortSignal) {
  return request<ParseImportResponse>("/playlists/import/parse", {
    method: "POST",
    body: JSON.stringify({ url }),
    signal,
  });
}

export function matchSpotifyTracksBatch(tracks: SpotifyTrack[], signal?: AbortSignal) {
  return request<{ results: MatchedSpotifyTrack[] }>("/playlists/import/match", {
    method: "POST",
    body: JSON.stringify({ tracks }),
    signal,
  });
}

export function commitPlaylistImport(payload: {
  mode: "new" | "existing";
  name?: string;
  color?: string;
  targetPlaylistId?: string;
  videos: Video[];
}) {
  return request<{ playlistId: string; importedCount: number }>("/playlists/import/commit", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function mergePlaylists(payload: {
  sourcePlaylistIds: string[];
  mode: "new" | "existing";
  name?: string;
  color?: string;
  targetPlaylistId?: string;
  deleteSources: boolean;
}) {
  return request<{ playlistId: string; addedCount: number }>("/playlists/merge", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
