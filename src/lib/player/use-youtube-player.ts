import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { saveServerProgress } from "../library/history";
import type { Video } from "../search/search";
import { useSession } from "../auth/session";
import { saveWatchProgress } from "./watch-progress";
import { loadYouTubeApi, type YouTubePlayer } from "./youtube-api";

export type EndedInfo = { time: number; duration: number };
export type ExternalVideoInfo = { videoId: string; title: string; channel: string };

const youtubeVideoIdPattern = /^[A-Za-z0-9_-]{11}$/;

type Options = {
  video: Video | null;
  resumeAt?: number | (() => number);
  autoPlay?: boolean;
  repeatOne?: boolean;
  trackHistory?: boolean;
  onEnded?: (info: EndedInfo) => void;
  onStateChange?: (state: number, time: number, rate: number) => void;
  onPlaybackRateChange?: (rate: number, time: number) => void;
  onExternalVideoChange?: (info: ExternalVideoInfo) => boolean;
  keyboardToggle?: () => void;
};

const maxHistoryDurationSeconds = 24 * 60 * 60;
const volumeStorageKey = "muse-volume";
const defaultVolume = { volume: 100, muted: false };

function readPlayerVolume() {
  try {
    const raw = JSON.parse(localStorage.getItem(volumeStorageKey) ?? "null") as {
      volume?: unknown;
      muted?: unknown;
    } | null;
    if (!raw || typeof raw !== "object") return defaultVolume;
    const volume =
      typeof raw.volume === "number" && Number.isFinite(raw.volume)
        ? Math.min(100, Math.max(0, Math.round(raw.volume)))
        : defaultVolume.volume;
    return {
      volume,
      muted: typeof raw.muted === "boolean" ? raw.muted : defaultVolume.muted,
    };
  } catch {
    return defaultVolume;
  }
}

function savePlayerVolume(value: { volume: number; muted: boolean }) {
  try {
    localStorage.setItem(volumeStorageKey, JSON.stringify(value));
  } catch {
    // Private mode or a full quota: remembering volume is a nicety, playback still works.
  }
}

export function useYouTubePlayer({
  video,
  resumeAt = 0,
  autoPlay = true,
  repeatOne = false,
  trackHistory = true,
  onEnded,
  onStateChange,
  onPlaybackRateChange,
  onExternalVideoChange,
  keyboardToggle,
}: Options) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const signedInRef = useRef(false);

  useEffect(() => {
    signedInRef.current = Boolean(session);
  }, [session]);

  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const loaded = useRef<string | null>(null);
  const timeRef = useRef(0);
  const durationRef = useRef(0);
  const lastSaved = useRef(0);

  const videoRef = useRef(video);
  const resumeRef = useRef<number | (() => number)>(resumeAt);
  const autoPlayRef = useRef(autoPlay);
  const repeatOneRef = useRef(repeatOne);
  const trackHistoryRef = useRef(trackHistory);
  const onEndedRef = useRef(onEnded);
  const onStateChangeRef = useRef(onStateChange);
  const onPlaybackRateChangeRef = useRef(onPlaybackRateChange);
  const onExternalVideoChangeRef = useRef(onExternalVideoChange);
  const keyboardToggleRef = useRef(keyboardToggle);
  const toggleRef = useRef<() => void>(() => {});

  useEffect(() => {
    videoRef.current = video;
    resumeRef.current = resumeAt;
    autoPlayRef.current = autoPlay;
    repeatOneRef.current = repeatOne;
    trackHistoryRef.current = trackHistory;
    onEndedRef.current = onEnded;
    onStateChangeRef.current = onStateChange;
    onPlaybackRateChangeRef.current = onPlaybackRateChange;
    onExternalVideoChangeRef.current = onExternalVideoChange;
    keyboardToggleRef.current = keyboardToggle;
  });

  const [loadedVideoId, setLoadedVideoId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [rate, setRate] = useState(1);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(() => readPlayerVolume().volume);
  const [muted, setMuted] = useState(() => readPlayerVolume().muted);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    savePlayerVolume({ volume, muted });
  }, [volume, muted]);

  function applyVolumePreference() {
    const player = playerRef.current;
    if (!player) return;
    const preference = readPlayerVolume();
    player.setVolume(preference.volume);
    if (preference.muted) player.mute();
    else player.unMute();
    setVolume(preference.volume);
    setMuted(preference.muted);
  }

  function readStartAt() {
    const value = resumeRef.current;
    const seconds = typeof value === "function" ? value() : value;
    return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  }

  function saveCurrent(target: Video | null, positionSeconds: number, durationSeconds: number) {
    if (!trackHistoryRef.current || !target) return;
    if (
      !(positionSeconds > 0) ||
      !(durationSeconds > 0) ||
      durationSeconds > maxHistoryDurationSeconds
    ) {
      return;
    }

    if (signedInRef.current) {
      void saveServerProgress(target, positionSeconds, durationSeconds, queryClient);
      return;
    }
    saveWatchProgress({ video: target, positionSeconds, durationSeconds });
  }

  function loadVideo(target: Video, startAt: number, shouldPlay: boolean) {
    const player = playerRef.current;
    if (!player) return;
    setError(null);
    const start = startAt > 0 ? startAt : undefined;
    if (shouldPlay) player.loadVideoById(target.id, start);
    else player.cueVideoById(target.id, start);
  }

  const hasVideo = video !== null;

  useEffect(() => {
    if (!hasVideo) return;

    let disposed = false;

    loadYouTubeApi()
      .then(() => {
        if (disposed || playerRef.current || !hostRef.current || !window.YT) return;

        const initialVideoId = videoRef.current?.id;
        const initialStart = Math.max(0, Math.floor(readStartAt()));
        playerRef.current = new window.YT.Player(hostRef.current, {
          videoId: initialVideoId,
          playerVars: {
            autoplay: autoPlayRef.current ? 1 : 0,
            ...(initialStart > 0 ? { start: initialStart } : {}),
            controls: 1,
            disablekb: 1,
            enablejsapi: 1,
            fs: 1,
            iv_load_policy: 3,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              const iframe = playerRef.current?.getIframe();
              if (iframe) {
                iframe.title = `Playing ${videoRef.current?.title ?? "video"}`;
                iframe.allowFullscreen = true;
                const desired = [
                  "accelerometer",
                  "autoplay",
                  "clipboard-write",
                  "encrypted-media",
                  "fullscreen",
                  "gyroscope",
                  "picture-in-picture",
                  "web-share",
                ];
                const supported = (
                  document as Document & { featurePolicy?: { features?: () => string[] } }
                ).featurePolicy?.features?.();
                const allowed = supported
                  ? desired.filter((feature) => supported.includes(feature))
                  : /firefox/i.test(navigator.userAgent)
                    ? ["fullscreen", "picture-in-picture", "web-share"]
                    : desired;
                iframe.allow = allowed.join("; ");
              }

              const current = videoRef.current;
              if (!current) return;
              applyVolumePreference();
              loaded.current = current.id;
              setLoadedVideoId(current.id);
              setError(null);
              if (current.id !== initialVideoId) {
                loadVideo(current, readStartAt(), autoPlayRef.current);
              }
              setReady(true);
            },
            onStateChange: (event) => {
              // Detect when the user clicks an in-embed recommendation that loads another video
              // inside the iframe itself, and keep muse's state in sync without reloading the iframe.
              if (
                (event.data === -1 || event.data === 1 || event.data === 3 || event.data === 5) &&
                onExternalVideoChangeRef.current
              ) {
                const rawData = playerRef.current?.getVideoData?.();
                const embedVideoId = rawData?.video_id?.trim();
                if (
                  embedVideoId &&
                  youtubeVideoIdPattern.test(embedVideoId) &&
                  embedVideoId !== loaded.current &&
                  embedVideoId !== videoRef.current?.id
                ) {
                  const accepted = onExternalVideoChangeRef.current({
                    videoId: embedVideoId,
                    title: rawData?.title?.trim() || "Loading video…",
                    channel: rawData?.author?.trim() || "",
                  });
                  if (accepted) {
                    saveCurrent(videoRef.current, timeRef.current, durationRef.current);
                    loaded.current = embedVideoId;
                    setLoadedVideoId(embedVideoId);
                    timeRef.current = 0;
                    durationRef.current = 0;
                    lastSaved.current = 0;
                    setTime(0);
                    setDuration(0);
                    setError(null);
                  } else if (videoRef.current) {
                    loadVideo(videoRef.current, readStartAt(), autoPlayRef.current);
                    return;
                  }
                }
              }

              setPlaying(event.data === 1);
              setBuffering(event.data === 3);
              if (event.data === 1) {
                setAutoplayBlocked(false);
                setError(null);
              } else if (event.data === 2 || event.data === 3 || event.data === 5) {
                setError(null);
              }
              if (event.data === 2) {
                saveCurrent(videoRef.current, timeRef.current, durationRef.current);
              }
              if (event.data === 0) {
                if (repeatOneRef.current) {
                  playerRef.current?.seekTo(0, true);
                  playerRef.current?.playVideo();
                  return;
                }
                const player = playerRef.current;
                onEndedRef.current?.({
                  time: player?.getCurrentTime() ?? timeRef.current,
                  duration: player?.getDuration() ?? durationRef.current,
                });
                return;
              }
              const player = playerRef.current;
              const currentTime = player?.getCurrentTime();
              const currentRate = player?.getPlaybackRate();
              onStateChangeRef.current?.(
                event.data,
                Number.isFinite(currentTime) && currentTime !== undefined ? currentTime : timeRef.current,
                Number.isFinite(currentRate) && currentRate !== undefined ? currentRate : 1,
              );
            },
            onPlaybackRateChange: (event) => {
              if (Number.isFinite(event.data)) {
                setRate(event.data);
                const currentTime = playerRef.current?.getCurrentTime();
                onPlaybackRateChangeRef.current?.(
                  event.data,
                  Number.isFinite(currentTime) && currentTime !== undefined
                    ? currentTime
                    : timeRef.current,
                );
              }
            },
            onAutoplayBlocked: () => {
              setPlaying(false);
              setAutoplayBlocked(true);
            },
            onError: (event) => {
              // Ignore spurious pre-ready/empty-id errors (code 2) or errors while actively playing
              if (!loaded.current) return;
              if (playerRef.current?.getPlayerState?.() === 1) return;
              if (event.data === 2) return;
              if (event.data === 100) {
                setError("This video is unavailable.");
                return;
              }
              if (event.data === 5) {
                setError("Playback error. Try reloading the video.");
                return;
              }
              setError("This video cannot play here.");
            },
          },
        });
      })
      .catch(() => {
        if (!disposed) {
          setError("The player could not load. Check your connection and try again.");
        }
      });

    return () => {
      disposed = true;
      playerRef.current?.destroy();
      playerRef.current = null;
      loaded.current = null;
      setLoadedVideoId(null);
      setReady(false);
      setPlaying(false);
      setBuffering(false);
      setAutoplayBlocked(false);
      setError(null);
    };
  }, [hasVideo]);

  useEffect(() => {
    if (!ready || !video || loaded.current === video.id) return;

    loaded.current = video.id;
    setLoadedVideoId(video.id);
    timeRef.current = 0;
    durationRef.current = 0;
    lastSaved.current = 0;
    setTime(0);
    setDuration(0);
    setError(null);
    setAutoplayBlocked(false);
    applyVolumePreference();
    loadVideo(video, readStartAt(), autoPlayRef.current);
  }, [video?.id, ready]);

  useEffect(() => {
    const iframe = playerRef.current?.getIframe();
    if (iframe && video) iframe.title = `Playing ${video.title}`;
  }, [video?.title, ready]);

  useEffect(() => {
    if (!ready || error) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (event.key !== " " && event.key !== "k") return;

      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, button, a, [contenteditable='true']")) return;

      event.preventDefault();
      if (keyboardToggleRef.current) keyboardToggleRef.current();
      else toggleRef.current();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ready, error]);

  useEffect(() => {
    if (!ready || error || !video) return;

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
        setTime(nextTime);
      }
      if (
        trackHistoryRef.current &&
        Date.now() - lastSaved.current >= 5000 &&
        nextDuration > 0 &&
        nextDuration <= maxHistoryDurationSeconds &&
        nextTime > 0
      ) {
        lastSaved.current = Date.now();
        saveCurrent(videoRef.current, nextTime, nextDuration);
      }

      const state = player.getPlayerState();
      setPlaying(state === 1);
      setBuffering(state === 3);
      if (state === 1) setAutoplayBlocked(false);

      const nextRate = player.getPlaybackRate();
      if (Number.isFinite(nextRate)) setRate(nextRate);
      const nextMuted = player.isMuted();
      if (typeof nextMuted === "boolean") setMuted(nextMuted);
      const nextVolume = player.getVolume();
      if (Number.isFinite(nextVolume)) setVolume(nextVolume);
    }, 500);

    return () => clearInterval(interval);
  }, [ready, error, video?.id]);

  useEffect(() => {
    return () => {
      if (!trackHistoryRef.current) return;
      const current = videoRef.current;
      if (!current) return;
      if (durationRef.current <= 0 || timeRef.current <= 0) return;
      if (durationRef.current > maxHistoryDurationSeconds) return;
      saveCurrent(current, timeRef.current, durationRef.current);
    };
  }, [video?.id]);

  function play() {
    if (!ready || error) return;
    playerRef.current?.playVideo();
    setAutoplayBlocked(false);
  }

  function pause() {
    if (!ready || error) return;
    const player = playerRef.current;
    if (!player) return;
    saveCurrent(videoRef.current, player.getCurrentTime(), player.getDuration());
    player.pauseVideo();
  }

  function togglePlayback() {
    if (!ready || error) return;
    const player = playerRef.current;
    if (!player) return;

    if (player.getPlayerState() === 1) {
      pause();
      return;
    }

    const total = player.getDuration();
    if (Number.isFinite(total) && player.getCurrentTime() >= total - 0.5) {
      player.seekTo(0, true);
    }
    player.playVideo();
    setAutoplayBlocked(false);
  }

  useEffect(() => {
    toggleRef.current = togglePlayback;
  });

  function seek(value: number) {
    const player = playerRef.current;
    if (!player) return;
    const next = Math.max(0, value);
    player.seekTo(next, true);
    timeRef.current = next;
    setTime(next);
  }

  function seekTo(value: number) {
    seek(value);
  }

  function changeRate(value: number) {
    setRate(value);
    playerRef.current?.setPlaybackRate(value);
  }

  function toggleMute() {
    const player = playerRef.current;
    if (!player) return;

    if (muted || volume === 0) {
      player.unMute();
      if (volume === 0) {
        player.setVolume(50);
        setVolume(50);
      }
      setMuted(false);
      return;
    }

    player.mute();
    setMuted(true);
  }

  function changeVolume(value: number) {
    const player = playerRef.current;
    setVolume(value);
    setMuted(false);
    player?.unMute();
    player?.setVolume(value);
  }

  function getCurrentTime() {
    const value = playerRef.current?.getCurrentTime();
    return Number.isFinite(value) && value !== undefined ? value : timeRef.current;
  }

  function getDuration() {
    const value = playerRef.current?.getDuration();
    return Number.isFinite(value) && value !== undefined ? value : durationRef.current;
  }

  function getPlaybackRate() {
    const value = playerRef.current?.getPlaybackRate();
    return Number.isFinite(value) && value !== undefined ? value : rate;
  }

  function getPlayerState() {
    return playerRef.current?.getPlayerState() ?? -1;
  }

  return {
    hostRef,
    ready,
    loadedVideoId,
    playing,
    buffering,
    autoplayBlocked,
    rate,
    time,
    duration,
    volume,
    muted,
    error,
    play,
    pause,
    togglePlayback,
    seek: seekTo,
    changeRate,
    changeVolume,
    toggleMute,
    getCurrentTime,
    getDuration,
    getPlaybackRate,
    getPlayerState,
  };
}
