import { eq, lt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { youtubeCache } from "../db/schema";

const MAX_STALE_MS = 24 * 60 * 60 * 1000;

export type CachedLookup<T> = {
  fresh: T | null;
  stale: T | null;
};

/**
 * Read a cached JSON payload from D1.
 * Returns `fresh` when within `expiresAt`, or `stale` (up to 24h old) so callers
 * can serve stale-if-error when YouTube rate-limits a Worker PoP.
 */
export async function readYoutubeCache<T>(dbBinding: D1Database, cacheKey: string): Promise<CachedLookup<T>> {
  try {
    const db = drizzle(dbBinding);
    const [row] = await db
      .select({
        payload: youtubeCache.payload,
        updatedAt: youtubeCache.updatedAt,
        expiresAt: youtubeCache.expiresAt,
      })
      .from(youtubeCache)
      .where(eq(youtubeCache.cacheKey, cacheKey))
      .limit(1);

    if (!row) return { fresh: null, stale: null };

    const now = Date.now();
    const parsed = JSON.parse(row.payload) as T;
    if (row.expiresAt > now) {
      return { fresh: parsed, stale: parsed };
    }
    if (now - row.updatedAt <= MAX_STALE_MS) {
      return { fresh: null, stale: parsed };
    }
    return { fresh: null, stale: null };
  } catch {
    return { fresh: null, stale: null };
  }
}

export async function writeYoutubeCache<T>(
  dbBinding: D1Database,
  cacheKey: string,
  value: T,
  ttlMs: number,
): Promise<void> {
  try {
    const db = drizzle(dbBinding);
    const now = Date.now();
    const payload = JSON.stringify(value);
    const expiresAt = now + ttlMs;

    await db
      .insert(youtubeCache)
      .values({ cacheKey, payload, updatedAt: now, expiresAt })
      .onConflictDoUpdate({
        target: youtubeCache.cacheKey,
        set: { payload, updatedAt: now, expiresAt },
      });

    // Opportunistic prune (~2% of writes) so stale entries don't grow unbounded.
    if (Math.random() < 0.02) {
      const pruneBefore = now - MAX_STALE_MS;
      await db.delete(youtubeCache).where(lt(youtubeCache.updatedAt, pruneBefore));
    }
  } catch {
    // Best-effort cache write; never fail the request.
  }
}
