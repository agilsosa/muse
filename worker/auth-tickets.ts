import { APIError } from "better-auth/api";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "./db/schema";

export const ENROLLMENT_COOKIE_NAME = "muse_enroll_ticket";

const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 chars (5 bits/char), no 0/O/1/I
const textEncoder = new TextEncoder();

export function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out;
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(value));
  return toHex(digest);
}

export async function hmacSha256Hex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, textEncoder.encode(value));
  return toHex(sig);
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

export function generateRecoveryCodes(count = 10): string[] {
  const codes: string[] = [];
  const bytes = new Uint8Array(12);
  for (let i = 0; i < count; i++) {
    crypto.getRandomValues(bytes);
    let raw = "";
    for (let j = 0; j < 12; j++) {
      raw += RECOVERY_ALPHABET[bytes[j]! & 31]!;
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`);
  }
  return codes;
}

export function generateRandomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

export function readCookie(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function buildEnrollmentCookie(token: string, maxAgeSeconds: number, secure: boolean): string {
  const attrs = [
    `${ENROLLMENT_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/api/auth",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

export function clearEnrollmentCookie(secure: boolean): string {
  const attrs = [
    `${ENROLLMENT_COOKIE_NAME}=`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/api/auth",
    "Max-Age=0",
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

export interface PendingSignupPayload {
  userId: string;
  name: string;
  username: string;
  displayUsername: string;
}

const SIGNUP_VERIFICATION_PREFIX = "passkey-signup:";

export async function issuePendingSignupTicket(
  db: DrizzleD1Database<typeof schema>,
  payload: PendingSignupPayload,
  ttlSeconds: number,
): Promise<string> {
  const rawToken = generateRandomToken(32);
  const ticketHash = await sha256Hex(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

  await db.insert(schema.verification).values({
    id: crypto.randomUUID(),
    identifier: `${SIGNUP_VERIFICATION_PREFIX}${ticketHash}`,
    value: JSON.stringify(payload),
    expiresAt,
    createdAt: now,
    updatedAt: now,
  });

  return rawToken;
}

export async function issueEnrollmentTicket(
  db: DrizzleD1Database<typeof schema>,
  userId: string,
  purpose: schema.EnrollmentPurpose,
  ttlSeconds: number,
): Promise<string> {
  const rawToken = generateRandomToken(32);
  const ticketId = await sha256Hex(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

  await db.insert(schema.enrollmentTicket).values({
    id: ticketId,
    userId,
    purpose,
    expiresAt,
    consumedAt: null,
    createdAt: now,
  });

  return rawToken;
}

export async function resolveEnrollmentTicketUser(
  db: DrizzleD1Database<typeof schema>,
  cookieHeader: string | null | undefined,
): Promise<{ id: string; name: string; displayName?: string }> {
  const rawToken = readCookie(cookieHeader, ENROLLMENT_COOKIE_NAME);
  if (!rawToken) {
    throw new APIError("UNAUTHORIZED", {
      message: "Enrollment session expired. Start again.",
    });
  }

  const ticketId = await sha256Hex(rawToken);
  const now = new Date();

  // 1. Check pending signup ticket (stored in verification; user row not created yet)
  const [signupRow] = await db
    .select()
    .from(schema.verification)
    .where(
      and(
        eq(schema.verification.identifier, `${SIGNUP_VERIFICATION_PREFIX}${ticketId}`),
        gt(schema.verification.expiresAt, now),
      ),
    )
    .limit(1);

  if (signupRow) {
    const payload = JSON.parse(signupRow.value) as PendingSignupPayload;
    return {
      id: payload.userId,
      name: payload.username,
      displayName: payload.displayUsername,
    };
  }

  // 2. Check existing-user recovery enrollment ticket
  const [row] = await db
    .select({
      ticketId: schema.enrollmentTicket.id,
      userId: schema.user.id,
      username: schema.user.username,
      displayUsername: schema.user.displayUsername,
      name: schema.user.name,
    })
    .from(schema.enrollmentTicket)
    .innerJoin(schema.user, eq(schema.enrollmentTicket.userId, schema.user.id))
    .where(
      and(
        eq(schema.enrollmentTicket.id, ticketId),
        isNull(schema.enrollmentTicket.consumedAt),
        gt(schema.enrollmentTicket.expiresAt, now),
      ),
    )
    .limit(1);

  if (!row) {
    throw new APIError("UNAUTHORIZED", {
      message: "Enrollment session expired or already used. Start again.",
    });
  }

  return {
    id: row.userId,
    name: row.username ?? row.userId,
    displayName: row.displayUsername ?? row.name,
  };
}

/**
 * Delete a user row ONLY if it is a provably orphaned passkey-first signup
 * (placeholder email, 0 passkeys, 0 password/OAuth accounts, 0 sessions).
 * Returns true if an orphaned row was removed.
 */
export async function reclaimOrphanedSignupUser(
  db: DrizzleD1Database<typeof schema>,
  lookup: { userId?: string; username?: string },
): Promise<boolean> {
  const condition = lookup.userId
    ? eq(schema.user.id, lookup.userId)
    : lookup.username
      ? eq(schema.user.username, lookup.username.toLowerCase())
      : null;
  if (!condition) return false;

  const [candidate] = await db
    .select({ id: schema.user.id, email: schema.user.email })
    .from(schema.user)
    .where(condition)
    .limit(1);

  if (!candidate || !candidate.email.endsWith("@local.muse.invalid")) {
    return false;
  }

  const [[passkeyCount], [accountCount], [sessionCount]] = await Promise.all([
    db.select({ total: count() }).from(schema.passkey).where(eq(schema.passkey.userId, candidate.id)),
    db.select({ total: count() }).from(schema.account).where(eq(schema.account.userId, candidate.id)),
    db.select({ total: count() }).from(schema.session).where(eq(schema.session.userId, candidate.id)),
  ]);

  if (
    (passkeyCount?.total ?? 0) > 0 ||
    (accountCount?.total ?? 0) > 0 ||
    (sessionCount?.total ?? 0) > 0
  ) {
    return false;
  }

  await db.delete(schema.user).where(eq(schema.user.id, candidate.id));
  return true;
}

export async function cancelPendingSignupTicket(
  db: DrizzleD1Database<typeof schema>,
  cookieHeader: string | null | undefined,
): Promise<void> {
  const rawToken = readCookie(cookieHeader, ENROLLMENT_COOKIE_NAME);
  if (!rawToken) return;

  const ticketId = await sha256Hex(rawToken);
  const signupIdentifier = `${SIGNUP_VERIFICATION_PREFIX}${ticketId}`;
  const [signupRow] = await db
    .select()
    .from(schema.verification)
    .where(eq(schema.verification.identifier, signupIdentifier))
    .limit(1);

  if (signupRow) {
    try {
      const payload = JSON.parse(signupRow.value) as PendingSignupPayload;
      await reclaimOrphanedSignupUser(db, { userId: payload.userId });
    } catch {
      // Ignore malformed ticket payload.
    }
    await db.delete(schema.verification).where(eq(schema.verification.id, signupRow.id));
  }
}

export async function finalizeEnrollmentAfterVerification(
  db: DrizzleD1Database<typeof schema>,
  cookieHeader: string | null | undefined,
): Promise<{ userId: string } | void> {
  const rawToken = readCookie(cookieHeader, ENROLLMENT_COOKIE_NAME);
  if (!rawToken) return;
  const ticketId = await sha256Hex(rawToken);
  const now = new Date();

  // 1. If this is a pending signup ticket, create the user row ONLY NOW after WebAuthn succeeded
  const signupIdentifier = `${SIGNUP_VERIFICATION_PREFIX}${ticketId}`;
  const [signupRow] = await db
    .select()
    .from(schema.verification)
    .where(
      and(
        eq(schema.verification.identifier, signupIdentifier),
        gt(schema.verification.expiresAt, now),
      ),
    )
    .limit(1);

  if (signupRow) {
    const payload = JSON.parse(signupRow.value) as PendingSignupPayload;

    const [taken] = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.username, payload.username))
      .limit(1);

    if (taken) {
      const reclaimed = await reclaimOrphanedSignupUser(db, { userId: taken.id });
      if (!reclaimed) {
        await db.delete(schema.verification).where(eq(schema.verification.id, signupRow.id));
        throw new APIError("CONFLICT", { message: "That username is taken." });
      }
    }

    await db.insert(schema.user).values({
      id: payload.userId,
      name: payload.name,
      email: `${payload.userId}@local.muse.invalid`,
      emailVerified: false,
      username: payload.username,
      displayUsername: payload.displayUsername,
      twoFactorEnabled: false,
      createdAt: now,
      updatedAt: now,
    });

    await db.delete(schema.verification).where(eq(schema.verification.id, signupRow.id));
    return { userId: payload.userId };
  }

  // 2. Otherwise consume existing recovery enrollment ticket
  await db
    .update(schema.enrollmentTicket)
    .set({ consumedAt: now })
    .where(and(eq(schema.enrollmentTicket.id, ticketId), isNull(schema.enrollmentTicket.consumedAt)));
}

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function decodeBase32(input: string): Uint8Array<ArrayBuffer> {
  const cleaned = input.replace(/=+$/g, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]!);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

async function generateTotpAtCounter(
  secretBytes: Uint8Array<ArrayBuffer>,
  counter: number,
  digits = 6,
): Promise<string> {
  const counterBuf = new ArrayBuffer(8);
  const view = new DataView(counterBuf);
  view.setUint32(0, Math.floor(counter / 0x100000000), false);
  view.setUint32(4, counter >>> 0, false);

  const key = await crypto.subtle.importKey(
    "raw",
    secretBytes,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const hmac = new Uint8Array(await crypto.subtle.sign("HMAC", key, counterBuf));
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(binary % 10 ** digits).padStart(digits, "0");
}

export async function verifyTotpCode(
  base32Secret: string,
  submittedCode: string,
  periodSeconds = 30,
  windowSteps = 1,
): Promise<boolean> {
  const normalized = submittedCode.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) return false;

  const secretBytes = decodeBase32(base32Secret);
  if (secretBytes.length === 0) return false;

  const currentCounter = Math.floor(Date.now() / 1000 / periodSeconds);
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const expected = await generateTotpAtCounter(secretBytes, currentCounter + delta, 6);
    if (expected === normalized) return true;
  }
  return false;
}
