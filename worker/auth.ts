import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/auth-schema";

export const createAuth = (env: Env) =>
  betterAuth({
    database: drizzleAdapter(drizzle(env.DB), { provider: "sqlite", schema }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    emailAndPassword: { enabled: true },
    // settings has no re-auth step, so a session older than 24h must still list and delete.
    session: { freshAge: 0 },
    user: { deleteUser: { enabled: true } },
  });
