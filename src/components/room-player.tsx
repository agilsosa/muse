import { CaretUp, Play } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";
import { playbackPositionAt, type RoomPlayback, type RoomPlaybackInput } from "../lib/rooms";
import { useYouTubePlayer } from "../lib/use-youtube-player";
import { PlayerControls } from "./player-controls";

export function RoomPlayer({
  playback,
  canControl,
  onPlayback,
  onPlaybackEnded,
  embedded = false,
  compact = false,
}: {
  playback: RoomPlayback;
  canControl: boolean;
  onPlayback: (input: RoomPlaybackInput) => boolean | void;
  onPlaybackEnded?: () => boolean;
  embedded?: boolean;
  compact?: boolean;
}) {
  const playbackRef = useRef(playback);
  const canControlRef = useRef(canControl);
  const onPlaybackRef = useRef(onPlayback);
  const onPlaybackEndedRef = useRef(onPlaybackEnded);
  const toggleRef = useRef<() => void>(() => {});

  playbackRef.current = playback;
  canControlRef.current = canControl;
  onPlaybackRef.current = onPlayback;
  onPlaybackEndedRef.current = onPlaybackEnded;

  const player = useYouTubePlayer({
    video: playback.video,
    resumeAt: () => playbackPositionAt(playbackRef.current, Date.now()),
    autoPlay: playback.playing,
    trackHistory: false,
    onEnded: ({ time, duration }) => {
      if (!canControlRef.current) return;
      if (onPlaybackEndedRef.current?.()) return;
      const current = playbackRef.current;
      if (!current.video) return;
      onPlaybackRef.current({
        video: current.video,
        playing: false,
        positionSeconds: Number.isFinite(duration) && duration > 0 ? duration : time,
        rate: current.rate,
      });
    },
    keyboardToggle: () => toggleRef.current(),
  });

  const loadedId = player.loadedVideoId;
  const ready = player.ready;
  const videoId = playback.video?.id;

  useEffect(() => {
    if (!ready || !loadedId || !videoId || loadedId !== videoId) return;

    const current = playbackRef.current;
    const target = playbackPositionAt(current, Date.now());
    const actualRate = player.getPlaybackRate();
    const actualTime = player.getCurrentTime();

    if (Math.abs(actualRate - current.rate) > 0.01) player.changeRate(current.rate);
    if (Math.abs(actualTime - target) > 1.25) player.seek(target);

    if (current.playing) player.play();
    else player.pause();
  }, [loadedId, ready, videoId, playback]);

  useEffect(() => {
    if (!ready || !loadedId || !videoId || loadedId !== videoId) return;

    const interval = setInterval(() => {
      const current = playbackRef.current;
      if (!current.playing || !current.video) return;

      const state = player.getPlayerState();
      if (state === 3 || state !== 1) return;

      const target = playbackPositionAt(current, Date.now());
      if (Math.abs(player.getCurrentTime() - target) > 2.5) player.seek(target);
    }, 2000);

    return () => clearInterval(interval);
  }, [loadedId, ready, videoId]);

  function togglePlayback() {
    if (!canControlRef.current) return;

    const current = playbackRef.current;
    const video = current.video;
    if (!video) return;

    const playingNow = player.getPlayerState() === 1;
    const nextPlaying = !playingNow;
    const duration = player.getDuration();
    let position = Math.max(0, player.getCurrentTime());

    if (nextPlaying) {
      if (Number.isFinite(duration) && duration > 0 && position >= duration - 0.5) {
        position = 0;
        player.seek(0);
      }
      player.play();
    } else {
      player.pause();
    }

    onPlaybackRef.current({
      video,
      playing: nextPlaying,
      positionSeconds: position,
      rate: current.rate,
    });
  }

  toggleRef.current = togglePlayback;

  function seek(value: number) {
    if (!canControlRef.current) return;
    const current = playbackRef.current;
    if (!current.video) return;

    player.seek(value);
    onPlaybackRef.current({
      video: current.video,
      playing: current.playing,
      positionSeconds: value,
      rate: current.rate,
    });
  }

  function changeRate(value: number) {
    if (!canControlRef.current) return;
    const current = playbackRef.current;
    if (!current.video) return;

    player.changeRate(value);
    onPlaybackRef.current({
      video: current.video,
      playing: current.playing,
      positionSeconds: Math.max(0, player.getCurrentTime()),
      rate: value,
    });
  }

  function resumeBlocked() {
    const current = playbackRef.current;
    if (current.playing) {
      const target = playbackPositionAt(current, Date.now());
      const duration = player.getDuration();
      player.seek(Number.isFinite(duration) && duration > 0 ? Math.min(target, duration) : target);
    }
    player.play();
  }

  return (
    <div
      ref={player.panelRef}
      className={
        player.fullscreen
          ? "flex h-dvh flex-col overflow-hidden bg-black"
          : embedded
            ? "flex flex-col overflow-hidden bg-panel"
            : "flex flex-col overflow-hidden rounded-xl border border-line bg-panel"
      }
    >
      {playback.video ? (
        <div
          className={`relative w-full overflow-hidden bg-black ${
            player.fullscreen ? "min-h-0 flex-1" : "aspect-video"
          }`}
        >
          <div className="absolute inset-0 [&>div]:size-full [&_iframe]:size-full [&_iframe]:border-0">
            <div ref={player.hostRef} className="size-full" />
          </div>

          {player.autoplayBlocked && !player.playing && !compact && (
            <div className="absolute inset-0 grid place-items-center bg-black/60 p-4 text-center">
              <div className="max-w-[34ch]">
                <p className="text-sm font-semibold text-white">Autoplay is paused</p>
                <p className="mt-1 text-[13px] leading-5 text-white/70">
                  Click to jump to the room's current spot.
                </p>
                <button
                  type="button"
                  onClick={resumeBlocked}
                  className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-black transition-colors duration-150 hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <Play size={15} weight="fill" aria-hidden />
                  Play video
                </button>
              </div>
            </div>
          )}
        </div>
      ) : compact ? (
        <div className="aspect-video w-full bg-black" />
      ) : (
        <div className="grid aspect-video w-full place-items-center bg-black px-6 text-center">
          <div className="max-w-[34ch]">
            <p className="text-sm font-semibold text-white">No video playing</p>
            <p className="mt-1 text-[13px] leading-5 text-white/65">
              {canControl
                ? "Pick a video below to start watching together."
                : "The host will choose a video soon."}
            </p>
          </div>
        </div>
      )}

      {playback.video &&
        (player.fullscreen ? (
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
              <div className="border-t border-white/10 px-2 py-1 text-white/75">
                <PlayerControls
                  layout="stage"
                  fullscreen
                  ready={player.ready}
                  error={player.error}
                  canControl={canControl}
                  playing={player.playing}
                  buffering={player.buffering}
                  time={player.time}
                  duration={player.duration}
                  rate={player.rate}
                  volume={player.volume}
                  muted={player.muted}
                  portalContainer={player.panelRef.current}
                  onTogglePlay={togglePlayback}
                  onSeek={seek}
                  onRateChange={changeRate}
                  onToggleMute={player.toggleMute}
                  onVolumeChange={player.changeVolume}
                  onToggleFullscreen={player.toggleFullscreen}
                  onHideControls={() => player.setControlsHidden(true)}
                />
              </div>
            )}
          </div>
        ) : !compact ? (
          <div className="border-t border-line bg-panel p-3">
            {player.error && (
              <p role="alert" className="mb-2 text-[13px] text-danger">
                {player.error}
              </p>
            )}
            <PlayerControls
              layout="stage"
              fullscreen={false}
              ready={player.ready}
              error={player.error}
              canControl={canControl}
              playing={player.playing}
              buffering={player.buffering}
              time={player.time}
              duration={player.duration}
              rate={player.rate}
              volume={player.volume}
              muted={player.muted}
              onTogglePlay={togglePlayback}
              onSeek={seek}
              onRateChange={changeRate}
              onToggleMute={player.toggleMute}
              onVolumeChange={player.changeVolume}
              onToggleFullscreen={player.toggleFullscreen}
            />
          </div>
        ) : null)}
    </div>
  );
}
