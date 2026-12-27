import { CheckCircle, Monitor, Play, XCircle } from "@phosphor-icons/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button, Input } from "../components/ui";
import { authClient } from "../lib/auth";
import { useSession } from "../lib/session";

function normalizeUserCode(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

function DeviceApprove() {
  const { data: session, isPending: sessionLoading } = useSession();

  const initialCode = new URLSearchParams(window.location.search).get("user_code") ?? "";
  const [userCode, setUserCode] = useState(initialCode);
  const [verifiedCode, setVerifiedCode] = useState<string | null>(null);
  const [state, setState] = useState<"entry" | "confirm" | "approved" | "denied">("entry");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function lookupCode(raw: string) {
    const clean = normalizeUserCode(raw);
    if (clean.length < 6) {
      setError("Enter the 8-character code shown on your other screen.");
      return;
    }

    setPending(true);
    setError(null);
    try {
      const { data, error: lookupError } = await authClient.device({
        query: { user_code: clean },
      });
      if (lookupError || !data) {
        setError(lookupError?.error_description ?? "Invalid or expired code.");
        return;
      }
      setVerifiedCode(clean);
      setState("confirm");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not verify that code.");
    } finally {
      setPending(false);
    }
  }

  useEffect(() => {
    if (!sessionLoading && session && initialCode && state === "entry" && !verifiedCode) {
      void lookupCode(initialCode);
    }
  }, [initialCode, session, sessionLoading, state, verifiedCode]);

  async function handleDecision(action: "approve" | "deny") {
    if (!verifiedCode) return;
    setPending(true);
    setError(null);
    try {
      const result =
        action === "approve"
          ? await authClient.device.approve({ userCode: verifiedCode })
          : await authClient.device.deny({ userCode: verifiedCode });

      if (result.error) {
        setError(result.error.error_description ?? "Could not complete request.");
        return;
      }
      setState(action === "approve" ? "approved" : "denied");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete request.");
    } finally {
      setPending(false);
    }
  }

  const redirectTarget = `/device${initialCode ? `?user_code=${encodeURIComponent(initialCode)}` : ""}`;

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

      <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center pb-12">
        <div className="rounded-xl border border-subtle bg-surface p-6 sm:p-7">
          {sessionLoading ? (
            <div role="status" aria-label="Loading session" className="py-6 motion-safe:animate-pulse">
              <div className="h-5 w-40 rounded bg-hover" />
              <div className="mt-3 h-4 w-64 rounded bg-hover" />
            </div>
          ) : !session ? (
            <>
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-primary">
                Sign in to approve device
              </h1>
              <p className="mt-1.5 text-sm text-secondary">
                Sign in on this device first so you can link your other screen.
              </p>
              <a
                href={`/sign-in?redirect=${encodeURIComponent(redirectTarget)}`}
                className="mt-5 inline-flex h-[var(--control-h-lg)] w-full items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg transition-[filter] duration-150 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Sign in
              </a>
            </>
          ) : state === "entry" ? (
            <>
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-primary">
                Approve a device
              </h1>
              <p className="mt-1.5 text-sm text-secondary">
                Enter the code shown on your TV or other screen to sign it in as{" "}
                <span className="font-semibold text-primary">
                  @{session.user.displayUsername ?? session.user.username ?? session.user.name}
                </span>
                .
              </p>

              <form
                className="mt-5 flex flex-col gap-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void lookupCode(userCode);
                }}
              >
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                  Device code
                  <Input
                    type="text"
                    value={userCode}
                    onChange={(event) => setUserCode(event.target.value)}
                    placeholder="XXXX-XXXX"
                    autoComplete="off"
                    className="font-mono uppercase tracking-[0.12em]"
                    required
                  />
                </label>

                {error && (
                  <p role="alert" className="text-sm text-danger">
                    {error}
                  </p>
                )}

                <Button type="submit" variant="primary" size="lg" disabled={pending} className="w-full">
                  {pending ? "Checking code…" : "Continue"}
                </Button>
              </form>
            </>
          ) : state === "confirm" ? (
            <>
              <div className="flex items-center gap-2.5">
                <Monitor size={22} className="text-accent" aria-hidden />
                <h1 className="text-xl font-semibold tracking-[-0.025em] text-primary">
                  Allow this device?
                </h1>
              </div>
              <p className="mt-2 text-sm text-secondary">
                Confirm the code matches what is on your other screen before approving.
              </p>

              <div className="mt-4 rounded-lg border border-subtle bg-canvas px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.14em] tabular-nums text-primary">
                {verifiedCode && verifiedCode.length === 8
                  ? `${verifiedCode.slice(0, 4)}-${verifiedCode.slice(4)}`
                  : verifiedCode}
              </div>

              {error && (
                <p role="alert" className="mt-3 text-sm text-danger">
                  {error}
                </p>
              )}

              <div className="mt-5 flex gap-2.5">
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  disabled={pending}
                  onClick={() => handleDecision("approve")}
                  className="flex-1"
                >
                  {pending ? "Working…" : "Approve"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  disabled={pending}
                  onClick={() => handleDecision("deny")}
                  className="flex-1"
                >
                  Deny
                </Button>
              </div>
            </>
          ) : state === "approved" ? (
            <div role="status" className="flex flex-col items-center gap-2 py-4 text-center">
              <CheckCircle size={36} weight="fill" className="text-accent" aria-hidden />
              <h1 className="text-xl font-semibold text-primary">Device approved</h1>
              <p className="text-sm text-secondary">
                Your other screen will finish signing in automatically.
              </p>
              <Link
                to="/"
                className="mt-3 inline-flex h-[var(--control-h-md)] items-center rounded-lg border border-strong px-4 text-sm font-semibold text-primary hover:bg-hover"
              >
                Back to muse
              </Link>
            </div>
          ) : (
            <div role="status" className="flex flex-col items-center gap-2 py-4 text-center">
              <XCircle size={36} className="text-danger" aria-hidden />
              <h1 className="text-xl font-semibold text-primary">Request denied</h1>
              <p className="text-sm text-secondary">No session was granted to that device.</p>
              <Link
                to="/"
                className="mt-3 inline-flex h-[var(--control-h-md)] items-center rounded-lg border border-strong px-4 text-sm font-semibold text-primary hover:bg-hover"
              >
                Back to muse
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/device")({ component: DeviceApprove });
