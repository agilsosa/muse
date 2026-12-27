import { Check, Copy, DownloadSimple, Fingerprint, Play, ShieldCheck } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button, Input } from "../components/ui";
import {
  authClient,
  defaultPasskeyName,
  downloadRecoveryCodes,
  regenerateRecoveryCodes,
  verifyAccountRecovery,
} from "../lib/auth";

function RecoverAccount() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [step, setStep] = useState<"verify" | "enroll" | "done">("verify");
  const [method, setMethod] = useState<"recovery_code" | "totp">("recovery_code");
  const [username, setUsername] = useState("");
  const [remainingCodes, setRemainingCodes] = useState<number | null>(null);
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokedOthers, setRevokedOthers] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleVerify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const uname = String(form.get("username") ?? "").trim();
    const code = String(form.get("code") ?? "").trim();

    setPending(true);
    setError(null);
    try {
      const res = await verifyAccountRecovery({ method, username: uname, code });
      setUsername(uname);
      setRemainingCodes(res.recoveryCodesRemaining);
      setStep("enroll");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Invalid username or code.");
    } finally {
      setPending(false);
    }
  }

  async function handleEnrollPasskey() {
    setPending(true);
    setError(null);
    try {
      const added = await authClient.passkey.addPasskey({
        name: defaultPasskeyName(),
        createSession: true,
      });
      if (added?.error) {
        setError(added.error.message ?? "Passkey registration failed. Try again.");
        return;
      }

      const sessionRes = await authClient.getSession();
      if (!sessionRes.data) {
        const signed = await authClient.signIn.passkey();
        if (signed?.error) {
          setError(signed.error.message ?? "Passkey registered, please sign in.");
          return;
        }
      }

      await queryClient.invalidateQueries({ queryKey: ["session"] });
      setStep("done");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not register passkey.");
    } finally {
      setPending(false);
    }
  }

  async function handleRegenerateCodes() {
    setPending(true);
    setError(null);
    try {
      const { codes } = await regenerateRecoveryCodes();
      setNewCodes(codes);
      setRemainingCodes(codes.length);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not regenerate codes.");
    } finally {
      setPending(false);
    }
  }

  async function handleRevokeOthers() {
    setPending(true);
    setError(null);
    try {
      const res = await authClient.revokeOtherSessions();
      if (res.error) throw new Error(res.error.message);
      setRevokedOthers(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign out other devices.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-canvas px-6 py-8 text-primary sm:px-10">
      <Link
        to="/"
        className="flex w-fit items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span
          aria-hidden
          className="grid size-6 place-items-center rounded-md bg-accent text-accent-fg"
        >
          <Play size={12} weight="fill" />
        </span>
        <span className="text-[19px] font-bold tracking-[-0.04em] leading-none">muse</span>
      </Link>

      <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center pb-12">
        <div className="rounded-xl border border-subtle bg-surface p-6 sm:p-7">
          {step === "verify" && (
            <>
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-primary">
                Recover your account
              </h1>
              <p className="mt-1.5 text-sm text-secondary">
                Use a single-use recovery code or your offline authenticator app to register a
                replacement passkey.
              </p>

              <div role="tablist" className="mt-5 grid grid-cols-2 gap-1.5 rounded-lg bg-canvas p-1">
                <button
                  type="button"
                  role="tab"
                  aria-selected={method === "recovery_code"}
                  onClick={() => {
                    setMethod("recovery_code");
                    setError(null);
                  }}
                  className={`h-8 rounded-md text-[13px] font-semibold transition-colors duration-150 ${
                    method === "recovery_code"
                      ? "bg-surface text-primary"
                      : "text-secondary hover:text-primary"
                  }`}
                >
                  Recovery code
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={method === "totp"}
                  onClick={() => {
                    setMethod("totp");
                    setError(null);
                  }}
                  className={`h-8 rounded-md text-[13px] font-semibold transition-colors duration-150 ${
                    method === "totp"
                      ? "bg-surface text-primary"
                      : "text-secondary hover:text-primary"
                  }`}
                >
                  Authenticator
                </button>
              </div>

              <form className="mt-4 flex flex-col gap-4" onSubmit={handleVerify}>
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                  Username
                  <Input
                    type="text"
                    name="username"
                    autoComplete="username"
                    minLength={3}
                    maxLength={24}
                    required
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                  {method === "recovery_code" ? "Single-use recovery code" : "6-digit authenticator code"}
                  <Input
                    type="text"
                    name="code"
                    inputMode={method === "totp" ? "numeric" : "text"}
                    autoComplete="one-time-code"
                    placeholder={method === "recovery_code" ? "XXXX-XXXX-XXXX" : "123456"}
                    className="font-mono"
                    required
                  />
                </label>

                {error && (
                  <p role="alert" className="text-sm text-danger">
                    {error}
                  </p>
                )}

                <Button type="submit" variant="primary" size="lg" disabled={pending} className="w-full">
                  {pending ? "Verifying…" : "Verify & continue"}
                </Button>
              </form>

              <p className="mt-5 text-sm text-secondary">
                <Link
                  to="/sign-in"
                  className="font-semibold text-primary underline decoration-strong underline-offset-4 hover:decoration-primary"
                >
                  Back to sign in
                </Link>
              </p>
            </>
          )}

          {step === "enroll" && (
            <>
              <div className="flex items-center gap-2">
                <ShieldCheck size={22} weight="fill" className="text-accent" aria-hidden />
                <h1 className="text-xl font-semibold tracking-[-0.025em] text-primary">
                  Register a new passkey
                </h1>
              </div>
              <p className="mt-1.5 text-sm text-secondary">
                Your identity was verified for <span className="font-semibold text-primary">@{username}</span>.
                Add a passkey on this device to restore access.
              </p>

              {error && (
                <p role="alert" className="mt-3 text-sm text-danger">
                  {error}
                </p>
              )}

              <Button
                type="button"
                variant="primary"
                size="lg"
                disabled={pending}
                onClick={handleEnrollPasskey}
                className="mt-5 w-full"
              >
                <Fingerprint size={18} weight="bold" aria-hidden />
                {pending ? "Waiting for passkey…" : "Register replacement passkey"}
              </Button>
            </>
          )}

          {step === "done" && (
            <>
              <div className="flex items-center gap-2">
                <ShieldCheck size={22} weight="fill" className="text-accent" aria-hidden />
                <h1 className="text-xl font-semibold tracking-[-0.025em] text-primary">
                  Access restored
                </h1>
              </div>
              <p className="mt-1.5 text-sm text-secondary">
                Your new passkey is active. You have{" "}
                <span className="font-semibold tabular-nums text-primary">
                  {remainingCodes ?? 0}
                </span>{" "}
                unused recovery codes left.
              </p>

              {newCodes && (
                <div className="mt-4">
                  <div className="grid grid-cols-2 gap-2 rounded-lg border border-subtle bg-canvas p-3 font-mono text-[13px] tabular-nums text-primary">
                    {newCodes.map((code) => (
                      <div key={code} className="select-all text-center">
                        {code}
                      </div>
                    ))}
                  </div>
                  <div className="mt-2.5 flex gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={async () => {
                        await navigator.clipboard.writeText(newCodes.join("\n"));
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 2000);
                      }}
                      className="flex-1"
                    >
                      {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                      {copied ? "Copied" : "Copy"}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => downloadRecoveryCodes(username || "muse", newCodes)}
                      className="flex-1"
                    >
                      <DownloadSimple size={14} aria-hidden />
                      Download .txt
                    </Button>
                  </div>
                </div>
              )}

              {error && (
                <p role="alert" className="mt-3 text-sm text-danger">
                  {error}
                </p>
              )}

              <div className="mt-5 flex flex-col gap-2.5">
                {!newCodes && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    disabled={pending}
                    onClick={handleRegenerateCodes}
                    className="w-full"
                  >
                    Generate fresh recovery codes
                  </Button>
                )}

                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={pending || revokedOthers}
                  onClick={handleRevokeOthers}
                  className="w-full"
                >
                  {revokedOthers ? "Other devices signed out" : "Sign out all other devices"}
                </Button>

                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  onClick={() => navigate({ to: "/" })}
                  className="mt-1 w-full"
                >
                  Continue to muse
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/recover")({ component: RecoverAccount });
