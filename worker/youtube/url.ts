// InnerTube sometimes returns protocol-relative image URLs; the browser blocks them over http.
export function httpsUrl(url: string | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  return trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;
}

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const BLOCKED_TITLE_PATTERN = /^(\[?(deleted|private) video\]?|mix\s*[-–—:])/i;
const BAD_THUMBNAIL_PATTERN = /(no_thumbnail|placeholder|transparent\.png|pixel\.gif)/i;

export function isYouTubeVideoId(value: unknown): value is string {
  return typeof value === "string" && VIDEO_ID_PATTERN.test(value);
}

export function isUsableThumbnail(url: string | null): url is string {
  if (!url) return false;
  if (!url.startsWith("https://") && !url.startsWith("http://")) return false;
  return !BAD_THUMBNAIL_PATTERN.test(url);
}

export function isPlayableTitle(title: string | null): title is string {
  if (!title) return false;
  const clean = title.trim();
  if (!clean || clean === "Untitled") return false;
  return !BLOCKED_TITLE_PATTERN.test(clean);
}
