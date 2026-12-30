import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { deviceAuthorization } from "better-auth/plugins/device-authorization";
import { twoFactor } from "better-auth/plugins/two-factor";
import { username } from "better-auth/plugins/username";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { Context } from "hono";
import { finalizeEnrollmentAfterVerification, resolveEnrollmentTicketUser } from "./auth-tickets";
import * as schema from "./db/schema";

export const usernamePattern = /^[A-Za-z0-9_]{3,24}$/;

export function isLocalUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const { hostname } = new URL(raw);
    return hostname === "localhost" || hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

export const createAuth = (
  env: Env,
  ctx?: { waitUntil: (promise: Promise<unknown>) => void },
) => {
  const db = drizzle(env.DB, { schema });
  const isLocal = isLocalUrl(env.BETTER_AUTH_URL);
  const rpID = env.PASSKEY_RP_ID || new URL(env.BETTER_AUTH_URL).hostname;
  const origin = env.PASSKEY_ORIGIN || env.BETTER_AUTH_URL;

  return betterAuth({
    appName: "muse",
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins: isLocal
      ? ["http://localhost:5173", "http://127.0.0.1:5173"]
      : [origin],

    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 10,
      maxPasswordLength: 128,
    },

    session: {
      expiresIn: 60 * 60 * 24 * 14,
      updateAge: 60 * 60 * 24,
      // Allow managing account/security settings without blocking on 24h staleness;
      // destructive operations are protected in UI and by our safe-delete guard.
      freshAge: 0,
    },

    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/username": { window: 60, max: 5 },
        "/sign-in/email": { window: 60, max: 5 },
        "/passkey/verify-authentication": { window: 60, max: 10 },
        "/two-factor/verify-totp": { window: 60, max: 5 },
        "/two-factor/verify-backup-code": { window: 60, max: 5 },
        "/device/code": { window: 60, max: 10 },
        "/device/token": { window: 10, max: 4 },
      },
    },

    advanced: {
      useSecureCookies: !isLocal,
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip"],
        ipv6Subnet: 64,
        disableIpTracking: false,
      },
      backgroundTasks: ctx
        ? { handler: (promise) => ctx.waitUntil(promise) }
        : undefined,
    },

    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/device/token" && ctx.context.newSession) {
          await setSessionCookie(ctx, ctx.context.newSession);
        }
      }),
    },

    user: {
      deleteUser: { enabled: true },
      additionalFields: {
        avatarData: {
          type: "string",
          required: false,
          input: false,
          fieldName: "avatar_data",
        },
        avatarVersion: {
          type: "number",
          required: false,
          defaultValue: 0,
          input: false,
          fieldName: "avatar_version",
        },
        avatarHash: {
          type: "string",
          required: false,
          input: false,
          fieldName: "avatar_hash",
        },
      },
    },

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
      passkey({
        rpID,
        rpName: "muse",
        origin,
        authenticatorSelection: {
          residentKey: "required",
          userVerification: "preferred",
        },
        registration: {
          requireSession: false,
          resolveUser: async ({ ctx: reqCtx }) => {
            const cookieHeader =
              reqCtx.headers?.get("cookie") ?? reqCtx.request?.headers.get("cookie");
            return resolveEnrollmentTicketUser(db, cookieHeader);
          },
          afterVerification: async ({ ctx: reqCtx }) => {
            const cookieHeader =
              reqCtx.headers?.get("cookie") ?? reqCtx.request?.headers.get("cookie");
            return finalizeEnrollmentAfterVerification(db, cookieHeader);
          },
        },
      }),
      twoFactor({
        issuer: "muse",
        allowPasswordless: true,
        totpOptions: {
          digits: 6,
          period: 30,
          allowPasswordless: true,
        },
        backupCodeOptions: {
          amount: 10,
          length: 10,
          storeBackupCodes: "encrypted",
          allowPasswordless: true,
        },
        accountLockout: {
          enabled: true,
          maxFailedAttempts: 10,
          durationSeconds: 900,
        },
      }),
      username({
        minUsernameLength: 3,
        maxUsernameLength: 24,
        usernameValidator: (value) => usernamePattern.test(value),
        displayUsernameValidator: (value) => usernamePattern.test(value),
      }),
      deviceAuthorization({
        verificationUri: "/device",
        expiresIn: "10m",
        interval: "5s",
        userCodeLength: 8,
        validateClient: (clientId) =>
          clientId === "muse-tv" || clientId === "muse-web-secondary",
      }),
    ],
  });
};

export function getSession(c: Context<{ Bindings: Env }>) {
  return createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
}

export async function getSessionUserId(c: Context<{ Bindings: Env }>) {
  return (await getSession(c))?.user.id ?? null;
}
