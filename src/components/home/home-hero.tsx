import { Play } from "@phosphor-icons/react";
import type { BackdropStyle, HeroStyle } from "../../lib/preferences";
import type { Video } from "../../lib/search/search";
import { Skeleton } from "../ui";
import { DurationBadge } from "../video/duration-badge";

export type ResumableVideo = {
  video: Video;
  positionSeconds: number;
  durationSeconds: number;
};

function formatClock(seconds: number) {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
    : `${minutes}:${String(rest).padStart(2, "0")}`;
}

function HeroBackdrop({ backdrop }: { backdrop: BackdropStyle }) {
  if (backdrop === "clean") return null;

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[var(--radius-card)]"
    >
      {/* Radial ambient backlight driven by --accent and --glow-opacity */}
      {(backdrop === "sonar" || backdrop === "aura") && (
        <div
          className="absolute -top-24 left-1/2 h-[420px] w-[760px] -translate-x-1/2 rounded-full blur-3xl transition-opacity duration-500"
          style={{
            opacity: "var(--glow-opacity)",
            background:
              "radial-gradient(ellipse at center, var(--accent) 0%, color-mix(in oklch, var(--accent) 32%, transparent) 42%, transparent 72%)",
          }}
        />
      )}

      {/* Concentric sonar rings */}
      {backdrop === "sonar" && (
        <div className="absolute left-1/2 top-[38%] -translate-x-1/2 -translate-y-1/2">
          <div className="relative flex size-24 items-center justify-center">
            <span className="studio-sonar-ring absolute size-24 rounded-full" />
            <span className="studio-sonar-ring absolute size-24 rounded-full" />
            <span className="studio-sonar-ring absolute size-24 rounded-full" />
            <span className="studio-sonar-ring absolute size-24 rounded-full" />
            <span className="studio-sonar-ring absolute size-24 rounded-full" />
            <span className="studio-sonar-ring absolute size-24 rounded-full" />
          </div>
        </div>
      )}

      {/* Subtle architectural hairline grid */}
      {backdrop === "grid" && (
        <div
          className="studio-grid-bg absolute inset-0 opacity-60"
          style={{
            maskImage: "radial-gradient(ellipse at 50% 30%, black 25%, transparent 80%)",
            WebkitMaskImage: "radial-gradient(ellipse at 50% 30%, black 25%, transparent 80%)",
          }}
        />
      )}
    </div>
  );
}

export function HomeHero({
  heroStyle,
  backdrop,
  customHeadline,
  userName,
  resumable,
  featuredVideo,
  loading = false,
  expectResumable = false,
  onPlay,
}: {
  heroStyle: HeroStyle;
  backdrop: BackdropStyle;
  customHeadline: string;
  userName?: string | null;
  resumable: ResumableVideo | null;
  featuredVideo: Video | null;
  loading?: boolean;
  expectResumable?: boolean;
  onPlay: (video: Video, startAt?: number) => void;
}) {
  const headline =
    customHeadline.trim() ||
    (userName ? `Welcome back, ${userName.split(" ")[0]}` : "Your stage, tuned to you");

  const spotlightVideo = loading ? null : (resumable?.video ?? featuredVideo);
  const isResumable = !loading && Boolean(resumable);
  const progressPct =
    resumable && resumable.durationSeconds > 0
      ? Math.min(100, Math.round((resumable.positionSeconds / resumable.durationSeconds) * 100))
      : 0;

  if (heroStyle === "minimal") {
    return (
      <section aria-label="Home header" className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-semibold tracking-[-0.025em] text-primary">
            {headline}
          </h1>
        </div>
      </section>
    );
  }

  if (heroStyle === "compact") {
    return (
      <section
        aria-label="Studio banner"
        aria-busy={loading || undefined}
        className="relative overflow-hidden border border-subtle bg-surface/85 px-4 py-3.5 sm:px-6 sm:py-4"
        style={{ borderRadius: "var(--radius-card)" }}
      >
        <HeroBackdrop backdrop={backdrop} />
        <div className="relative z-10 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-secondary sm:text-[12px]">
              {isResumable || (loading && expectResumable) ? "Ready to resume" : "Studio feed"}
            </p>
            <h1 className="mt-0.5 truncate text-[20px] font-medium tracking-[-0.025em] text-primary sm:text-[26px]">
              {headline}
            </h1>
          </div>

          {spotlightVideo ? (
            <button
              type="button"
              onClick={() =>
                onPlay(spotlightVideo, isResumable ? resumable?.positionSeconds : undefined)
              }
              aria-label={`${isResumable ? "Resume" : "Play"} ${spotlightVideo.title}`}
              className="group flex min-w-0 items-center gap-3 border border-subtle bg-canvas/75 p-2 text-left transition-colors duration-150 hover:border-strong hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:max-w-md lg:shrink-0"
              style={{ borderRadius: "var(--radius-thumb)" }}
            >
              <div
                className="relative aspect-video w-24 shrink-0 overflow-hidden bg-hover sm:w-28"
                style={{ borderRadius: "var(--radius-thumb)" }}
              >
                {spotlightVideo.thumbnail && (
                  <img
                    src={spotlightVideo.thumbnail}
                    alt=""
                    width={112}
                    height={63}
                    className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                )}
                <span
                  aria-hidden
                  className="absolute bottom-1 left-1 grid size-5 place-items-center rounded-full bg-accent text-accent-fg"
                >
                  <Play size={10} weight="fill" />
                </span>
                {!isResumable && <DurationBadge duration={spotlightVideo.duration} size="sm" />}
              </div>

              <div className="min-w-0 flex-1 pr-1">
                <p className="line-clamp-1 text-[13px] font-semibold text-primary">
                  {spotlightVideo.title}
                </p>
                {spotlightVideo.channel && (
                  <p className="truncate text-[11px] text-secondary">{spotlightVideo.channel}</p>
                )}
                {isResumable && resumable && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-hover">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <span className="shrink-0 text-[10px] tabular-nums text-muted">
                      {formatClock(resumable.positionSeconds)} /{" "}
                      {formatClock(resumable.durationSeconds)}
                    </span>
                  </div>
                )}
              </div>
            </button>
          ) : loading ? (
            <div
              aria-hidden="true"
              className="flex min-w-0 items-center gap-3 border border-subtle bg-canvas/75 p-2 lg:w-80 lg:max-w-md lg:shrink-0"
              style={{ borderRadius: "var(--radius-thumb)" }}
            >
              <Skeleton
                className="aspect-video w-24 shrink-0 bg-active sm:w-28"
                style={{ borderRadius: "var(--radius-thumb)" }}
              />
              <div className="flex min-w-0 flex-1 flex-col pr-1">
                <Skeleton className="my-[2px] h-3.5 w-4/5 bg-active" />
                <Skeleton className="my-[2px] h-3 w-1/2 bg-active" />
                {expectResumable && (
                  <div className="mt-1.5 flex h-[15px] items-center gap-2">
                    <Skeleton className="h-1 flex-1 bg-active" style={{ borderRadius: "9999px" }} />
                    <Skeleton className="h-2.5 w-14 shrink-0 bg-active" />
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Featured spotlight"
      aria-busy={loading || undefined}
      className="relative overflow-hidden border border-subtle bg-surface/65 p-4 sm:px-8 sm:py-9 lg:px-10 lg:py-11"
      style={{ borderRadius: "var(--radius-card)" }}
    >
      <HeroBackdrop backdrop={backdrop} />

      <div className="relative z-10 grid grid-cols-1 items-center gap-4 sm:gap-7 lg:grid-cols-[1.12fr_1fr] lg:gap-10">
        {/* Left editorial column */}
        <div className="flex min-w-0 flex-col items-start">
          {isResumable ? (
            <span
              className="mb-2.5 inline-flex items-center border border-subtle bg-canvas/70 px-2.5 py-0.5 text-[11px] font-medium text-secondary sm:mb-4 sm:px-3 sm:py-1 sm:text-[12px]"
              style={{ borderRadius: "var(--radius-control)" }}
            >
              Pick up where you left off
            </span>
          ) : loading && expectResumable ? (
            <Skeleton
              className="mb-2.5 inline-flex w-40 items-center border border-transparent bg-active px-2.5 py-0.5 text-[11px] sm:mb-4 sm:w-44 sm:px-3 sm:py-1 sm:text-[12px]"
              style={{ borderRadius: "var(--radius-control)" }}
            >
              &nbsp;
            </Skeleton>
          ) : null}

          <h1 className="text-[1.5rem] font-medium leading-[1.06] tracking-[-0.03em] text-primary sm:text-[clamp(2.25rem,4.2vw,3.85rem)] sm:leading-[0.98] sm:tracking-[-0.035em]">
            {headline}
          </h1>

          {spotlightVideo ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-6 sm:gap-2.5">
              <button
                type="button"
                onClick={() =>
                  onPlay(spotlightVideo, isResumable ? resumable?.positionSeconds : undefined)
                }
                className="studio-roll-btn inline-flex h-9 items-center bg-accent px-4 text-[13px] font-semibold text-accent-fg transition-colors duration-200 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:h-11 sm:px-6 sm:text-[14px]"
                style={{ borderRadius: "var(--radius-control)" }}
              >
                <span className="studio-roll-label">
                  <span className="studio-roll-primary">
                    <Play size={13} weight="fill" aria-hidden />
                    {isResumable ? "Resume watching" : "Play featured"}
                  </span>
                  <span aria-hidden className="studio-roll-clone">
                    <Play size={13} weight="fill" aria-hidden />
                    {isResumable ? "Resume watching" : "Play featured"}
                  </span>
                </span>
              </button>
            </div>
          ) : loading ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-6 sm:gap-2.5">
              <Skeleton
                className="h-9 w-36 bg-active sm:h-11 sm:w-44"
                style={{ borderRadius: "var(--radius-control)" }}
              />
            </div>
          ) : null}
        </div>

        {/* Right framed spotlight stage */}
        {spotlightVideo ? (
          <div
            className="group relative border border-subtle bg-canvas/60 p-1.5 shadow-[var(--shadow-float)] sm:p-2"
            style={{ borderRadius: "var(--radius-card)" }}
          >
            <button
              type="button"
              onClick={() =>
                onPlay(spotlightVideo, isResumable ? resumable?.positionSeconds : undefined)
              }
              aria-label={`Play ${spotlightVideo.title}`}
              className="block w-full overflow-hidden text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              style={{ borderRadius: "var(--radius-thumb)" }}
            >
              <div className="relative aspect-video w-full overflow-hidden bg-hover">
                {spotlightVideo.thumbnail && (
                  <img
                    src={spotlightVideo.thumbnail}
                    alt=""
                    width={640}
                    height={360}
                    onError={(event) => {
                      const img = event.currentTarget;
                      if (img.dataset.fallbackApplied) return;
                      img.dataset.fallbackApplied = "1";
                      img.src = `https://i.ytimg.com/vi/${spotlightVideo.id}/hqdefault.jpg`;
                    }}
                    className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none"
                  />
                )}
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
                />

                <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <p className="line-clamp-1 text-[14px] font-semibold text-white">
                      {spotlightVideo.title}
                    </p>
                    {spotlightVideo.channel && (
                      <p className="mt-0.5 truncate text-[12px] text-white/75">
                        {spotlightVideo.channel}
                      </p>
                    )}
                  </div>
                  <span
                    aria-hidden
                    className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-accent-fg shadow-md transition-transform duration-200 group-hover:scale-105 sm:size-10"
                  >
                    <Play size={14} weight="fill" />
                  </span>
                </div>

                {!isResumable && (
                  <DurationBadge
                    duration={spotlightVideo.duration}
                    className="bottom-auto right-2.5 top-2.5"
                  />
                )}
              </div>
            </button>

            {isResumable && resumable && (
              <div className="mt-2.5 flex items-center gap-2.5 px-1.5 pb-1">
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-hover">
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <span className="shrink-0 text-[11px] font-medium tabular-nums text-muted">
                  {formatClock(resumable.positionSeconds)} / {formatClock(resumable.durationSeconds)}
                </span>
              </div>
            )}
          </div>
        ) : loading ? (
          <div
            aria-hidden="true"
            className="relative border border-subtle bg-canvas/60 p-1.5 shadow-[var(--shadow-float)] sm:p-2"
            style={{ borderRadius: "var(--radius-card)" }}
          >
            <div
              className="relative aspect-video w-full overflow-hidden bg-hover"
              style={{ borderRadius: "var(--radius-thumb)" }}
            >
              <div className="absolute inset-0 bg-active/60 motion-safe:animate-pulse" />
              <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-3/4 bg-canvas/80" />
                  <Skeleton className="h-3 w-1/3 bg-canvas/60" />
                </div>
                <Skeleton
                  className="size-8 shrink-0 bg-canvas/80 sm:size-10"
                  style={{ borderRadius: "9999px" }}
                />
              </div>
            </div>

            {expectResumable && (
              <div className="mt-2.5 flex items-center gap-2.5 px-1.5 pb-1">
                <Skeleton className="h-1 flex-1 bg-active" style={{ borderRadius: "9999px" }} />
                <Skeleton className="h-[16.5px] w-16 shrink-0 bg-active" />
              </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
