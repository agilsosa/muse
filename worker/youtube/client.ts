import { Innertube } from "youtubei.js/cf-worker";

type Client = Awaited<ReturnType<typeof Innertube.create>>;

const CLIENT_MAX_AGE_MS = 30 * 60 * 1000;

let cachedClient: Client | undefined;
let clientCreatedAt = 0;

export function resetClient() {
  cachedClient = undefined;
  clientCreatedAt = 0;
}

async function createLocalClient(): Promise<Client> {
  // Generate session locally with no network calls so concurrent Worker requests
  // never share an in-flight fetch or fail on YouTube sw.js_data / v1/config.
  return Innertube.create({
    retrieve_player: false,
    generate_session_locally: true,
    retrieve_innertube_config: false,
    enable_session_cache: false,
  });
}

export async function getClient(): Promise<Client> {
  const now = Date.now();
  if (cachedClient && now - clientCreatedAt <= CLIENT_MAX_AGE_MS) {
    return cachedClient;
  }

  const client = await createLocalClient();
  cachedClient = client;
  clientCreatedAt = Date.now();
  return client;
}

/**
 * Run an InnerTube call and retry once with a fresh client (new visitor ID)
 * if the first attempt fails.
 */
export async function withClient<T>(fn: (yt: Client) => Promise<T>): Promise<T> {
  try {
    return await fn(await getClient());
  } catch {
    resetClient();
    return await fn(await getClient());
  }
}
