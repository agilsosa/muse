import {
  Check,
  Copy,
  DownloadSimple,
  Fingerprint,
  Key,
  Monitor,
  Play,
  ShieldCheck,
} from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button, Input } from "../components/ui";
import { usePreferences } from "../lib/preferences";
import {
  authClient,
  beginPasskeySignup,
  cancelPasskeySignup,
  defaultPasskeyName,
  downloadRecoveryCodes,
  mapUsernameError,
  regenerateRecoveryCodes,
} from "../lib/auth";

type Mode = "sign-in" | "create" | "2fa" | "recovery-codes";

function safeRedirectTarget(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

function SignIn() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { preferences } = usePreferences();

  const searchParams = new URLSearchParams(window.location.search);
  const initialStep = searchParams.get("step") === "2fa" ? "2fa" : "sign-in";
  const redirectTo = safeRedirectTarget(searchParams.get("redirect"));

  const [mode, setMode] = useState<Mode>(initialStep);
  const [showPassword, setShowPassword] = useState(false);
  const [twoFactorMethod, setTwoFactorMethod] = useState<"totp" | "backup">("totp");
  const [trustDevice, setTrustDevice] = useState(true);

  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdUsername, setCreatedUsername] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [savedConfirmed, setSavedConfirmed] = useState(false);

  // Conditional UI autofill (autocomplete="username webauthn")
  useEffect(() => {
    if (mode !== "sign-in") return;
    let active = true;

    async function startConditionalPasskey() {
      try {
        const available =
          typeof PublicKeyCredential !== "undefined" &&
          typeof PublicKeyCredential.isConditionalMediationAvailable === "function" &&
          (await PublicKeyCredential.isConditionalMediationAvailable());

        if (!available || !active) return;

        const result = await authClient.signIn.passkey({ autoFill: true });
        if (!active || result?.error) return;

        await queryClient.invalidateQueries({ queryKey: ["session"] });
        navigate({ to: redirectTo as "/" });
      } catch {
        // Expected when user navigates away, cancels, or triggers modal passkey sign-in.
      }
    }

    void startConditionalPasskey();
    return () => {
      active = false;
    };
  }, [mode, navigate, queryClient, redirectTo]);

  async function finishSignIn() {
    await queryClient.invalidateQueries({ queryKey: ["session"] });
    if (redirectTo !== "/") {
      window.location.assign(redirectTo);
      return;
    }
    navigate({ to: "/" });
  }

  async function handlePasskeySignIn() {
    setPending(true);
    setError(null);
    try {
      const result = await authClient.signIn.passkey();
      if (result?.error) {
        const msg = result.error.message ?? "";
        if (!msg.toLowerCase().includes("abort") && !msg.toLowerCase().includes("cancel")) {
          setError(msg || "Could not verify passkey. Try again.");
        }
        return;
      }
      await finishSignIn();
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "";
      if (!msg.toLowerCase().includes("abort") && !msg.toLowerCase().includes("cancel")) {
        setError(msg || "Could not verify passkey. Try again.");
      }
    } finally {
      setPending(false);
    }
  }

  async function handlePasswordSignIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const username = String(form.get("username") ?? "").trim();
    const password = String(form.get("password") ?? "");

    setPending(true);
    setError(null);

    try {
      const result = await authClient.signIn.username({ username, password });
      if (result.error) {
        setError(result.error.message ?? "Invalid username or password.");
        return;
      }
      if ((result.data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
        setMode("2fa");
        return;
      }
      await finishSignIn();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function handleCreateAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const username = String(form.get("username") ?? "").trim();

    setPending(true);
    setError(null);

    try {
      await beginPasskeySignup({ name, username });

      const added = await authClient.passkey.addPasskey({
        name: defaultPasskeyName(),
        createSession: true,
      });

      if (added?.error) {
        await cancelPasskeySignup().catch(() => {});
        const errCode = "code" in added.error ? String(added.error.code ?? "") : "";
        const errMsg = added.error.message ?? "";
        const alreadyRegistered =
          errCode === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" ||
          /previously|already registered|invalidstateerror/i.test(`${errCode} ${errMsg}`);

        setError(
          alreadyRegistered
            ? "A passkey on this device was already registered. Try signing in with your passkey, or remove the unused passkey from your device's password manager and try again."
            : (mapUsernameError(errMsg, errCode) ??
                (errMsg || "Passkey registration was cancelled or failed. Try again.")),
        );
        return;
      }

      // Ensure session is active (fallback if createSession did not set cookie)
      const sessionRes = await authClient.getSession();
      if (!sessionRes.data) {
        const signed = await authClient.signIn.passkey();
        if (signed?.error) {
          setError(signed.error.message ?? "Passkey created, but sign-in failed. Sign in below.");
          setMode("sign-in");
          return;
        }
      }

      await queryClient.invalidateQueries({ queryKey: ["session"] });

      try {
        const { codes } = await regenerateRecoveryCodes();
        setCreatedUsername(username);
        setRecoveryCodes(codes);
        setMode("recovery-codes");
      } catch {
        // Account & passkey succeeded; don't trap the user on the create form if recovery code generation blipped.
        await finishSignIn();
      }
    } catch (cause) {
      await cancelPasskeySignup().catch(() => {});
      setError(cause instanceof Error ? cause.message : "Could not create account.");
    } finally {
      setPending(false);
    }
  }

  async function handleTwoFactorVerify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const code = String(form.get("code") ?? "").trim();

    setPending(true);
    setError(null);

    try {
      const result =
        twoFactorMethod === "totp"
          ? await authClient.twoFactor.verifyTotp({ code, trustDevice })
          : await authClient.twoFactor.verifyBackupCode({ code, trustDevice });

      if (result.error) {
        setError(result.error.message ?? "Invalid verification code.");
        return;
      }
      await finishSignIn();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Verification failed.");
    } finally {
      setPending(false);
    }
  }

  async function copyCodes() {
    if (!recoveryCodes) return;
    await navigator.clipboard.writeText(recoveryCodes.join("\n"));
    setCopiedCodes(true);
    window.setTimeout(() => setCopiedCodes(false), 2000);
  }

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-canvas px-6 py-8 text-primary sm:px-10">
      {preferences.backdrop !== "clean" && (
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          {(preferences.backdrop === "sonar" || preferences.backdrop === "aura") && (
            <div
              className="absolute left-1/2 top-1/4 h-[460px] w-[720px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl"
              style={{
                opacity: "var(--glow-opacity)",
                background:
                  "radial-gradient(ellipse at center, var(--accent) 0%, color-mix(in oklch, var(--accent) 28%, transparent) 42%, transparent 72%)",
              }}
            />
          )}
          {preferences.backdrop === "sonar" && (
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              <div className="relative flex size-24 items-center justify-center">
                <span className="studio-sonar-ring absolute size-24 rounded-full" />
                <span className="studio-sonar-ring absolute size-24 rounded-full" />
                <span className="studio-sonar-ring absolute size-24 rounded-full" />
                <span className="studio-sonar-ring absolute size-24 rounded-full" />
              </div>
            </div>
          )}
          {preferences.backdrop === "grid" && (
            <div
              className="studio-grid-bg absolute inset-0 opacity-45"
              style={{
                maskImage: "radial-gradient(ellipse at 50% 45%, black 20%, transparent 75%)",
                WebkitMaskImage: "radial-gradient(ellipse at 50% 45%, black 20%, transparent 75%)",
              }}
            />
          )}
        </div>
      )}

      <Link
        to="/"
        className="relative z-10 flex w-fit items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span
          aria-hidden
          className="grid size-6 place-items-center rounded-md bg-accent text-accent-fg"
        >
          <Play size={12} weight="fill" />
        </span>
        <span className="text-[19px] font-bold tracking-[-0.04em] leading-none">muse</span>
      </Link>

      <div className="relative z-10 mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center pb-12">
        <div
          className="border border-subtle bg-surface/90 p-6 shadow-[var(--shadow-float)] sm:p-8"
          style={{ borderRadius: "var(--radius-card)" }}
        >
          {mode === "sign-in" && (
            <>
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-primary">
                Welcome back
              </h1>
              <p className="mt-1.5 text-sm text-secondary">
                Sign in with your passkey—no email or password needed.
              </p>

              <div className="mt-6 flex flex-col gap-3">
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  disabled={pending}
                  onClick={handlePasskeySignIn}
                  className="w-full"
                >
                  <Fingerprint size={18} weight="bold" aria-hidden />
                  {pending ? "Waiting for passkey…" : "Sign in with a passkey"}
                </Button>

                <Link
                  to="/link"
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-strong bg-surface px-4 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <Monitor size={16} aria-hidden />
                  Link from another device (QR / code)
                </Link>
              </div>

              <form className="mt-5 flex flex-col gap-3.5 border-t border-subtle pt-5" onSubmit={handlePasswordSignIn}>
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                  Username
                  <Input
                    type="text"
                    name="username"
                    autoComplete="username webauthn"
                    placeholder="Choose saved passkey or type username"
                    required
                  />
                </label>

                {showPassword ? (
                  <>
                    <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                      Password
                      <Input
                        type="password"
                        name="password"
                        autoComplete="current-password"
                        minLength={8}
                        required
                      />
                    </label>
                    <Button type="submit" variant="secondary" size="md" disabled={pending} className="w-full">
                      {pending ? "Signing in…" : "Sign in with password"}
                    </Button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setShowPassword(true);
                      setError(null);
                    }}
                    className="inline-flex w-fit items-center gap-1.5 text-[13px] font-semibold text-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <Key size={14} aria-hidden />
                    Use password fallback instead
                  </button>
                )}

                {error && (
                  <p role="alert" className="text-sm text-danger">
                    {error}
                  </p>
                )}
              </form>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-subtle pt-4 text-sm text-secondary">
                <button
                  type="button"
                  onClick={() => {
                    setMode("create");
                    setError(null);
                  }}
                  className="font-semibold text-primary underline decoration-strong underline-offset-4 hover:decoration-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Create an account
                </button>
                <Link
                  to="/recover"
                  className="text-[13px] font-semibold text-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Lost your passkey?
                </Link>
              </div>
            </>
          )}

          {mode === "create" && (
            <>
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-primary">
                Create an account
              </h1>
              <p className="mt-1.5 text-sm text-secondary">
                Pick a username and register a passkey on this device or your phone.
              </p>

              <form className="mt-6 flex flex-col gap-4" onSubmit={handleCreateAccount}>
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                  Display name
                  <Input type="text" name="name" autoComplete="name" maxLength={60} required />
                </label>

                <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                  Username
                  <Input
                    type="text"
                    name="username"
                    autoComplete="username"
                    minLength={3}
                    maxLength={24}
                    pattern="[A-Za-z0-9_]{3,24}"
                    title="Use 3 to 24 letters, numbers, or underscores."
                    required
                  />
                </label>

                {error && (
                  <p role="alert" className="text-sm text-danger">
                    {error}
                  </p>
                )}

                <Button type="submit" variant="primary" size="lg" disabled={pending} className="mt-1 w-full">
                  <Fingerprint size={18} weight="bold" aria-hidden />
                  {pending ? "Registering passkey…" : "Continue with passkey"}
                </Button>
              </form>

              <p className="mt-5 text-sm text-secondary">
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("sign-in");
                    setError(null);
                  }}
                  className="font-semibold text-primary underline decoration-strong underline-offset-4 hover:decoration-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Sign in
                </button>
              </p>
            </>
          )}

          {mode === "2fa" && (
            <>
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-primary">
                Two-factor check
              </h1>
              <p className="mt-1.5 text-sm text-secondary">
                Enter a code from your authenticator app or a single-use backup code.
              </p>

              <div role="tablist" className="mt-5 grid grid-cols-2 gap-1.5 rounded-lg bg-canvas p-1">
                <button
                  type="button"
                  role="tab"
                  aria-selected={twoFactorMethod === "totp"}
                  onClick={() => {
                    setTwoFactorMethod("totp");
                    setError(null);
                  }}
                  className={`h-8 rounded-md text-[13px] font-semibold transition-colors duration-150 ${
                    twoFactorMethod === "totp"
                      ? "bg-surface text-primary"
                      : "text-secondary hover:text-primary"
                  }`}
                >
                  Authenticator
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={twoFactorMethod === "backup"}
                  onClick={() => {
                    setTwoFactorMethod("backup");
                    setError(null);
                  }}
                  className={`h-8 rounded-md text-[13px] font-semibold transition-colors duration-150 ${
                    twoFactorMethod === "backup"
                      ? "bg-surface text-primary"
                      : "text-secondary hover:text-primary"
                  }`}
                >
                  Backup code
                </button>
              </div>

              <form className="mt-4 flex flex-col gap-4" onSubmit={handleTwoFactorVerify}>
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                  {twoFactorMethod === "totp" ? "6-digit code" : "Backup code"}
                  <Input
                    type="text"
                    name="code"
                    inputMode={twoFactorMethod === "totp" ? "numeric" : "text"}
                    autoComplete="one-time-code"
                    placeholder={twoFactorMethod === "totp" ? "123456" : "Enter backup code"}
                    required
                  />
                </label>

                <label className="flex items-center gap-2 text-[13px] text-secondary">
                  <input
                    type="checkbox"
                    checked={trustDevice}
                    onChange={(event) => setTrustDevice(event.target.checked)}
                    className="size-4 rounded border-strong accent-[var(--accent)]"
                  />
                  Trust this device for 30 days
                </label>

                {error && (
                  <p role="alert" className="text-sm text-danger">
                    {error}
                  </p>
                )}

                <Button type="submit" variant="primary" size="lg" disabled={pending} className="w-full">
                  {pending ? "Verifying…" : "Verify"}
                </Button>
              </form>

              <button
                type="button"
                onClick={() => {
                  setMode("sign-in");
                  setError(null);
                }}
                className="mt-4 text-[13px] font-semibold text-secondary hover:text-primary"
              >
                Back to sign in
              </button>
            </>
          )}

          {mode === "recovery-codes" && recoveryCodes && (
            <>
              <div className="flex items-center gap-2 text-primary">
                <ShieldCheck size={22} weight="fill" className="text-accent" aria-hidden />
                <h1 className="text-xl font-semibold tracking-[-0.025em]">
                  Save your recovery codes
                </h1>
              </div>
              <p className="mt-1.5 text-sm text-secondary">
                Save these now—they won&apos;t be shown again. Without them, losing your passkeys
                means losing your account.
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg border border-subtle bg-canvas p-3 font-mono text-[13px] tabular-nums text-primary">
                {recoveryCodes.map((code) => (
                  <div key={code} className="select-all text-center">
                    {code}
                  </div>
                ))}
              </div>

              <div className="mt-3 flex gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={copyCodes} className="flex-1">
                  {copiedCodes ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
                  {copiedCodes ? "Copied" : "Copy"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => downloadRecoveryCodes(createdUsername || "muse", recoveryCodes)}
                  className="flex-1"
                >
                  <DownloadSimple size={15} aria-hidden />
                  Download .txt
                </Button>
              </div>

              <label className="mt-4 flex items-center gap-2 text-[13px] text-secondary">
                <input
                  type="checkbox"
                  checked={savedConfirmed}
                  onChange={(event) => setSavedConfirmed(event.target.checked)}
                  className="size-4 rounded border-strong accent-[var(--accent)]"
                />
                I saved these codes in a safe place
              </label>

              <Button
                type="button"
                variant="primary"
                size="lg"
                disabled={!savedConfirmed}
                onClick={() => finishSignIn()}
                className="mt-4 w-full"
              >
                Continue to muse
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/sign-in")({ component: SignIn });
