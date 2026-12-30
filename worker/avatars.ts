import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { z } from "zod";
import { getSession } from "./auth";
import {
  AVATAR_DATA_PATTERN,
  AVATAR_ENCODED_LENGTH,
  AVATAR_SIZE,
  cellsToSvgRects,
  decodeAvatarData,
  defaultIdenticonCells,
  isEmptyAvatarData,
  isValidAvatarData,
} from "./avatar-format";
import * as schema from "./db/schema";

type Bindings = { Bindings: Env };

const MAX_BODY_BYTES = 1024;
const SAVE_RATE_LIMIT = 15;
const SAVE_RATE_WINDOW_MS = 60_000;
const saveRateBuckets = new Map<string, number[]>();

const userIdSchema = z.string().regex(/^[A-Za-z0-9_-]{4,64}$/);

const saveAvatarSchema = z.object({
  avatarData: z
    .string()
    .length(AVATAR_ENCODED_LENGTH, "Avatar must be a 16x16 encoded grid.")
    .regex(AVATAR_DATA_PATTERN, "Avatar contains invalid pixel data."),
  expectedVersion: z.number().int().min(0).optional(),
});

function renderAvatarSvg(avatarData: string | null | undefined, fallbackSeed: string): string {
  const cells = isValidAvatarData(avatarData)
    ? decodeAvatarData(avatarData)
    : defaultIdenticonCells(fallbackSeed);

  const rects = cellsToSvgRects(cells);
  const body = rects
    .map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="1" fill="${r.fill}"/>`)
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${AVATAR_SIZE} ${AVATAR_SIZE}" shape-rendering="crispEdges">${body}</svg>`;
}

async function hashAvatarData(avatarData: string): Promise<string> {
  const bytes = new TextEncoder().encode(avatarData);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const arr = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < 6; i += 1) {
    hex += arr[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function checkSaveRateLimit(userId: string): boolean {
  const now = Date.now();
  const prev = saveRateBuckets.get(userId) ?? [];
  const recent = prev.filter((ts) => now - ts < SAVE_RATE_WINDOW_MS);
  if (recent.length >= SAVE_RATE_LIMIT) {
    saveRateBuckets.set(userId, recent);
    return false;
  }
  recent.push(now);
  saveRateBuckets.set(userId, recent);
  return true;
}

function avatarPath(userId: string, version: number | null | undefined): string {
  const v = typeof version === "number" && version > 0 ? version : 0;
  return `/api/avatars/${encodeURIComponent(userId)}?v=${v}`;
}

export const avatars = new Hono<Bindings>();

avatars.get("/me", async (c) => {
  const session = await getSession(c);
  if (!session?.user) return c.json({ error: "Sign in to manage your avatar." }, 401);

  const db = drizzle(c.env.DB, { schema });
  const row = await db
    .select({
      avatarData: schema.user.avatar_data,
      avatarVersion: schema.user.avatar_version,
      avatarHash: schema.user.avatar_hash,
    })
    .from(schema.user)
    .where(eq(schema.user.id, session.user.id))
    .get();

  const avatarVersion = row?.avatarVersion ?? 0;
  return c.json({
    avatarData: row?.avatarData ?? null,
    avatarVersion,
    avatarHash: row?.avatarHash ?? null,
    url: avatarPath(session.user.id, avatarVersion),
  });
});

avatars.put("/me", async (c) => {
  const session = await getSession(c);
  if (!session?.user) return c.json({ error: "Sign in to update your avatar." }, 401);

  const contentLength = Number(c.req.header("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return c.json({ error: "Avatar payload is too large. Image uploads are not allowed." }, 413);
  }

  const rawText = await c.req.text();
  if (new TextEncoder().encode(rawText).byteLength > MAX_BODY_BYTES) {
    return c.json({ error: "Avatar payload is too large. Image uploads are not allowed." }, 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = saveAvatarSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid avatar format." },
      400,
    );
  }

  if (isEmptyAvatarData(parsed.data.avatarData)) {
    return c.json({ error: "Draw at least one pixel, or use Reset to clear your avatar." }, 400);
  }

  if (!checkSaveRateLimit(session.user.id)) {
    return c.json({ error: "Too many avatar updates. Wait a moment and try again." }, 429);
  }

  const db = drizzle(c.env.DB, { schema });
  const avatarHash = await hashAvatarData(parsed.data.avatarData);

  const whereClause =
    parsed.data.expectedVersion !== undefined
      ? and(
          eq(schema.user.id, session.user.id),
          sql`COALESCE(${schema.user.avatar_version}, 0) = ${parsed.data.expectedVersion}`,
        )
      : eq(schema.user.id, session.user.id);

  const updated = await db
    .update(schema.user)
    .set({
      avatar_data: parsed.data.avatarData,
      avatar_hash: avatarHash,
      avatar_version: sql`COALESCE(${schema.user.avatar_version}, 0) + 1`,
    })
    .where(whereClause)
    .returning({
      avatarVersion: schema.user.avatar_version,
      avatarHash: schema.user.avatar_hash,
      avatarData: schema.user.avatar_data,
    })
    .get();

  if (!updated) {
    const current = await db
      .select({
        avatarData: schema.user.avatar_data,
        avatarVersion: schema.user.avatar_version,
        avatarHash: schema.user.avatar_hash,
      })
      .from(schema.user)
      .where(eq(schema.user.id, session.user.id))
      .get();

    return c.json(
      {
        error: "Your avatar was updated in another tab. Reload to see the latest version.",
        avatarData: current?.avatarData ?? null,
        avatarVersion: current?.avatarVersion ?? 0,
        avatarHash: current?.avatarHash ?? null,
      },
      409,
    );
  }

  const nextVersion = updated.avatarVersion ?? 1;
  return c.json({
    avatarData: updated.avatarData,
    avatarVersion: nextVersion,
    avatarHash: updated.avatarHash,
    url: avatarPath(session.user.id, nextVersion),
  });
});

avatars.delete("/me", async (c) => {
  const session = await getSession(c);
  if (!session?.user) return c.json({ error: "Sign in to reset your avatar." }, 401);

  if (!checkSaveRateLimit(session.user.id)) {
    return c.json({ error: "Too many avatar updates. Wait a moment and try again." }, 429);
  }

  const db = drizzle(c.env.DB, { schema });
  const updated = await db
    .update(schema.user)
    .set({
      avatar_data: null,
      avatar_hash: null,
      avatar_version: sql`COALESCE(${schema.user.avatar_version}, 0) + 1`,
    })
    .where(eq(schema.user.id, session.user.id))
    .returning({ avatarVersion: schema.user.avatar_version })
    .get();

  const nextVersion = updated?.avatarVersion ?? 1;
  return c.json({
    avatarData: null,
    avatarVersion: nextVersion,
    avatarHash: null,
    url: avatarPath(session.user.id, nextVersion),
  });
});

avatars.get("/:userId", async (c) => {
  const parsedId = userIdSchema.safeParse(c.req.param("userId"));
  if (!parsedId.success) {
    return c.json({ error: "Invalid user id." }, 400);
  }
  const userId = parsedId.data;
  const requestedV = c.req.query("v");

  const cache = typeof caches !== "undefined" ? (caches as unknown as { default?: Cache }).default : undefined;
  const cacheKey = requestedV ? new Request(c.req.url, { method: "GET" }) : null;

  if (cache && cacheKey) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }

  const db = drizzle(c.env.DB, { schema });
  const row = await db
    .select({
      avatarData: schema.user.avatar_data,
      avatarVersion: schema.user.avatar_version,
      avatarHash: schema.user.avatar_hash,
    })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .get();

  const version = row?.avatarVersion ?? 0;
  const hash = row?.avatarHash ?? null;
  const svg = renderAvatarSvg(row?.avatarData, userId);

  const isExactVersionMatch =
    Boolean(row) &&
    Boolean(requestedV) &&
    (requestedV === String(version) || (hash !== null && requestedV === hash));

  const etag = `"${userId}-${version}-${hash ?? "default"}"`;
  if (c.req.header("if-none-match") === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": isExactVersionMatch
          ? "public, max-age=31536000, immutable"
          : "public, max-age=60, must-revalidate",
      },
    });
  }

  const response = new Response(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      ETag: etag,
      "Cache-Control": isExactVersionMatch
        ? "public, max-age=31536000, immutable"
        : "public, max-age=60, must-revalidate",
    },
  });

  if (cache && cacheKey && isExactVersionMatch) {
    c.executionCtx.waitUntil(cache.put(cacheKey, response.clone()));
  }

  return response;
});
