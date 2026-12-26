export type SpotifyTrack = {
  title: string;
  artist: string;
  durationSeconds: number | null;
};

export type ParsedSpotifyPlaylist = {
  id: string;
  title: string;
  tracks: SpotifyTrack[];
  truncated: boolean;
};

type RawSpotifyTrack = {
  title?: string;
  subtitle?: string;
  duration?: number;
  uri?: string;
};

type RawSpotifyEntity = {
  name?: string;
  title?: string;
  trackList?: RawSpotifyTrack[];
};

const SPOTIFY_EMBED_CAP = 100;

function cleanText(value: unknown): string {
  if (typeof value !== "string") return "";
  // Spotify embed uses non-breaking spaces (\u00a0) between artists.
  return value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

export async function fetchSpotifyPlaylist(playlistId: string): Promise<ParsedSpotifyPlaylist> {
  const res = await fetch(
    `https://open.spotify.com/embed/playlist/${encodeURIComponent(playlistId)}`,
    {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(6000),
    },
  );

  if (res.status === 404 || res.status === 403) {
    throw new Error("This Spotify playlist is private or could not be found.");
  }
  if (!res.ok) {
    throw new Error("Could not reach Spotify right now. Try again.");
  }

  const html = await res.text();
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) {
    throw new Error("Could not read this Spotify playlist. Make sure it is public.");
  }

  let entity: RawSpotifyEntity | undefined;
  try {
    const parsed = JSON.parse(match[1]) as {
      props?: { pageProps?: { state?: { data?: { entity?: RawSpotifyEntity } } } };
    };
    entity = parsed?.props?.pageProps?.state?.data?.entity;
  } catch {
    throw new Error("Could not parse Spotify playlist data.");
  }

  if (!entity || !Array.isArray(entity.trackList)) {
    throw new Error("This Spotify playlist is private or has no readable tracks.");
  }

  const title = cleanText(entity.name ?? entity.title) || "Spotify playlist";
  const tracks: SpotifyTrack[] = [];

  for (const item of entity.trackList) {
    // Skip podcast episodes if present
    if (typeof item.uri === "string" && item.uri.startsWith("spotify:episode:")) continue;
    const trackTitle = cleanText(item.title);
    if (!trackTitle) continue;
    const artist = cleanText(item.subtitle);
    const durationSeconds =
      typeof item.duration === "number" && Number.isFinite(item.duration) && item.duration > 0
        ? Math.round(item.duration / 1000)
        : null;
    tracks.push({ title: trackTitle, artist, durationSeconds });
  }

  return {
    id: playlistId,
    title,
    tracks,
    truncated: entity.trackList.length >= SPOTIFY_EMBED_CAP,
  };
}
