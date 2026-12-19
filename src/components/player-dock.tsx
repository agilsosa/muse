import {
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
import { useEffect, useRef, useState } from "react";
import { saveServerProgress } from "../lib/history";
import { usePlayer } from "../lib/player";
import type { Video } from "../lib/search";
import { useSession } from "../lib/session";
import { saveWatchProgress } from "../lib/watch-progress";
import { loadYouTubeApi, type YouTubePlayer } from "../lib/youtube-api";
import { SaveToPlaylist } from "./save-to-playlist";
import { LikeButton } from "./like-button";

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
    const onChange = () => setFullscreen(document.fullscreenElement === panelRef.current);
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

  const control =
    "grid size-8 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

  const playbackRates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

  // shortcut: live streams report elapsed stream time as duration, so treat anything over 24h as live
  const live = duration > 24 * 60 * 60;

  return (
    <aside
      ref={panelRef}
      aria-label="Video dock"
      className="order-1 flex flex-col overflow-hidden rounded-xl bg-panel [&:fullscreen]:h-dvh wide:order-3"
    >
      <div className="aspect-video min-h-[200px] w-full bg-black [&:fullscreen]:aspect-auto [&:fullscreen]:min-h-0 [&:fullscreen]:flex-1 [&>div]:size-full [&>iframe]:size-full [&>iframe]:border-0">
        <div ref={hostRef} />
      </div>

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

        <div className="flex items-center gap-2">
          {queue && (
            <button
              type="button"
              onClick={toggleShuffle}
              aria-label="Shuffle queue"
              aria-pressed={shuffle}
              className={`${control} aria-pressed:bg-ink/5 aria-pressed:text-ink`}
            >
              <Shuffle size={16} weight={shuffle ? "bold" : "regular"} aria-hidden />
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
              <SkipBack size={16} aria-hidden />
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
              <CircleNotch size={18} className="animate-spin" aria-hidden />
            ) : playing ? (
              <Pause size={18} weight="fill" aria-hidden />
            ) : (
              <Play size={18} weight="fill" aria-hidden />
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
              <SkipForward size={16} aria-hidden />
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
              className={`${control} aria-pressed:bg-ink/5 aria-pressed:text-ink`}
            >
              {repeat === "one" ? (
                <RepeatOnce size={16} weight="bold" aria-hidden />
              ) : (
                <Repeat size={16} weight={repeat === "all" ? "bold" : "regular"} aria-hidden />
              )}
            </button>
          )}

          <input
            type="range"
            min={0}
            max={live ? 0 : Math.max(0, Math.floor(duration))}
            step={1}
            value={live ? 0 : Math.min(Math.floor(time), Math.floor(duration))}
            disabled={!ready || duration === 0 || live}
            aria-label="Seek"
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
            className="h-4 min-w-0 flex-1 cursor-pointer accent-ink disabled:cursor-default disabled:opacity-40"
          />

          <span className="shrink-0 text-[12px] tabular-nums text-ink-soft">
            {formatTime(time)}
            {live ? " · Live" : ` / ${formatTime(duration)}`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleMute}
            disabled={!ready}
            aria-label={muted ? "Unmute" : "Mute"}
            className={control}
          >
            {muted ? <SpeakerSlash size={18} aria-hidden /> : <SpeakerHigh size={18} aria-hidden />}
          </button>

          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={muted ? 0 : volume}
            disabled={!ready}
            aria-label="Volume"
            onChange={(event) => changeVolume(Number(event.target.value))}
            className="h-4 w-24 cursor-pointer accent-ink disabled:cursor-default disabled:opacity-40"
          />

          <select
            value={rate}
            disabled={!ready}
            aria-label="Playback speed"
            onChange={(event) => changeRate(Number(event.target.value))}
            className="ml-auto h-7 rounded-lg bg-transparent px-1 text-[12px] tabular-nums text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-40"
          >
            {playbackRates.map((value) => (
              <option key={value} value={value}>
                {value}×
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={toggleFullscreen}
            disabled={!ready}
            aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
            className={control}
          >
            {fullscreen ? <CornersIn size={18} aria-hidden /> : <CornersOut size={18} aria-hidden />}
          </button>
        </div>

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
    </aside>
  );
}
