import { and, desc, eq, notInArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { createAuth } from "./auth";
import { recentSearch } from "./db/schema";

type Bindings = { Bindings: Env };

const termSchema = z.object({ term: z.string().trim().min(1).max(100) });

async function getUserId(c: Context<Bindings>) {
  const session = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  return session?.user.id ?? null;
}

export const recentSearches = new Hono<Bindings>();

recentSearches.get("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to see your recent searches." }, 401);

  const rows = await drizzle(c.env.DB)
    .select({ term: recentSearch.term })
    .from(recentSearch)
    .where(eq(recentSearch.userId, userId))
    .orderBy(desc(recentSearch.searchedAt))
    .limit(8);

  return c.json({ terms: rows.map((row) => row.term) });
});

recentSearches.post("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to save recent searches." }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = termSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Enter a search term of 1 to 100 characters." }, 400);

  const { term } = parsed.data;
  const termKey = term.toLowerCase();
  const db = drizzle(c.env.DB);

  await db
    .insert(recentSearch)
    .values({ userId, termKey, term, searchedAt: new Date() })
    .onConflictDoUpdate({
      target: [recentSearch.userId, recentSearch.termKey],
      set: { term, searchedAt: new Date() },
    });

  const keep = await db
    .select({ termKey: recentSearch.termKey })
    .from(recentSearch)
    .where(eq(recentSearch.userId, userId))
    .orderBy(desc(recentSearch.searchedAt))
    .limit(8);

  await db
    .delete(recentSearch)
    .where(
      and(
        eq(recentSearch.userId, userId),
        notInArray(
          recentSearch.termKey,
          keep.map((row) => row.termKey),
        ),
      ),
    );

  return c.body(null, 204);
});

recentSearches.delete("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to see your recent searches." }, 401);

  await drizzle(c.env.DB).delete(recentSearch).where(eq(recentSearch.userId, userId));

  return c.body(null, 204);
});
