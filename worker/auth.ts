import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { username } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/auth-schema";

const usernamePattern = /^[A-Za-z0-9_]{3,24}$/;

function isLocalUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const { hostname } = new URL(raw);
    return hostname === "localhost" || hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

export const createAuth = (env: Env) => {
  const db = drizzle(env.DB);
  return betterAuth({
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins: isLocalUrl(env.BETTER_AUTH_URL)
      ? ["http://localhost:*", "http://127.0.0.1:*"]
      : undefined,
    emailAndPassword: { enabled: true },
    // settings has no re-auth step, so a session older than 24h must still list and delete.
    session: { freshAge: 0 },
    user: { deleteUser: { enabled: true } },
    databaseHooks: {
      user: {
        create: {
          before: async (userData) => {
            const rawUsername =
              typeof userData.username === "string" ? userData.username.toLowerCase() : null;
            const rawDisplay =
              typeof userData.displayUsername === "string" ? userData.displayUsername : null;
            if (rawDisplay !== null) {
              if (!rawUsername || rawDisplay.toLowerCase() !== rawUsername) {
                throw new APIError("BAD_REQUEST", {
                  message: "Display username must match username.",
                });
              }
            }
            return { data: userData };
          },
        },
        update: {
          before: async (userData, context) => {
            const hasUsername = typeof userData.username === "string";
            const hasDisplay = typeof userData.displayUsername === "string";
            if (!hasDisplay) return { data: userData };

            let canonical = hasUsername ? (userData.username as string).toLowerCase() : null;
            if (!canonical) {
              const userId = context?.context?.session?.user?.id;
              if (userId) {
                const [existing] = await db
                  .select({ username: schema.user.username })
                  .from(schema.user)
                  .where(eq(schema.user.id, userId))
                  .limit(1);
                canonical = existing?.username ?? null;
              }
            }

            if (!canonical || (userData.displayUsername as string).toLowerCase() !== canonical) {
              throw new APIError("BAD_REQUEST", {
                message: "Display username must match username.",
              });
            }
            return { data: userData };
          },
        },
      },
    },
    plugins: [
      username({
        minUsernameLength: 3,
        maxUsernameLength: 24,
        usernameValidator: (value) => usernamePattern.test(value),
        displayUsernameValidator: (value) => usernamePattern.test(value),
      }),
    ],
  });
};
