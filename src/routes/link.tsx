import { ArrowClockwise, CheckCircle, Play, WarningCircle } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { QrCode } from "../components/qr-code";
import { Button } from "../components/ui";
import { authClient } from "../lib/auth";

interface DevicePairing {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  expiresAt: number;
  intervalSeconds: number;
}

function formatUserCode(raw: string): string {
  const clean = raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (clean.length === 8) return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  return clean;
}

function LinkScreen() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [pairing, setPairing] = useState<DevicePairing | null>(null);
  const [status, setStatus] = useState<"loading" | "waiting" | "approved" | "denied" | "expired" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const startPairing = useCallback(async () => {
    setStatus("loading");
    setError(null);
    setPairing(null);

    try {
      const { data, error: reqError } = await authClient.device.code({
        client_id: "muse-web-secondary",
      });

      if (reqError || !data) {
        setStatus("error");
        setError(reqError?.error_description ?? "Could not start device linking.");
        return;
      }

      const origin = window.location.origin;
      const baseUri = data.verification_uri.startsWith("http")
        ? data.verification_uri
        : `${origin}${data.verification_uri}`;
      const completeUri = data.verification_uri_complete
        ? data.verification_uri_complete.startsWith("http")
          ? data.verification_uri_complete
          : `${origin}${data.verification_uri_complete}`
        : `${baseUri}?user_code=${encodeURIComponent(data.user_code)}`;

      const expiresAt = Date.now() + (data.expires_in ?? 600) * 1000;
      setPairing({
        deviceCode: data.device_code,
        userCode: data.user_code,
        verificationUri: baseUri,
        verificationUriComplete: completeUri,
        expiresAt,
        intervalSeconds: data.interval ?? 5,
      });
      setRemainingSeconds(data.expires_in ?? 600);
      setStatus("waiting");
    } catch (cause) {
      setStatus("error");
      setError(cause instanceof Error ? cause.message : "Could not start device linking.");
    }
  }, []);

  useEffect(() => {
    void startPairing();
  }, [startPairing]);

  // Countdown timer
  useEffect(() => {
    if (status !== "waiting" || !pairing) return;
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((pairing.expiresAt - Date.now()) / 1000));
      setRemainingSeconds(left);
      if (left <= 0) {
        setStatus("expired");
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pairing, status]);

  // Poll /api/auth/device/token
  useEffect(() => {
    if (status !== "waiting" || !pairing) return;
    let cancelled = false;
    let pollMs = Math.max(3, pairing.intervalSeconds) * 1000;
    let timeoutId: number | undefined;

    async function poll() {
      if (cancelled || !pairing) return;
      if (Date.now() >= pairing.expiresAt) {
        setStatus("expired");
        return;
      }

      try {
        const { data, error: pollErr } = await authClient.device.token({
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
          device_code: pairing.deviceCode,
          client_id: "muse-web-secondary",
        });

        if (cancelled) return;

        if (data?.access_token) {
          setStatus("approved");
          return;
        }

        const errCode =
          (pollErr as { error?: string; code?: string } | null)?.error ??
          (pollErr as { code?: string } | null)?.code ??
          "";

        if (errCode === "access_denied") {
          setStatus("denied");
          return;
        }
        if (errCode === "expired_token") {
          setStatus("expired");
          return;
        }
        if (errCode === "slow_down") {
          pollMs += 5000;
        }
      } catch {
        // Keep polling until expiry on transient network hiccups
      }

      if (!cancelled) {
        timeoutId = window.setTimeout(() => void poll(), pollMs);
      }
    }

    timeoutId = window.setTimeout(() => void poll(), pollMs);
    return () => {
      cancelled = true;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, [pairing, status]);

  // Finish sign-in and redirect once approved
  useEffect(() => {
    if (status !== "approved") return;
    let cancelled = false;
    let timeoutId: number | undefined;

    void (async () => {
      await queryClient.invalidateQueries({ queryKey: ["session"] });
      if (cancelled) return;
      timeoutId = window.setTimeout(() => {
        if (!cancelled) void navigate({ to: "/" });
      }, 600);
    })();

    return () => {
      cancelled = true;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, [navigate, queryClient, status]);

  const mins = Math.floor(remainingSeconds / 60);
  const secs = String(remainingSeconds % 60).padStart(2, "0");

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

      <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center pb-12">
        <div className="rounded-xl border border-subtle bg-surface p-6 sm:p-7">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-primary">
            Link this screen
          </h1>
          <p className="mt-1.5 text-sm text-secondary">
            Scan the QR code on a device that is already signed in, or enter the code at{" "}
            <span className="font-semibold text-primary">/device</span>.
          </p>

          {status === "loading" && (
            <div role="status" aria-label="Generating pairing code" className="mt-6 flex flex-col items-center gap-4 py-6 motion-safe:animate-pulse">
              <div className="size-48 rounded-lg bg-hover" />
              <div className="h-8 w-40 rounded-md bg-hover" />
            </div>
          )}

          {status === "waiting" && pairing && (
            <div className="mt-6 flex flex-col items-center gap-4">
              <QrCode
                value={pairing.verificationUriComplete}
                label={`QR code to link device with code ${formatUserCode(pairing.userCode)}`}
                size={192}
              />

              <div className="text-center">
                <p className="text-[12px] font-semibold text-secondary">Short code</p>
                <p className="mt-1 font-mono text-3xl font-bold tracking-[0.14em] tabular-nums text-primary select-all">
                  {formatUserCode(pairing.userCode)}
                </p>
                <p className="mt-2 text-[12px] tabular-nums text-secondary">
                  Waiting for approval · expires in {mins}:{secs}
                </p>
              </div>
            </div>
          )}

          {status === "approved" && (
            <div role="status" className="mt-6 flex flex-col items-center gap-2 py-6 text-center">
              <CheckCircle size={36} weight="fill" className="text-accent" aria-hidden />
              <p className="text-base font-semibold text-primary">Device linked</p>
              <p className="text-sm text-secondary">Signing you in…</p>
            </div>
          )}

          {(status === "denied" || status === "expired" || status === "error") && (
            <div role="alert" className="mt-6 flex flex-col items-center gap-3 py-4 text-center">
              <WarningCircle size={32} className="text-danger" aria-hidden />
              <p className="text-sm text-primary">
                {status === "denied"
                  ? "That link request was denied."
                  : status === "expired"
                    ? "That code expired before it was approved."
                    : error ?? "Could not generate a pairing code."}
              </p>
              <Button type="button" variant="primary" size="md" onClick={startPairing}>
                <ArrowClockwise size={15} aria-hidden />
                Generate a new code
              </Button>
            </div>
          )}

          <div className="mt-6 border-t border-subtle pt-4 text-sm text-secondary">
            <Link
              to="/sign-in"
              className="font-semibold text-primary underline decoration-strong underline-offset-4 hover:decoration-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Back to sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/link")({ component: LinkScreen });
