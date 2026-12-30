import { passkeyClient } from "@better-auth/passkey/client";
import {
  deviceAuthorizationClient,
  twoFactorClient,
  usernameClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  basePath: "/api/auth",
  plugins: [
    passkeyClient(),
    twoFactorClient({
      onTwoFactorRedirect: () => {
        const next = new URLSearchParams(window.location.search).get("redirect");
        const query = next ? `?step=2fa&redirect=${encodeURIComponent(next)}` : "?step=2fa";
        window.location.assign(`/sign-in${query}`);
      },
    }),
    usernameClient(),
    deviceAuthorizationClient(),
  ],
});

export interface SecuritySummary {
  passkeyCount: number;
  hasPassword: boolean;
  recoveryCodesRemaining: number;
  twoFactorEnabled: boolean;
}

async function postJson<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error ?? "Request failed. Try again.");
  }
  return data;
}

export async function getSecuritySummary(): Promise<SecuritySummary> {
  const res = await fetch("/api/auth-recovery/security-summary");
  const data = (await res.json().catch(() => ({}))) as { error?: string } & SecuritySummary;
  if (!res.ok) {
    throw new Error(data.error ?? "Could not load security settings.");
  }
  return data;
}

export function beginPasskeySignup(input: { name: string; username: string }) {
  return postJson<{ ok: true; userId: string; username: string }>(
    "/api/auth-recovery/signup/begin",
    input,
  );
}

export function cancelPasskeySignup() {
  return postJson<{ ok: true }>("/api/auth-recovery/signup/cancel");
}

export function regenerateRecoveryCodes() {
  return postJson<{ codes: string[] }>("/api/auth-recovery/codes/regenerate");
}

export function verifyAccountRecovery(
  input:
    | { method: "recovery_code"; username: string; code: string }
    | { method: "totp"; username: string; code: string },
) {
  return postJson<{ ok: true; recoveryCodesRemaining: number }>(
    "/api/auth-recovery/recover",
    input,
  );
}

export function safeDeletePasskey(id: string) {
  return postJson<{ ok: true }>("/api/auth-recovery/passkey/safe-delete", { id });
}

export function setFallbackPassword(input: { currentPassword?: string; newPassword: string }) {
  return postJson<{ ok: true }>("/api/auth-recovery/password/set", input);
}

export function defaultPasskeyName(): string {
  const ua = navigator.userAgent;
  const browser = ua.includes("Firefox")
    ? "Firefox"
    : ua.includes("Edg/")
      ? "Edge"
      : ua.includes("Chrome")
        ? "Chrome"
        : ua.includes("Safari")
          ? "Safari"
          : "Browser";
  const os = ua.includes("Android")
    ? "Android"
    : ua.includes("iPhone") || ua.includes("iPad")
      ? "iOS"
      : ua.includes("Mac OS")
        ? "macOS"
        : ua.includes("Windows")
          ? "Windows"
          : ua.includes("Linux")
            ? "Linux"
            : "Device";
  return `${browser} on ${os}`;
}

export function mapUsernameError(message?: string | null, code?: string | null): string | null {
  const combined = `${code ?? ""} ${message ?? ""}`.toLowerCase();
  if (combined.includes("taken") || combined.includes("username_is_already_taken")) {
    return "That username is taken.";
  }
  if (
    combined.includes("username") &&
    (combined.includes("invalid") ||
      combined.includes("short") ||
      combined.includes("long") ||
      combined.includes("length") ||
      combined.includes("character") ||
      combined.includes("pattern"))
  ) {
    return "Use 3 to 24 letters, numbers, or underscores.";
  }
  return null;
}

export function downloadRecoveryCodes(username: string, codes: string[]) {
  const content = [
    `muse recovery codes for @${username}`,
    `Generated: ${new Date().toISOString()}`,
    "",
    "Each code can be used once to recover your account if you lose all passkeys.",
    "Store this file offline in a password manager or printed in a safe place.",
    "",
    ...codes,
    "",
  ].join("\n");
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `muse-recovery-codes-${username}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}
