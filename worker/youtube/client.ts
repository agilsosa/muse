import { Innertube } from "youtubei.js/cf-worker";

const CLIENT_MAX_AGE_MS = 45 * 60 * 1000;

let clientPromise: ReturnType<typeof Innertube.create> | undefined;
let clientCreatedAt = 0;

export function resetClient() {
  clientPromise = undefined;
  clientCreatedAt = 0;
}

export function getClient() {
  const now = Date.now();
  if (clientPromise && now - clientCreatedAt > CLIENT_MAX_AGE_MS) {
    resetClient();
  }

  if (!clientPromise) {
    clientCreatedAt = now;
    const pending = Innertube.create({ retrieve_player: false });
    clientPromise = pending;
    pending.catch(() => {
      // Never poison the Worker isolate with a rejected singleton promise.
      if (clientPromise === pending) {
        resetClient();
      }
    });
  }

  return clientPromise;
}

/**
 * Run an InnerTube call and retry once with a fresh client if the first attempt fails
 * (recovers from stale visitor cookies or transient Cloudflare PoP / YouTube blips).
 */
export async function withClient<T>(fn: (yt: Awaited<ReturnType<typeof Innertube.create>>) => Promise<T>): Promise<T> {
  try {
    return await fn(await getClient());
  } catch {
    resetClient();
    return await fn(await getClient());
  }
}
