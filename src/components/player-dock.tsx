import { CaretUp, UsersThree, X } from "@phosphor-icons/react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { usePlayer } from "../lib/player";
import { createRoom } from "../lib/rooms";
import type { Video } from "../lib/search";
import { useSession } from "../lib/session";
import { useYouTubePlayer } from "../lib/use-youtube-player";
import { LikeButton } from "./like-button";
import { PlayerControls } from "./player-controls";
import { SaveToPlaylist } from "./save-to-playlist";

function StartRoomButton({
  video,
  time,
  playing,
  rate,
}: {
  video: Video;
  time: number;
  playing: boolean;
  rate: number;
}) {
  const { data: session } = useSession();
  const { close } = usePlayer();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    if (!session) {
      navigate({ to: "/sign-in" });
      return;
    }

    setPending(true);
    setError(null);

    try {
      const { roomId } = await createRoom({
        video,
        positionSeconds: time,
        playing,
        rate,
      });
      close();
      navigate({ to: "/rooms/$id", params: { id: roomId } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start a room. Try again.");
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={start}
        disabled={pending}
        title={session ? undefined : "Sign in to start a room"}
        className="flex h-8 w-fit items-center gap-2 rounded-lg border border-line px-2.5 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <UsersThree size={16} aria-hidden />
        {pending ? "Starting room…" : "Start a room"}
      </button>

      {error && (
        <p role="alert" className="text-[12px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function PlayerDock({
  video,
  resumeAt,
  onClose,
}: {
  video: Video;
  resumeAt: number;
  onClose: () => void;
}) {
  const { queue, index, shuffle, repeat, next, previous, toggleShuffle, cycleRepeat } = usePlayer();

  const player = useYouTubePlayer({
    video,
    resumeAt,
    autoPlay: true,
    repeatOne: repeat === "one",
    trackHistory: true,
    onEnded: () => next(),
  });

  const queueControls = queue
    ? {
        shuffle,
        repeat,
        hasPrevious: !(index === 0 && repeat !== "all"),
        hasNext: !(index >= queue.items.length - 1 && repeat !== "all"),
      }
    : undefined;

  const controls = (
    <PlayerControls
      layout={player.fullscreen ? "stage" : "dock"}
      fullscreen={player.fullscreen}
      ready={player.ready}
      error={player.error}
      playing={player.playing}
      buffering={player.buffering}
      time={player.time}
      duration={player.duration}
      rate={player.rate}
      volume={player.volume}
      muted={player.muted}
      portalContainer={player.panelRef.current}
      queue={queueControls}
      onTogglePlay={player.togglePlayback}
      onSeek={player.seek}
      onRateChange={player.changeRate}
      onToggleMute={player.toggleMute}
      onVolumeChange={player.changeVolume}
      onToggleFullscreen={player.toggleFullscreen}
      onHideControls={() => player.setControlsHidden(true)}
      onToggleShuffle={queue ? toggleShuffle : undefined}
      onCycleRepeat={queue ? cycleRepeat : undefined}
      onPrevious={queue ? previous : undefined}
      onNext={queue ? next : undefined}
    />
  );

  return (
    <aside
      ref={player.panelRef}
      aria-label="Video dock"
      className={
        player.fullscreen
          ? "order-1 flex h-dvh flex-col overflow-hidden rounded-none bg-black wide:order-3"
          : "order-1 flex flex-col overflow-hidden rounded-xl bg-panel wide:order-3"
      }
    >
      <div
        className={`relative w-full overflow-hidden bg-black ${
          player.fullscreen ? "min-h-0 flex-1" : "aspect-video min-h-[200px]"
        }`}
      >
        <div className="absolute inset-0 [&>div]:size-full [&_iframe]:size-full [&_iframe]:border-0">
          <div ref={player.hostRef} className="size-full" />
        </div>
      </div>

      {player.fullscreen ? (
        <div className="shrink-0 bg-black">
          {player.error && (
            <p role="alert" className="px-3 py-1 text-[12px] text-red-300">
              {player.error}
            </p>
          )}

          {player.controlsHidden ? (
            <button
              type="button"
              onClick={() => player.setControlsHidden(false)}
              aria-label="Show controls"
              aria-expanded={false}
              className="flex h-3 w-full items-center justify-center bg-black text-white/40 transition-[height,background-color,color] duration-150 hover:h-6 hover:bg-white/10 hover:text-white focus-visible:h-6 focus-visible:bg-white/10 focus-visible:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white motion-reduce:transition-none"
            >
              <CaretUp size={12} aria-hidden />
            </button>
          ) : (
            <div className="border-t border-white/10 px-2 py-1 text-white/75">{controls}</div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-sm font-semibold">{video.title}</p>
              {video.channel && (
                <p className="mt-1 truncate text-[13px] text-ink-soft">{video.channel}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close player"
              className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <X size={18} aria-hidden />
            </button>
          </div>

          <div className="rounded-xl border border-line p-3">{controls}</div>

          {queue && (
            <div className="text-[12px] leading-5 text-ink-soft">
              <p className="truncate">
                <Link
                  to="/playlist/$id"
                  params={{ id: queue.playlistId }}
                  className="font-semibold text-ink transition-colors duration-150 hover:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  {queue.name}
                </Link>
              </p>
              <p className="truncate">
                {index + 1} of {queue.items.length}
                {queue.items[index + 1]
                  ? ` · Next: ${queue.items[index + 1].title}`
                  : " · Last video"}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-start gap-2">
            <StartRoomButton
              video={video}
              time={player.time}
              playing={player.playing}
              rate={player.rate}
            />
            <SaveToPlaylist video={video} />
            <LikeButton video={video} />
          </div>

          {player.error && (
            <p role="alert" className="text-[13px] text-danger">
              {player.error}
            </p>
          )}
        </div>
      )}
    </aside>
  );
}
