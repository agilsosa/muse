export type ParsedGif =
  | { kind: "direct"; imageUrl: string; sourceUrl: string }
  | { kind: "resolve"; pageUrl: string; sourceUrl: string };

export type ResolvedGif = {
  url: string;
  width: number | null;
  height: number | null;
  alt: string;
};

const DIRECT_MEDIA_HOST_PATTERNS = [
  /^(?:i|media[0-4]?)\.giphy\.com$/,
  /^(?:c|media\d*)\.tenor\.com$/,
  /^(?:static|media|cdn)\d*\.klipy\.com$/,
];

const RESOLVABLE_HOSTS = new Set([
  "tenor.com",
  "www.tenor.com",
  "klipy.com",
  "www.klipy.com",
  "gph.is",
]);

const GIPHY_PAGE_HOSTS = new Set(["giphy.com", "www.giphy.com"]);

const MEDIA_EXT_PATTERN = /\.(?:gif|webp)$/i;
const GIPHY_ID_PATTERN = /^[A-Za-z0-9]{6,32}$/;
const URL_TOKEN_PATTERN = /https:\/\/[^\s<>()]+/i;

export function isAllowedGifMediaUrl(rawUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  if (!DIRECT_MEDIA_HOST_PATTERNS.some((pattern) => pattern.test(host))) {
    return false;
  }
  return MEDIA_EXT_PATTERN.test(url.pathname);
}

export function isResolvableGifPageUrl(rawUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  if (!RESOLVABLE_HOSTS.has(host)) return false;

  const path = url.pathname;
  if (host === "gph.is") {
    return path.length > 1;
  }
  if (host === "tenor.com" || host === "www.tenor.com") {
    return (
      /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/view\//i.test(path) ||
      /^\/[A-Za-z0-9_-]+\.gif$/i.test(path)
    );
  }
  if (host === "klipy.com" || host === "www.klipy.com") {
    return path.startsWith("/gifs/") || path.startsWith("/stickers/");
  }
  return false;
}

function parseGiphyPageId(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (!GIPHY_PAGE_HOSTS.has(host)) return null;

  const segments = url.pathname.split("/").filter(Boolean);
  if (segments.length < 2) return null;

  const [section, target] = segments;
  if (section === "embed" || section === "media") {
    return GIPHY_ID_PATTERN.test(target) ? target : null;
  }

  if (section === "gifs" || section === "stickers") {
    const id = target.includes("-") ? target.slice(target.lastIndexOf("-") + 1) : target;
    return GIPHY_ID_PATTERN.test(id) ? id : null;
  }

  return null;
}

export function parseGifUrl(rawUrl: string): ParsedGif | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }

  if (url.protocol !== "https:") return null;

  if (isAllowedGifMediaUrl(url.toString())) {
    const clean = `${url.origin}${url.pathname}`;
    return { kind: "direct", imageUrl: clean, sourceUrl: url.toString() };
  }

  const giphyId = parseGiphyPageId(url);
  if (giphyId) {
    return {
      kind: "direct",
      imageUrl: `https://i.giphy.com/media/${giphyId}/giphy.gif`,
      sourceUrl: url.toString(),
    };
  }

  if (isResolvableGifPageUrl(url.toString())) {
    return {
      kind: "resolve",
      pageUrl: `${url.origin}${url.pathname}`,
      sourceUrl: url.toString(),
    };
  }

  return null;
}

export function extractChatGif(text: string): { caption: string; gif: ParsedGif } | null {
  const match = URL_TOKEN_PATTERN.exec(text);
  if (!match) return null;

  const rawToken = match[0].replace(/[.,!?;:]+$/, "");
  const gif = parseGifUrl(rawToken);
  if (!gif) return null;

  const before = text.slice(0, match.index);
  const after = text.slice(match.index + rawToken.length);
  const caption = `${before}${after}`.replace(/\s+/g, " ").trim();

  return { caption, gif };
}
