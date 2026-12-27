import { hashPassword, symmetricDecrypt, verifyPassword } from "better-auth/crypto";
import { and, count, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { z } from "zod";
import { createAuth, isLocalUrl, usernamePattern } from "./auth";
import {
  buildEnrollmentCookie,
  cancelPendingSignupTicket,
  clearEnrollmentCookie,
  generateRecoveryCodes,
  hmacSha256Hex,
  issueEnrollmentTicket,
  issuePendingSignupTicket,
  normalizeRecoveryCode,
  reclaimOrphanedSignupUser,
  verifyTotpCode,
} from "./auth-tickets";
import * as schema from "./db/schema";

const signupBeginSchema = z.object({
  name: z.string().trim().min(1).max(60),
  username: z
    .string()
    .trim()
    .regex(usernamePattern, "Use 3 to 24 letters, numbers, or underscores."),
});

const recoverSchema = z.discriminatedUnion("method", [
  z.object({
    method: z.literal("recovery_code"),
    username: z.string().trim().min(3).max(24),
    code: z.string().trim().min(8).max(32),
  }),
  z.object({
    method: z.literal("totp"),
    username: z.string().trim().min(3).max(24),
    code: z.string().trim().regex(/^\d{6}$/, "Enter a 6-digit authenticator code."),
  }),
]);

const safeDeletePasskeySchema = z.object({
  id: z.string().min(1),
});

const setPasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128).optional(),
  newPassword: z.string().min(10, "Password must be at least 10 characters.").max(128),
});

async function requireSession(c: {
  env: Env;
  executionCtx: { waitUntil: (promise: Promise<unknown>) => void };
  req: { raw: Request };
}) {
  const session = await createAuth(c.env, c.executionCtx).api.getSession({
    headers: c.req.raw.headers,
  });
  return session ?? null;
}

/**
 * Simple D1-backed IP rate limiter for custom auth-recovery endpoints.
 * Uses Cloudflare's cf-connecting-ip header.
 */
async function checkIpRateLimit(
  db: ReturnType<typeof drizzle<typeof schema>>,
  req: Request,
  bucket: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<boolean> {
  const ip = req.headers.get("cf-connecting-ip") ?? "local";
  const key = `auth-recovery:${bucket}:${ip}`;
  const now = Date.now();
  const windowMs = windowSeconds * 1000;

  const [existing] = await db
    .select()
    .from(schema.rateLimit)
    .where(eq(schema.rateLimit.key, key))
    .limit(1);

  if (!existing) {
    await db
      .insert(schema.rateLimit)
      .values({ id: crypto.randomUUID(), key, count: 1, lastRequest: now })
      .onConflictDoNothing();
    return true;
  }

  if (now - existing.lastRequest >= windowMs) {
    await db
      .update(schema.rateLimit)
      .set({ count: 1, lastRequest: now })
      .where(eq(schema.rateLimit.id, existing.id));
    return true;
  }

  if (existing.count >= maxRequests) {
    return false;
  }

  await db
    .update(schema.rateLimit)
    .set({ count: existing.count + 1, lastRequest: now })
    .where(eq(schema.rateLimit.id, existing.id));
  return true;
}

export const authRecovery = new Hono<{ Bindings: Env }>();

/**
 * Passkey-first signup step 1:
 * Validates username availability and issues a short-lived HttpOnly signup ticket
 * WITHOUT creating a user row yet. The user row is only created inside Better Auth's
 * passkey `afterVerification` hook once WebAuthn registration actually succeeds.
 */
authRecovery.post("/signup/begin", async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const allowed = await checkIpRateLimit(db, c.req.raw, "signup", 10, 60);
  if (!allowed) {
    return c.json({ error: "Too many attempts. Try again in a minute." }, 429);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = signupBeginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid input." }, 400);
  }

  const { name, username: displayUsername } = parsed.data;
  const canonicalUsername = displayUsername.toLowerCase();

  // Check if username is already taken (reclaiming any orphaned incomplete passkey signup)
  const [existing] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.username, canonicalUsername))
    .limit(1);

  if (existing) {
    const reclaimed = await reclaimOrphanedSignupUser(db, { userId: existing.id });
    if (!reclaimed) {
      return c.json({ error: "That username is taken." }, 409);
    }
  }

  const userId = crypto.randomUUID();
  const ticketToken = await issuePendingSignupTicket(
    db,
    { userId, name, username: canonicalUsername, displayUsername },
    300,
  );
  const secure = !isLocalUrl(c.env.BETTER_AUTH_URL);
  c.header("Set-Cookie", buildEnrollmentCookie(ticketToken, 300, secure));

  return c.json({ ok: true, userId, username: displayUsername });
});

/**
 * Passkey-first signup abort/cleanup:
 * Deletes any pending signup ticket and cleans up any orphaned user row if
 * WebAuthn registration was cancelled or failed.
 */
authRecovery.post("/signup/cancel", async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await cancelPendingSignupTicket(db, c.req.header("cookie"));
  const secure = !isLocalUrl(c.env.BETTER_AUTH_URL);
  c.header("Set-Cookie", clearEnrollmentCookie(secure));
  return c.json({ ok: true });
});

/**
 * Security summary for Settings -> Security tab.
 */
authRecovery.get("/security-summary", async (c) => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: "Unauthorized." }, 401);

  const db = drizzle(c.env.DB, { schema });
  const userId = session.user.id;

  const [[passkeyRow], [credRow], [recoveryRow], [userRow]] = await Promise.all([
    db.select({ total: count() }).from(schema.passkey).where(eq(schema.passkey.userId, userId)),
    db
      .select({ id: schema.account.id })
      .from(schema.account)
      .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, "credential")))
      .limit(1),
    db
      .select({ remaining: count() })
      .from(schema.recoveryCode)
      .where(and(eq(schema.recoveryCode.userId, userId), isNull(schema.recoveryCode.usedAt))),
    db
      .select({ twoFactorEnabled: schema.user.twoFactorEnabled })
      .from(schema.user)
      .where(eq(schema.user.id, userId))
      .limit(1),
  ]);

  return c.json({
    passkeyCount: passkeyRow?.total ?? 0,
    hasPassword: Boolean(credRow),
    recoveryCodesRemaining: recoveryRow?.remaining ?? 0,
    twoFactorEnabled: Boolean(userRow?.twoFactorEnabled),
  });
});

/**
 * Generates 10 single-use recovery codes, stores HMAC-SHA-256 hashes in D1,
 * and returns plaintext codes once.
 */
authRecovery.post("/codes/regenerate", async (c) => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: "Unauthorized." }, 401);

  const db = drizzle(c.env.DB, { schema });
  const userId = session.user.id;
  const codes = generateRecoveryCodes(10);
  const now = new Date();

  const rows = await Promise.all(
    codes.map(async (code) => ({
      id: crypto.randomUUID(),
      userId,
      codeHash: await hmacSha256Hex(c.env.BETTER_AUTH_SECRET, normalizeRecoveryCode(code)),
      usedAt: null,
      createdAt: now,
    })),
  );

  await db.delete(schema.recoveryCode).where(eq(schema.recoveryCode.userId, userId));
  await db.insert(schema.recoveryCode).values(rows);

  return c.json({ codes });
});

/**
 * Passkey-loss account recovery (no email/SMS).
 * Verifies either a single-use HMAC-SHA-256 recovery code (burned atomically)
 * or an offline TOTP code, then sets a short-lived HttpOnly enrollment ticket cookie
 * so the user can enroll a replacement passkey.
 */
authRecovery.post("/recover", async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const allowed = await checkIpRateLimit(db, c.req.raw, "recover", 5, 60);
  if (!allowed) {
    return c.json({ error: "Too many recovery attempts. Try again in a minute." }, 429);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = recoverSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid recovery request." }, 400);
  }

  const canonicalUsername = parsed.data.username.toLowerCase();
  const [foundUser] = await db
    .select({ id: schema.user.id, username: schema.user.username })
    .from(schema.user)
    .where(eq(schema.user.username, canonicalUsername))
    .limit(1);

  if (!foundUser) {
    return c.json({ error: "Invalid username or code." }, 401);
  }

  if (parsed.data.method === "recovery_code") {
    const normalized = normalizeRecoveryCode(parsed.data.code);
    const codeHash = await hmacSha256Hex(c.env.BETTER_AUTH_SECRET, normalized);

    // Atomic single-use burn: only succeeds if usedAt is still NULL
    const burned = await db
      .update(schema.recoveryCode)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(schema.recoveryCode.userId, foundUser.id),
          eq(schema.recoveryCode.codeHash, codeHash),
          isNull(schema.recoveryCode.usedAt),
        ),
      )
      .returning({ id: schema.recoveryCode.id });

    if (burned.length === 0) {
      return c.json({ error: "Invalid username or code." }, 401);
    }
  } else {
    const [tf] = await db
      .select()
      .from(schema.twoFactor)
      .where(and(eq(schema.twoFactor.userId, foundUser.id), eq(schema.twoFactor.verified, true)))
      .limit(1);

    if (!tf) {
      return c.json({ error: "Invalid username or code." }, 401);
    }

    const now = new Date();
    if (tf.lockedUntil && tf.lockedUntil > now) {
      return c.json({ error: "Too many failed attempts. Try again later." }, 429);
    }

    const decryptedSecret = await symmetricDecrypt({
      key: c.env.BETTER_AUTH_SECRET,
      data: tf.secret,
    });
    const valid = await verifyTotpCode(decryptedSecret, parsed.data.code);

    if (!valid) {
      const nextFailures = (tf.failedVerificationCount ?? 0) + 1;
      const lockedUntil = nextFailures >= 10 ? new Date(now.getTime() + 15 * 60 * 1000) : null;
      await db
        .update(schema.twoFactor)
        .set({ failedVerificationCount: nextFailures, lockedUntil })
        .where(eq(schema.twoFactor.id, tf.id));
      return c.json({ error: "Invalid username or code." }, 401);
    }

    if ((tf.failedVerificationCount ?? 0) > 0 || tf.lockedUntil) {
      await db
        .update(schema.twoFactor)
        .set({ failedVerificationCount: 0, lockedUntil: null })
        .where(eq(schema.twoFactor.id, tf.id));
    }
  }

  const [remainingRow] = await db
    .select({ remaining: count() })
    .from(schema.recoveryCode)
    .where(and(eq(schema.recoveryCode.userId, foundUser.id), isNull(schema.recoveryCode.usedAt)));

  const ticketToken = await issueEnrollmentTicket(db, foundUser.id, "recovery", 600);
  const secure = !isLocalUrl(c.env.BETTER_AUTH_URL);
  c.header("Set-Cookie", buildEnrollmentCookie(ticketToken, 600, secure));

  return c.json({
    ok: true,
    recoveryCodesRemaining: remainingRow?.remaining ?? 0,
  });
});

/**
 * Lockout-guarded passkey deletion:
 * Refuses to delete a user's last passkey if they have no password fallback.
 */
authRecovery.post("/passkey/safe-delete", async (c) => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: "Unauthorized." }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = safeDeletePasskeySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid passkey id." }, 400);
  }

  const db = drizzle(c.env.DB, { schema });
  const userId = session.user.id;

  const [[passkeyRow], [credRow]] = await Promise.all([
    db.select({ total: count() }).from(schema.passkey).where(eq(schema.passkey.userId, userId)),
    db
      .select({ id: schema.account.id })
      .from(schema.account)
      .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, "credential")))
      .limit(1),
  ]);

  if ((passkeyRow?.total ?? 0) <= 1 && !credRow) {
    return c.json(
      {
        error:
          "You cannot remove your last passkey without a password fallback. Add another passkey first.",
      },
      400,
    );
  }

  const deleted = await db
    .delete(schema.passkey)
    .where(and(eq(schema.passkey.id, parsed.data.id), eq(schema.passkey.userId, userId)))
    .returning({ id: schema.passkey.id });

  if (deleted.length === 0) {
    return c.json({ error: "Passkey not found." }, 404);
  }

  return c.json({ ok: true });
});

/**
 * Optional username + password fallback setup / update.
 */
authRecovery.post("/password/set", async (c) => {
  const session = await requireSession(c);
  if (!session) return c.json({ error: "Unauthorized." }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = setPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid password." }, 400);
  }

  const db = drizzle(c.env.DB, { schema });
  const userId = session.user.id;

  const [existing] = await db
    .select()
    .from(schema.account)
    .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, "credential")))
    .limit(1);

  if (existing && existing.password) {
    if (!parsed.data.currentPassword) {
      return c.json({ error: "Enter your current password." }, 400);
    }
    const valid = await verifyPassword({
      hash: existing.password,
      password: parsed.data.currentPassword,
    });
    if (!valid) {
      return c.json({ error: "Current password is incorrect." }, 400);
    }
  }

  const hashed = await hashPassword(parsed.data.newPassword);
  const now = new Date();

  if (existing) {
    await db
      .update(schema.account)
      .set({ password: hashed, updatedAt: now })
      .where(eq(schema.account.id, existing.id));
  } else {
    await db.insert(schema.account).values({
      id: crypto.randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: hashed,
      createdAt: now,
      updatedAt: now,
    });
  }

  return c.json({ ok: true });
});
