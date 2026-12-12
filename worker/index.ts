import { Hono } from "hono";
import { Innertube } from "youtubei.js/cf-worker";
import { createAuth } from "./auth";

const app = new Hono<{ Bindings: Env }>().basePath("/api");

app.on(["GET", "POST"], "/auth/*", (c) => createAuth(c.env).handler(c.req.raw));

app.get("/search", async (c) => {
  try {
    const yt = await Innertube.create({ retrieve_player: false });
    const result = await yt.search(c.req.query("q") ?? "lofi", { type: "video" });
    return c.json({ count: result.videos.length });
  } catch (error) {
    return c.json({ error: String(error) }, 502);
  }
});

export default app;
