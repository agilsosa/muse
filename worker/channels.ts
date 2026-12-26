import { Hono } from "hono";
import { z } from "zod";
import { channelPage } from "./youtube/channel";

type Bindings = { Bindings: Env };

const idSchema = z.string().regex(/^[\w-]{10,64}$/);
const querySchema = z.object({
  offset: z.coerce.number().int().min(0).max(500).default(0),
  tab: z.enum(["videos", "live", "playlists"]).default("videos"),
  sort: z.enum(["latest", "popular", "oldest"]).default("latest"),
  q: z.string().trim().min(1).max(100).optional(),
});

export const channels = new Hono<Bindings>();

channels.get("/:id", async (c) => {
  const id = idSchema.safeParse(c.req.param("id"));
  const params = querySchema.safeParse({
    offset: c.req.query("offset"),
    tab: c.req.query("tab") || undefined,
    sort: c.req.query("sort") || undefined,
    q: c.req.query("q") || undefined,
  });
  if (!id.success || !params.success) return c.json({ error: "Channel not found." }, 404);

  try {
    const page = await channelPage(id.data, params.data.offset, {
      tab: params.data.tab,
      sort: params.data.sort,
      query: params.data.q ?? null,
    });
    if (!page) return c.json({ error: "Channel not found." }, 404);
    return c.json(page);
  } catch (error) {
    console.error("channel failed", error);
    return c.json({ error: "This channel is unavailable right now. Try again." }, 502);
  }
});
