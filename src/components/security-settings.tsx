import {
  Check,
  Copy,
  DownloadSimple,
  Fingerprint,
  Key,
  Monitor,
  PencilSimple,
  Plus,
  ShieldCheck,
  Trash,
} from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  authClient,
  defaultPasskeyName,
  downloadRecoveryCodes,
  getSecuritySummary,
  regenerateRecoveryCodes,
  safeDeletePasskey,
  setFallbackPassword,
} from "../lib/auth";
import { QrCode } from "./qr-code";
import { Button, Input } from "./ui";

interface PasskeyItem {
  id: string;
  name?: string | null;
  deviceType?: string;
  backedUp?: boolean;
  createdAt?: string | Date | null;
}

function extractTotpSecret(uri: string): string | null {
  try {
    return new URL(uri).searchParams.get("secret");
  } catch {
    return null;
  }
}

export function SecuritySection({
  userId,
  username,
}: {
  userId: string;
  username?: string | null;
}) {
  const queryClient = useQueryClient();

  const summaryQuery = useQuery({
    queryKey: ["security-summary", userId],
    queryFn: getSecuritySummary,
  });

  const passkeysQuery = useQuery({
    queryKey: ["passkeys", userId],
    queryFn: async () => {
      const res = await authClient.passkey.listUserPasskeys();
      if (res.error) throw new Error(res.error.message ?? "Could not load passkeys.");
      return (res.data ?? []) as PasskeyItem[];
    },
  });

  // Passkey state
  const [addingPasskey, setAddingPasskey] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [passkeyBusyId, setPasskeyBusyId] = useState<string | null>(null);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);

  // TOTP state
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState("");
  const [totpPassword, setTotpPassword] = useState("");
  const [totpPending, setTotpPending] = useState(false);
  const [totpError, setTotpError] = useState<string | null>(null);
  const [totpMessage, setTotpMessage] = useState<string | null>(null);

  // Recovery codes state
  const [freshCodes, setFreshCodes] = useState<string[] | null>(null);
  const [codesPending, setCodesPending] = useState(false);
  const [codesError, setCodesError] = useState<string | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);

  // Password fallback state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordPending, setPasswordPending] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);

  const summary = summaryQuery.data;

  async function refreshSecurity() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["passkeys", userId] }),
      queryClient.invalidateQueries({ queryKey: ["security-summary", userId] }),
      queryClient.invalidateQueries({ queryKey: ["session"] }),
    ]);
  }

  async function handleAddPasskey() {
    setAddingPasskey(true);
    setPasskeyError(null);
    try {
      const res = await authClient.passkey.addPasskey({ name: defaultPasskeyName() });
      if (res?.error) {
        const msg = res.error.message ?? "";
        if (!msg.toLowerCase().includes("abort") && !msg.toLowerCase().includes("cancel")) {
          setPasskeyError(msg || "Could not add passkey.");
        }
        return;
      }
      await refreshSecurity();
    } catch (cause) {
      setPasskeyError(cause instanceof Error ? cause.message : "Could not add passkey.");
    } finally {
      setAddingPasskey(false);
    }
  }

  async function handleRenamePasskey(id: string) {
    const trimmed = renameValue.trim();
    if (!trimmed) return;
    setPasskeyBusyId(id);
    setPasskeyError(null);
    try {
      const res = await authClient.passkey.updatePasskey({ id, name: trimmed });
      if (res.error) throw new Error(res.error.message);
      setRenamingId(null);
      setRenameValue("");
      await refreshSecurity();
    } catch (cause) {
      setPasskeyError(cause instanceof Error ? cause.message : "Could not rename passkey.");
    } finally {
      setPasskeyBusyId(null);
    }
  }

  async function handleRevokePasskey(id: string) {
    setPasskeyBusyId(id);
    setPasskeyError(null);
    try {
      await safeDeletePasskey(id);
      await refreshSecurity();
    } catch (cause) {
      setPasskeyError(cause instanceof Error ? cause.message : "Could not remove passkey.");
    } finally {
      setPasskeyBusyId(null);
    }
  }

  async function handleStartTotp() {
    setTotpPending(true);
    setTotpError(null);
    setTotpMessage(null);
    try {
      const res = await authClient.twoFactor.enable({
        password: summary?.hasPassword ? totpPassword : "",
        issuer: "muse",
      });
      if (res.error) throw new Error(res.error.message ?? "Could not start authenticator setup.");
      if (!("totpURI" in res.data) || !res.data.totpURI) {
        throw new Error("Authenticator URI was not returned.");
      }
      setTotpUri(res.data.totpURI);
      setTotpPassword("");
    } catch (cause) {
      setTotpError(cause instanceof Error ? cause.message : "Could not start authenticator setup.");
    } finally {
      setTotpPending(false);
    }
  }

  async function handleVerifyTotp(event: React.FormEvent) {
    event.preventDefault();
    setTotpPending(true);
    setTotpError(null);
    try {
      const res = await authClient.twoFactor.verifyTotp({ code: totpVerifyCode.trim() });
      if (res.error) throw new Error(res.error.message ?? "Invalid 6-digit code.");
      setTotpUri(null);
      setTotpVerifyCode("");
      setTotpMessage("Authenticator app enabled.");
      await refreshSecurity();
    } catch (cause) {
      setTotpError(cause instanceof Error ? cause.message : "Invalid 6-digit code.");
    } finally {
      setTotpPending(false);
    }
  }

  async function handleDisableTotp() {
    setTotpPending(true);
    setTotpError(null);
    setTotpMessage(null);
    try {
      const res = await authClient.twoFactor.disable({
        password: summary?.hasPassword ? totpPassword : "",
      });
      if (res.error) throw new Error(res.error.message ?? "Could not disable authenticator.");
      setTotpPassword("");
      setTotpMessage("Authenticator app disabled.");
      await refreshSecurity();
    } catch (cause) {
      setTotpError(cause instanceof Error ? cause.message : "Could not disable authenticator.");
    } finally {
      setTotpPending(false);
    }
  }

  async function handleRegenerateCodes() {
    setCodesPending(true);
    setCodesError(null);
    try {
      const { codes } = await regenerateRecoveryCodes();
      setFreshCodes(codes);
      await refreshSecurity();
    } catch (cause) {
      setCodesError(cause instanceof Error ? cause.message : "Could not regenerate codes.");
    } finally {
      setCodesPending(false);
    }
  }

  async function handleSavePassword(event: React.FormEvent) {
    event.preventDefault();
    setPasswordPending(true);
    setPasswordError(null);
    setPasswordMessage(null);
    try {
      await setFallbackPassword({
        currentPassword: summary?.hasPassword ? currentPassword : undefined,
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setPasswordMessage(summary?.hasPassword ? "Password updated." : "Fallback password saved.");
      await refreshSecurity();
    } catch (cause) {
      setPasswordError(cause instanceof Error ? cause.message : "Could not save password.");
    } finally {
      setPasswordPending(false);
    }
  }

  const totpSecret = totpUri ? extractTotpSecret(totpUri) : null;

  return (
    <div className="flex flex-col gap-7">
      {/* Passkeys */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-primary">
              <Fingerprint size={16} aria-hidden />
              Passkeys
            </h2>
            <p className="mt-0.5 text-[13px] text-secondary">
              Register multiple devices or security keys so you are never locked out.
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={addingPasskey}
            onClick={handleAddPasskey}
          >
            <Plus size={14} weight="bold" aria-hidden />
            {addingPasskey ? "Waiting…" : "Add passkey"}
          </Button>
        </div>

        {passkeysQuery.isPending ? (
          <div role="status" aria-label="Loading passkeys" className="mt-3 space-y-2 motion-safe:animate-pulse">
            <div className="h-12 rounded-lg bg-hover" />
          </div>
        ) : passkeysQuery.isError ? (
          <div role="alert" className="mt-3 flex items-center justify-between rounded-lg border border-subtle p-3 text-[13px]">
            <span className="text-danger">Could not load passkeys.</span>
            <Button type="button" variant="secondary" size="sm" onClick={() => passkeysQuery.refetch()}>
              Retry
            </Button>
          </div>
        ) : passkeysQuery.data.length === 0 ? (
          <p className="mt-3 rounded-lg border border-subtle bg-canvas px-3 py-2.5 text-[13px] text-secondary">
            No passkeys registered yet. Add one for faster, phishing-resistant sign-in.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-subtle rounded-lg border border-subtle">
            {passkeysQuery.data.map((pk) => {
              const isRenaming = renamingId === pk.id;
              const busy = passkeyBusyId === pk.id;
              const createdLabel = pk.createdAt
                ? new Date(pk.createdAt).toLocaleDateString()
                : null;

              return (
                <li key={pk.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                  {isRenaming ? (
                    <form
                      className="flex flex-1 items-center gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void handleRenamePasskey(pk.id);
                      }}
                    >
                      <Input
                        value={renameValue}
                        onChange={(event) => setRenameValue(event.target.value)}
                        maxLength={60}
                        autoFocus
                        className="h-8 text-[13px]"
                      />
                      <Button type="submit" variant="primary" size="sm" disabled={busy}>
                        Save
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setRenamingId(null);
                          setRenameValue("");
                        }}
                      >
                        Cancel
                      </Button>
                    </form>
                  ) : (
                    <>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-primary">
                          {pk.name || "Unnamed passkey"}
                        </p>
                        <p className="text-[12px] text-secondary">
                          {pk.backedUp ? "Synced" : "Device-bound"}
                          {createdLabel ? ` · Added ${createdLabel}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Rename ${pk.name || "passkey"}`}
                          disabled={busy}
                          onClick={() => {
                            setRenamingId(pk.id);
                            setRenameValue(pk.name ?? "");
                            setPasskeyError(null);
                          }}
                        >
                          <PencilSimple size={14} aria-hidden />
                          Rename
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Remove ${pk.name || "passkey"}`}
                          disabled={busy}
                          onClick={() => handleRevokePasskey(pk.id)}
                          className="text-danger hover:text-danger"
                        >
                          <Trash size={14} aria-hidden />
                          Revoke
                        </Button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {passkeyError && (
          <p role="alert" className="mt-2 text-[13px] text-danger">
            {passkeyError}
          </p>
        )}
      </section>

      {/* Recovery Codes */}
      <section className="border-t border-subtle pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-primary">
              <ShieldCheck size={16} aria-hidden />
              Recovery codes
            </h2>
            <p className="mt-0.5 text-[13px] text-secondary">
              Single-use offline codes for regaining access if you lose all passkeys.{" "}
              {summary && (
                <span className="font-semibold tabular-nums text-primary">
                  {summary.recoveryCodesRemaining} remaining.
                </span>
              )}
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={codesPending}
            onClick={handleRegenerateCodes}
          >
            {codesPending ? "Generating…" : "Regenerate 10 codes"}
          </Button>
        </div>

        {freshCodes && (
          <div className="mt-3 rounded-lg border border-subtle bg-canvas p-3">
            <p className="text-[12px] text-secondary">
              Previous recovery codes are now invalid. Save these codes once—they will not be shown
              again.
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-1.5 font-mono text-[13px] tabular-nums text-primary">
              {freshCodes.map((code) => (
                <div key={code} className="select-all">
                  {code}
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(freshCodes.join("\n"));
                  setCopiedCodes(true);
                  window.setTimeout(() => setCopiedCodes(false), 2000);
                }}
              >
                {copiedCodes ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                {copiedCodes ? "Copied" : "Copy"}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => downloadRecoveryCodes(username ?? "muse", freshCodes)}
              >
                <DownloadSimple size={14} aria-hidden />
                Download .txt
              </Button>
            </div>
          </div>
        )}

        {codesError && (
          <p role="alert" className="mt-2 text-[13px] text-danger">
            {codesError}
          </p>
        )}
      </section>

      {/* Offline TOTP Authenticator */}
      <section className="border-t border-subtle pt-6">
        <h2 className="text-sm font-semibold text-primary">Authenticator app (TOTP)</h2>
        <p className="mt-0.5 text-[13px] text-secondary">
          Offline 6-digit codes (Aegis, Ente Auth, 1Password, Google Authenticator) for account
          recovery and password sign-in protection.
        </p>

        {summaryQuery.isPending ? (
          <div className="mt-3 h-9 w-40 rounded-lg bg-hover motion-safe:animate-pulse" />
        ) : summary?.twoFactorEnabled && !totpUri ? (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <span className="inline-flex h-8 items-center gap-1.5 rounded-md bg-accent-subtle px-2.5 text-[12px] font-semibold text-primary">
              <Check size={13} weight="bold" aria-hidden />
              Enabled
            </span>
            {summary.hasPassword && (
              <Input
                type="password"
                value={totpPassword}
                onChange={(event) => setTotpPassword(event.target.value)}
                placeholder="Current password to disable"
                className="h-8 w-52 text-[13px]"
              />
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={totpPending || (summary.hasPassword && !totpPassword)}
              onClick={handleDisableTotp}
            >
              Disable authenticator
            </Button>
          </div>
        ) : totpUri ? (
          <div className="mt-3 flex flex-col gap-3 rounded-lg border border-subtle bg-canvas p-4">
            <p className="text-[13px] text-secondary">
              Scan this QR code with your authenticator app, then enter the 6-digit code to finish
              setup.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <QrCode value={totpUri} label="Authenticator setup QR code" size={160} />
              {totpSecret && (
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-semibold text-secondary">Manual key</p>
                  <p className="mt-1 break-all font-mono text-[13px] select-all text-primary">
                    {totpSecret}
                  </p>
                </div>
              )}
            </div>

            <form onSubmit={handleVerifyTotp} className="flex flex-wrap items-center gap-2">
              <Input
                type="text"
                inputMode="numeric"
                value={totpVerifyCode}
                onChange={(event) => setTotpVerifyCode(event.target.value)}
                placeholder="123456"
                maxLength={6}
                className="w-36 font-mono tabular-nums"
                required
              />
              <Button type="submit" variant="primary" size="sm" disabled={totpPending}>
                {totpPending ? "Verifying…" : "Verify & enable"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setTotpUri(null);
                  setTotpVerifyCode("");
                }}
              >
                Cancel
              </Button>
            </form>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            {summary?.hasPassword && (
              <Input
                type="password"
                value={totpPassword}
                onChange={(event) => setTotpPassword(event.target.value)}
                placeholder="Current password"
                className="h-8 w-52 text-[13px]"
              />
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={totpPending || (Boolean(summary?.hasPassword) && !totpPassword)}
              onClick={handleStartTotp}
            >
              {totpPending ? "Preparing…" : "Set up authenticator app"}
            </Button>
          </div>
        )}

        {totpMessage && (
          <p role="status" className="mt-2 text-[13px] text-secondary">
            {totpMessage}
          </p>
        )}
        {totpError && (
          <p role="alert" className="mt-2 text-[13px] text-danger">
            {totpError}
          </p>
        )}
      </section>

      {/* Secondary Screen Linking */}
      <section className="border-t border-subtle pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-primary">
              <Monitor size={16} aria-hidden />
              Link another screen
            </h2>
            <p className="mt-0.5 text-[13px] text-secondary">
              Approve a short code or QR code shown on a TV or secondary browser.
            </p>
          </div>
          <Link
            to="/device"
            className="inline-flex h-[var(--control-h-sm)] items-center rounded-lg border border-strong bg-surface px-3 text-[13px] font-semibold text-primary hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Enter device code
          </Link>
        </div>
      </section>

      {/* Optional Password Fallback */}
      <section className="border-t border-subtle pt-6">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-primary">
          <Key size={16} aria-hidden />
          Password fallback (optional)
        </h2>
        <p className="mt-0.5 text-[13px] text-secondary">
          {summary?.hasPassword
            ? "You have a username + password fallback configured."
            : "Optional backup for environments where passkeys are unavailable."}
        </p>

        <form onSubmit={handleSavePassword} className="mt-3 flex flex-col gap-2.5 sm:max-w-xs">
          {summary?.hasPassword && (
            <Input
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              placeholder="Current password"
              autoComplete="current-password"
              required
            />
          )}
          <Input
            type="password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            placeholder="New password (min 10 characters)"
            autoComplete="new-password"
            minLength={10}
            required
          />
          <div>
            <Button type="submit" variant="secondary" size="sm" disabled={passwordPending}>
              {passwordPending
                ? "Saving…"
                : summary?.hasPassword
                  ? "Update password"
                  : "Set fallback password"}
            </Button>
          </div>
        </form>

        {passwordMessage && (
          <p role="status" className="mt-2 text-[13px] text-secondary">
            {passwordMessage}
          </p>
        )}
        {passwordError && (
          <p role="alert" className="mt-2 text-[13px] text-danger">
            {passwordError}
          </p>
        )}
      </section>
    </div>
  );
}
