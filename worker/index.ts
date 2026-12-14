import { Hono } from "hono";
import { z } from "zod";
import { createAuth } from "./auth";
import { likes } from "./likes";
import { playlists } from "./playlists";
import { searchVideos } from "./youtube/search";

const searchSchema = z.object({
  q: z.string().trim().min(1).max(100),
});

const app = new Hono<{ Bindings: Env }>().basePath("/api");

app.on(["GET", "POST"], "/auth/*", (c) => createAuth(c.env).handler(c.req.raw));

app.route("/playlists", playlists);
app.route("/likes", likes);

app.get("/search", async (c) => {
  const parsed = searchSchema.safeParse({ q: c.req.query("q") });
  if (!parsed.success) {
    return c.json({ error: "Enter a search term of 1 to 100 characters." }, 400);
  }

  try {
    return c.json({ videos: await searchVideos(parsed.data.q) });
  } catch (error) {
    console.error("search failed", error);
    return c.json({ error: "Search is unavailable right now. Try again." }, 502);
  }
});

export default app;
