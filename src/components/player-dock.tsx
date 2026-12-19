import { Select } from "@base-ui/react/select";
import {
  CaretDown,
  CaretUp,
  Check,
  CircleNotch,
  CornersIn,
  CornersOut,
  Pause,
  Play,
  Repeat,
  RepeatOnce,
  Shuffle,
  SkipBack,
  SkipForward,
  SpeakerHigh,
  SpeakerSlash,
  X,
} from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { saveServerProgress } from "../lib/history";
import { usePlayer } from "../lib/player";
import type { Video } from "../lib/search";
import { useSession } from "../lib/session";
import { saveWatchProgress } from "../lib/watch-progress";
import { loadYouTubeApi, type YouTubePlayer } from "../lib/youtube-api";
import { SaveToPlaylist } from "./save-to-playlist";
import { LikeButton } from "./like-button";

const playbackRateOptions = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((value) => ({
  value,
  label: `${value}×`,
}));

function formatTime(seconds: number) {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
    : `${minutes}:${String(rest).padStart(2, "0")}`;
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
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const hostRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const scrubbing = useRef(false);
  const loaded = useRef<string | null>(null);
  const latestId = useRef(video.id);
  const nextRef = useRef(next);
  const repeatRef = useRef(repeat);
  const videoRef = useRef(video);
  const resumeRef = useRef(resumeAt);
  const timeRef = useRef(0);
  const durationRef = useRef(0);
  const lastSaved = useRef(0);
  const signedInRef = useRef(false);

  useEffect(() => {
    signedInRef.current = Boolean(session);
  }, [session]);

  function saveCurrent(video: Video, positionSeconds: number, durationSeconds: number) {
    if (!(positionSeconds > 0) || !(durationSeconds > 0) || durationSeconds > 24 * 60 * 60) return;
    if (signedInRef.current) {
      void saveServerProgress(video, positionSeconds, durationSeconds, queryClient);
      return;
    }
    saveWatchProgress({ video, positionSeconds, durationSeconds });
  }

  useEffect(() => {
    nextRef.current = next;
  }, [next]);

  useEffect(() => {
    repeatRef.current = repeat;
  }, [repeat]);

  useEffect(() => {
    latestId.current = video.id;
    videoRef.current = video;
  }, [video]);

  useEffect(() => {
    resumeRef.current = resumeAt;
  }, [resumeAt]);

  const [ready, setReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [controlsHidden, setControlsHidden] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [rate, setRate] = useState(1);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(100);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;

    loadYouTubeApi().then(() => {
      if (disposed || !hostRef.current || !window.YT) return;

      playerRef.current = new window.YT.Player(hostRef.current, {
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 0,
          enablejsapi: 1,
          fs: 0,
          iv_load_policy: 3,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            const iframe = playerRef.current?.getIframe();
            if (iframe) {
              iframe.title = `Playing ${video.title}`;
              iframe.allow =
                "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
            }
            loaded.current = latestId.current;
            playerRef.current?.loadVideoById(latestId.current, resumeRef.current || undefined);
            setReady(true);
          },
          onStateChange: (event) => {
            setPlaying(event.data === 1);
            setBuffering(event.data === 3);
            if (event.data === 2) saveCurrent(videoRef.current, timeRef.current, durationRef.current);
            if (event.data === 0) {
              if (repeatRef.current === "one") {
                playerRef.current?.seekTo(0, true);
                playerRef.current?.playVideo();
                return;
              }
              nextRef.current();
            }
          },
          onAutoplayBlocked: () => setPlaying(false),
          onError: () => setError("This video cannot play here."),
        },
      });
    }).catch(() => {
      if (!disposed) setError("The player could not load. Check your connection and try again.");
    });

    return () => {
      disposed = true;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
    // The player is created once; later videos load into the same instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready || loaded.current === video.id) return;

    loaded.current = video.id;
    timeRef.current = 0;
    durationRef.current = 0;
    setTime(0);
    setDuration(0);
    setError(null);
    playerRef.current?.loadVideoById(video.id, resumeRef.current || undefined);
  }, [video.id, ready]);

  useEffect(() => {
    const iframe = playerRef.current?.getIframe();
    if (iframe) iframe.title = `Playing ${video.title}`;
  }, [video.title, ready]);

  useEffect(() => {
    const onChange = () => {
      const active = document.fullscreenElement === panelRef.current;
      setFullscreen(active);
      if (!active) setControlsHidden(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    if (!ready || error) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== " " && event.key !== "k") return;

      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, button, a, [contenteditable='true']")) return;

      event.preventDefault();
      togglePlayback();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ready, error]);

  useEffect(() => {
    if (!ready || error) return;

    const interval = setInterval(() => {
      const player = playerRef.current;
      if (!player) return;

      const nextDuration = player.getDuration();
      if (Number.isFinite(nextDuration)) {
        durationRef.current = nextDuration;
        setDuration(nextDuration);
      }
      const nextTime = player.getCurrentTime();
      if (Number.isFinite(nextTime)) {
        timeRef.current = nextTime;
        if (!scrubbing.current) setTime(nextTime);
      }
      // shortcut: live streams report elapsed stream time as duration, so treat anything over 24h as live
      if (
        Date.now() - lastSaved.current >= 5000 &&
        nextDuration > 0 &&
        nextDuration <= 24 * 60 * 60 &&
        nextTime > 0
      ) {
        lastSaved.current = Date.now();
        saveCurrent(videoRef.current, nextTime, nextDuration);
      }
      const state = player.getPlayerState();
      setPlaying(state === 1);
      setBuffering(state === 3);
      const nextRate = player.getPlaybackRate();
      if (Number.isFinite(nextRate)) setRate(nextRate);
      const nextMuted = player.isMuted();
      if (typeof nextMuted === "boolean") setMuted(nextMuted);
      const nextVolume = player.getVolume();
      if (Number.isFinite(nextVolume)) setVolume(nextVolume);
    }, 500);

    return () => clearInterval(interval);
  }, [ready, error]);

  // Save the last position when the dock goes away or switches video.
  useEffect(() => {
    return () => {
      const durationSeconds = durationRef.current;
      const positionSeconds = timeRef.current;
      if (durationSeconds <= 0 || positionSeconds <= 0) return;
      if (durationSeconds > 24 * 60 * 60) return;
      saveCurrent(videoRef.current, positionSeconds, durationSeconds);
    };
  }, [video.id]);

  function togglePlayback() {
    const player = playerRef.current;
    if (!ready || !player) return;

    if (player.getPlayerState() === 1) {
      saveCurrent(videoRef.current, player.getCurrentTime(), player.getDuration());
      player.pauseVideo();
      return;
    }

    const total = player.getDuration();
    if (Number.isFinite(total) && player.getCurrentTime() >= total - 0.5) player.seekTo(0, true);
    player.playVideo();
  }

  function seek(value: number) {
    playerRef.current?.seekTo(value, true);
    setTime(value);
  }

  function toggleMute() {
    const player = playerRef.current;
    if (muted) {
      player?.unMute();
      setMuted(false);
    } else {
      player?.mute();
      setMuted(true);
    }
  }

  function changeVolume(value: number) {
    const player = playerRef.current;
    setVolume(value);
    setMuted(false);
    player?.unMute();
    player?.setVolume(value);
  }

  function changeRate(value: number) {
    setRate(value);
    playerRef.current?.setPlaybackRate(value);
  }

  async function toggleFullscreen() {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }

    await panelRef.current?.requestFullscreen().catch(() => {});
  }

  const control = fullscreen
    ? "grid size-7 shrink-0 place-items-center rounded-lg text-white/70 transition-colors duration-150 hover:bg-white/10 hover:text-white disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
    : "grid size-8 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

  const controlPressed = fullscreen
    ? "aria-pressed:bg-white/10 aria-pressed:text-white"
    : "aria-pressed:bg-ink/5 aria-pressed:text-ink";

  const rangeClass = fullscreen ? "player-range player-range-dark" : "player-range";
  const iconSize = fullscreen ? 16 : 18;
  const queueIconSize = fullscreen ? 14 : 16;

  // shortcut: live streams report elapsed stream time as duration, so treat anything over 24h as live
  const live = duration > 24 * 60 * 60;
  const seekMax = live ? 0 : Math.max(0, Math.floor(duration));
  const seekValue = live ? 0 : Math.min(Math.floor(time), Math.floor(duration));
  const seekFill = seekMax > 0 ? `${(seekValue / seekMax) * 100}%` : "0%";
  const volumeValue = muted ? 0 : volume;

  const playbackControls = (
    <>
      {queue && (
        <button
          type="button"
          onClick={toggleShuffle}
          aria-label="Shuffle queue"
          aria-pressed={shuffle}
          className={`${control} ${controlPressed}`}
        >
          <Shuffle size={queueIconSize} weight={shuffle ? "bold" : "regular"} aria-hidden />
        </button>
      )}

      {queue && (
        <button
          type="button"
          onClick={previous}
          disabled={!ready || (index === 0 && repeat !== "all")}
          aria-label="Previous video"
          className={control}
        >
          <SkipBack size={queueIconSize} aria-hidden />
        </button>
      )}

      <button
        type="button"
        onClick={togglePlayback}
        disabled={!ready || Boolean(error)}
        aria-label={buffering ? "Buffering" : playing ? "Pause" : "Play"}
        className={control}
      >
        {buffering ? (
          <CircleNotch size={iconSize} className="animate-spin" aria-hidden />
        ) : playing ? (
          <Pause size={iconSize} weight="fill" aria-hidden />
        ) : (
          <Play size={iconSize} weight="fill" aria-hidden />
        )}
      </button>

      {queue && (
        <button
          type="button"
          onClick={next}
          disabled={!ready || (index >= queue.items.length - 1 && repeat !== "all")}
          aria-label="Next video"
          className={control}
        >
          <SkipForward size={queueIconSize} aria-hidden />
        </button>
      )}

      {queue && (
        <button
          type="button"
          onClick={cycleRepeat}
          aria-label={
            repeat === "one" ? "Repeat one" : repeat === "all" ? "Repeat all" : "Repeat off"
          }
          aria-pressed={repeat !== "off"}
          className={`${control} ${controlPressed}`}
        >
          {repeat === "one" ? (
            <RepeatOnce size={queueIconSize} weight="bold" aria-hidden />
          ) : (
            <Repeat size={queueIconSize} weight={repeat === "all" ? "bold" : "regular"} aria-hidden />
          )}
        </button>
      )}

      <input
        type="range"
        min={0}
        max={seekMax}
        step={1}
        value={seekValue}
        disabled={!ready || duration === 0 || live}
        aria-label="Seek"
        style={{ "--range-fill": seekFill } as CSSProperties}
        onPointerDown={() => {
          scrubbing.current = true;
        }}
        onChange={(event) => setTime(Number(event.target.value))}
        onPointerUp={(event) => {
          scrubbing.current = false;
          seek(Number(event.currentTarget.value));
        }}
        onKeyDown={() => {
          scrubbing.current = true;
        }}
        onKeyUp={(event) => {
          scrubbing.current = false;
          seek(Number(event.currentTarget.value));
        }}
        onBlur={(event) => {
          if (!scrubbing.current) return;
          scrubbing.current = false;
          seek(Number(event.currentTarget.value));
        }}
        className={`${rangeClass} min-w-0 flex-1`}
      />

      <span
        className={`shrink-0 tabular-nums ${
          fullscreen ? "text-[11px] text-white/65" : "text-[12px] text-ink-soft"
        }`}
      >
        {formatTime(time)}
        {live ? " · Live" : ` / ${formatTime(duration)}`}
      </span>
    </>
  );

  const audioControls = (
    <>
      <button
        type="button"
        onClick={toggleMute}
        disabled={!ready}
        aria-label={muted ? "Unmute" : "Mute"}
        className={control}
      >
        {muted ? <SpeakerSlash size={iconSize} aria-hidden /> : <SpeakerHigh size={iconSize} aria-hidden />}
      </button>

      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={volumeValue}
        disabled={!ready}
        aria-label="Volume"
        style={{ "--range-fill": `${volumeValue}%` } as CSSProperties}
        onChange={(event) => changeVolume(Number(event.target.value))}
        className={`${rangeClass} ${fullscreen ? "hidden w-16 sm:block" : "w-24"}`}
      />

      <Select.Root
        items={playbackRateOptions}
        value={rate}
        disabled={!ready}
        onValueChange={(next) => {
          if (next !== null && next !== rate) changeRate(next);
        }}
      >
        <Select.Trigger
          aria-label="Playback speed"
          className={
            fullscreen
              ? "flex h-6 shrink-0 items-center gap-1 rounded-lg bg-transparent px-1.5 text-[11px] tabular-nums text-white/70 transition-colors duration-150 hover:bg-white/10 hover:text-white disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white data-popup-open:bg-white/10 data-popup-open:text-white"
              : "ml-auto flex h-7 shrink-0 items-center gap-1 rounded-lg bg-transparent px-1.5 text-[12px] tabular-nums text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink data-popup-open:bg-ink/5 data-popup-open:text-ink"
          }
        >
          <Select.Value />
          <Select.Icon className="flex opacity-75">
            <CaretDown size={11} aria-hidden />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal container={fullscreen ? panelRef : undefined}>
          <Select.Positioner
            side={fullscreen ? "top" : "bottom"}
            align="end"
            sideOffset={6}
            className="z-50"
          >
            <Select.Popup
              className={
                fullscreen
                  ? "min-w-20 rounded-xl border border-white/15 bg-black p-1 text-white/85 transition-[opacity,transform] duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none"
                  : "min-w-20 rounded-xl border border-line bg-panel p-1 text-ink transition-[opacity,transform] duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none"
              }
            >
              <Select.List>
                {playbackRateOptions.map((option) => (
                  <Select.Item
                    key={option.value}
                    value={option.value}
                    className={
                      fullscreen
                        ? "flex cursor-default items-center justify-between gap-2 rounded-lg px-2 py-1 text-[11px] tabular-nums outline-none data-highlighted:bg-white/10 data-highlighted:text-white data-selected:font-semibold data-selected:text-white"
                        : "flex cursor-default items-center justify-between gap-2 rounded-lg px-2 py-1 text-[12px] tabular-nums outline-none data-highlighted:bg-ink/5 data-selected:font-semibold"
                    }
                  >
                    <Select.ItemText>{option.label}</Select.ItemText>
                    <Select.ItemIndicator
                      className={fullscreen ? "flex text-white/70" : "flex text-ink-soft"}
                    >
                      <Check size={fullscreen ? 11 : 12} aria-hidden />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>

      {fullscreen && (
        <button
          type="button"
          onClick={() => setControlsHidden(true)}
          aria-label="Hide controls"
          aria-expanded={true}
          className={control}
        >
          <CaretDown size={15} aria-hidden />
        </button>
      )}

      <button
        type="button"
        onClick={toggleFullscreen}
        disabled={!ready}
        aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
        className={control}
      >
        {fullscreen ? <CornersIn size={iconSize} aria-hidden /> : <CornersOut size={iconSize} aria-hidden />}
      </button>
    </>
  );

  return (
    <aside
      ref={panelRef}
      aria-label="Video dock"
      className={
        fullscreen
          ? "order-1 flex h-dvh flex-col overflow-hidden rounded-none bg-black wide:order-3"
          : "order-1 flex flex-col overflow-hidden rounded-xl bg-panel wide:order-3"
      }
    >
      <div
        className={`w-full bg-black [&>div]:size-full [&>iframe]:size-full [&>iframe]:border-0 ${
          fullscreen ? "min-h-0 flex-1" : "aspect-video min-h-[200px]"
        }`}
      >
        <div ref={hostRef} />
      </div>

      {fullscreen ? (
        <div className="shrink-0 bg-black">
          {error && (
            <p role="alert" className="px-3 py-1 text-[12px] text-red-300">
              {error}
            </p>
          )}
          {controlsHidden ? (
            <button
              type="button"
              onClick={() => setControlsHidden(false)}
              aria-label="Show controls"
              aria-expanded={false}
              className="flex h-3 w-full items-center justify-center bg-black text-white/40 transition-[height,background-color,color] duration-150 hover:h-6 hover:bg-white/10 hover:text-white focus-visible:h-6 focus-visible:bg-white/10 focus-visible:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white motion-reduce:transition-none"
            >
              <CaretUp size={12} aria-hidden />
            </button>
          ) : (
            <div className="flex items-center gap-1.5 border-t border-white/10 px-2 py-1 text-white/75">
              {playbackControls}
              {audioControls}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-start gap-3">
            <div className="min-w-0">
              <p className="line-clamp-2 text-sm font-semibold">{video.title}</p>
              <p className="mt-1 truncate text-[13px] text-ink-soft">{video.channel}</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close player" className={`${control} ml-auto shrink-0`}>
              <X size={18} aria-hidden />
            </button>
          </div>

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

          <div className="flex items-center gap-2">{playbackControls}</div>

          <div className="flex items-center gap-2">{audioControls}</div>

          <div className="flex flex-wrap items-start gap-2">
            <SaveToPlaylist video={video} />
            <LikeButton video={video} />
          </div>

          {error && (
            <p role="alert" className="text-[13px] text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </aside>
  );
}
