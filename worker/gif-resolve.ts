import { Hono } from "hono";
import { z } from "zod";
import {
  isAllowedGifMediaUrl,
  isResolvableGifPageUrl,
  parseGifUrl,
  type ResolvedGif,
} from "./gif-url";

const MAX_HTML_BYTES = 64 * 1024;
const FETCH_TIMEOUT_MS = 4_000;
const CACHE_TTL_SECONDS = 24 * 60 * 60;

const resolveQuerySchema = z.object({
  url: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine(isResolvableGifPageUrl, "Unsupported GIF link."),
});

function decodeHtmlEntities(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function extractMetaContent(html: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta\\s+[^>]*?(?:property|name)=["']${escaped}["'][^>]*?content=["']([^"']+)["'][^>]*?>`,
      "i",
    ),
    new RegExp(
      `<meta\\s+[^>]*?content=["']([^"']+)["'][^>]*?(?:property|name)=["']${escaped}["'][^>]*?>`,
      "i",
    ),
  ];

  for (const pattern of patterns) {
    const match = pattern.exec(html);
    if (match?.[1]) return decodeHtmlEntities(match[1].trim());
  }
  return null;
}

function parseDimension(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 2000) return null;
  return parsed;
}

async function readHeadHtml(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";

  const decoder = new TextDecoder();
  let html = "";
  let totalBytes = 0;

  try {
    while (totalBytes < MAX_HTML_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      html += decoder.decode(value, { stream: true });
      if (html.toLowerCase().includes("</head>")) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  return html;
}

async function resolveGifPage(pageUrl: string): Promise<ResolvedGif | null> {
  const response = await fetch(pageUrl, {
    redirect: "follow",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      accept: "text/html,application/xhtml+xml",
      "user-agent": "Mozilla/5.0 (compatible; muse-gif-unfurl/1.0)",
    },
  });

  if (!response.ok) return null;

  // Handle short links (e.g. gph.is) that redirect directly to a GIPHY page or CDN media URL.
  const finalParsed = parseGifUrl(response.url);
  if (finalParsed?.kind === "direct") {
    return {
      url: finalParsed.imageUrl,
      width: null,
      height: null,
      alt: "GIF",
    };
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.startsWith("image/") && isAllowedGifMediaUrl(response.url)) {
    return {
      url: response.url,
      width: null,
      height: null,
      alt: "GIF",
    };
  }

  if (!isResolvableGifPageUrl(response.url)) {
    return null;
  }

  const html = await readHeadHtml(response);
  const ogImage = extractMetaContent(html, "og:image") ?? extractMetaContent(html, "twitter:image");
  if (!ogImage || !isAllowedGifMediaUrl(ogImage)) {
    return null;
  }

  const width = parseDimension(extractMetaContent(html, "og:image:width"));
  const height = parseDimension(extractMetaContent(html, "og:image:height"));
  const rawTitle = extractMetaContent(html, "og:title") ?? "GIF";
  const alt = rawTitle.slice(0, 140) || "GIF";

  return { url: ogImage, width, height, alt };
}

export const gifs = new Hono<{ Bindings: Env }>();

gifs.get("/resolve", async (c) => {
  const parsed = resolveQuerySchema.safeParse({ url: c.req.query("url") });
  if (!parsed.success) {
    return c.json({ error: "Unsupported GIF link." }, 400);
  }

  const targetUrl = parsed.data.url;
  const cacheKey = new Request(
    `https://muse-gif-cache.internal/resolve?url=${encodeURIComponent(targetUrl)}`,
  );

  let cache: Cache | null = null;
  try {
    cache = await caches.open("muse-gif-resolve");
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  } catch {
    cache = null;
  }

  try {
    const resolved = await resolveGifPage(targetUrl);
    if (!resolved) {
      return c.json({ error: "Could not load GIF preview." }, 404);
    }

    const response = c.json(resolved, 200, {
      "Cache-Control": `public, max-age=${CACHE_TTL_SECONDS}`,
    });

    if (cache) {
      try {
        c.executionCtx.waitUntil(cache.put(cacheKey, response.clone()));
      } catch {
        // Ignore cache write failures.
      }
    }

    return response;
  } catch (error) {
    console.error("gif resolve failed", error);
    return c.json({ error: "Could not load GIF preview." }, 502);
  }
});
