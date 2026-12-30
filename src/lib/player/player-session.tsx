import { useNavigate } from "@tanstack/react-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ROOM_MAX_QUEUE } from "../../../worker/room-types";
import type { PlaylistDetail, PlaylistItem } from "../library/playlists";
import { toVideo } from "../library/playlists";
import { usePreferences } from "../preferences";
import { useRoomSession } from "../rooms/room-session";
import { playbackPositionAt } from "../rooms/rooms";
import type { Video } from "../search/search";
import { useYouTubePlayer, type ExternalVideoInfo } from "./use-youtube-player";

export type RepeatMode = "off" | "all" | "one";

export type PlaybackQueue = {
  playlistId: string;
  name: string;
  items: PlaylistItem[];
  originalItems: PlaylistItem[];
} | null;

export type PlayerSlotKind = "stage" | "mobile-mini";

export type RegisteredSlot = {
  id: string;
  kind: PlayerSlotKind;
  element: HTMLElement;
};

function shuffleItems<T>(items: T[]) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function usePlayerSessionValue() {
  const navigate = useNavigate();
  const { preferences } = usePreferences();
  const roomSession = useRoomSession();
  const room = roomSession.room;
  const inRoom = Boolean(room);

  // Solo playback state
  const [soloVideo, setSoloVideo] = useState<Video | null>(null);
  const [resumeAt, setResumeAt] = useState(0);
  const [queue, setQueue] = useState<PlaybackQueue>(null);
  const [index, setIndex] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");

  // Layout mode state
  const [theater, setTheater] = useState(() => preferences.defaultTheater);
  const [slots, setSlots] = useState<RegisteredSlot[]>([]);

  useEffect(() => {
    setTheater(preferences.defaultTheater);
  }, [preferences.defaultTheater]);

  // Once connected to a room, clear solo queue so leaving the room doesn't resume an old solo video.
  useEffect(() => {
    if (!inRoom) {
      lastSyncedVideoIdRef.current = null;
      videoSettledRef.current = false;
      return;
    }
    setSoloVideo(null);
    setQueue(null);
    setIndex(0);
    setResumeAt(0);
  }, [inRoom]);

  const registerSlot = useCallback(
    (id: string, kind: PlayerSlotKind, element: HTMLElement | null) => {
      setSlots((prev) => {
        const filtered = prev.filter((s) => s.id !== id);
        if (!element) return filtered;
        return [...filtered, { id, kind, element }];
      });
    },
    [],
  );

  // Stage slot always takes precedence over mobile-mini slot
  const activeSlot = useMemo(() => {
    const stage = slots.find((s) => s.kind === "stage");
    if (stage) return stage;
    return slots.find((s) => s.kind === "mobile-mini") ?? null;
  }, [slots]);

  const activeVideo = inRoom ? (room?.playback.video ?? null) : soloVideo;
  const canControl = inRoom ? Boolean(room?.you.canControl) : true;

  // Refs for room sync callbacks
  const roomRef = useRef(room);
  roomRef.current = room;
  const roomSessionRef = useRef(roomSession);
  roomSessionRef.current = roomSession;
  const inRoomRef = useRef(inRoom);
  inRoomRef.current = inRoom;
  const suppressSyncUntilRef = useRef(0);
  const lastSyncedVideoIdRef = useRef<string | null>(null);
  const videoSettledRef = useRef(false);
  const toggleRef = useRef<() => void>(() => {});
  const nextRef = useRef<() => void>(() => {});
  const externalVideoChangeRef = useRef<(info: ExternalVideoInfo) => boolean>(() => false);

  const syncWatchUrl = useCallback(
    (videoId: string, playlistId?: string | null) => {
      if (
        !inRoomRef.current &&
        typeof window !== "undefined" &&
        window.location.pathname === "/watch"
      ) {
        void navigate({
          to: "/watch",
          search: playlistId ? { v: videoId, list: playlistId } : { v: videoId },
          replace: true,
        });
      }
    },
    [navigate],
  );

  const playQueueIndex = useCallback(
    (targetIndex: number) => {
      if (!queue) return;
      const target = queue.items[targetIndex];
      if (!target) return;
      setIndex(targetIndex);
      setResumeAt(0);
      setSoloVideo(toVideo(target));
      syncWatchUrl(target.videoId, queue.playlistId);
    },
    [queue, syncWatchUrl],
  );

  const next = useCallback(() => {
    if (!queue) return;
    if (queue.items[index + 1]) {
      playQueueIndex(index + 1);
      return;
    }
    if (repeat === "all" && queue.items.length > 0) {
      playQueueIndex(0);
    }
  }, [queue, index, repeat, playQueueIndex]);

  nextRef.current = next;

  const player = useYouTubePlayer({
    video: activeVideo,
    resumeAt: () => {
      if (inRoomRef.current && roomRef.current) {
        return playbackPositionAt(
          roomRef.current.playback,
          roomSessionRef.current.getServerNow(),
        );
      }
      return resumeAt;
    },
    autoPlay: inRoom ? Boolean(room?.playback.playing) : true,
    repeatOne: !inRoom && repeat === "one",
    trackHistory: !inRoom,
    onEnded: ({ time, duration }) => {
      if (inRoomRef.current) {
        const currentRoom = roomRef.current;
        if (!currentRoom || !currentRoom.you.canControl) return;
        const nextQueued = currentRoom.queue[0];
        if (nextQueued && roomSessionRef.current.sendQueuePlay(nextQueued.id)) return;
        if (!currentRoom.playback.video) return;
        roomSessionRef.current.sendPlayback({
          video: currentRoom.playback.video,
          playing: false,
          positionSeconds: Number.isFinite(duration) && duration > 0 ? duration : time,
          rate: currentRoom.playback.rate,
        });
        return;
      }
      nextRef.current();
    },
    onStateChange: (state, time, rate) => {
      if (!inRoomRef.current) return;
      const currentRoom = roomRef.current;
      if (!currentRoom || !currentRoom.playback.video) return;
      if (state !== 1 && state !== 2) return;

      // The first PLAYING event after loading a video is just initial buffering completing —
      // never treat startup buffering lag as a user seek back to 0.
      if (!videoSettledRef.current) {
        videoSettledRef.current = true;
        if (state === 1 && currentRoom.playback.playing) {
          return;
        }
      }

      if (Date.now() < suppressSyncUntilRef.current) return;
      if (!currentRoom.you.canControl) return;

      const nextPlaying = state === 1;
      const expectedTime = playbackPositionAt(
        currentRoom.playback,
        roomSessionRef.current.getServerNow(),
      );
      if (
        nextPlaying !== currentRoom.playback.playing ||
        Math.abs(time - expectedTime) > 1.75
      ) {
        suppressSyncUntilRef.current = Date.now() + 1500;
        roomSessionRef.current.sendPlayback({
          video: currentRoom.playback.video,
          playing: nextPlaying,
          positionSeconds: Math.max(0, time),
          rate,
        });
      }
    },
    onPlaybackRateChange: (rate, time) => {
      if (!inRoomRef.current || Date.now() < suppressSyncUntilRef.current) return;
      const currentRoom = roomRef.current;
      if (!currentRoom || !currentRoom.you.canControl || !currentRoom.playback.video) return;
      if (Math.abs(rate - currentRoom.playback.rate) <= 0.01) return;

      suppressSyncUntilRef.current = Date.now() + 1500;
      roomSessionRef.current.sendPlayback({
        video: currentRoom.playback.video,
        playing: currentRoom.playback.playing,
        positionSeconds: Math.max(0, time),
        rate,
      });
    },
    onExternalVideoChange: (info) => externalVideoChangeRef.current(info),
    keyboardToggle: () => toggleRef.current(),
  });

  // Sync room playback updates into the single YT player
  const loadedId = player.loadedVideoId;
  const ready = player.ready;
  const roomVideoId = room?.playback.video?.id;
  const roomPlayback = room?.playback;

  useEffect(() => {
    if (!inRoom || !roomPlayback || !ready || !loadedId || !roomVideoId || loadedId !== roomVideoId) {
      return;
    }

    // Initial load of a new video: useYouTubePlayer already called loadVideoById / cueVideoById
    // at resumeAt with autoPlay = roomPlayback.playing. Don't double-seek or restart its buffer.
    if (lastSyncedVideoIdRef.current !== roomVideoId) {
      lastSyncedVideoIdRef.current = roomVideoId;
      videoSettledRef.current = false;
      suppressSyncUntilRef.current = Date.now() + 3000;
      if (Math.abs(player.getPlaybackRate() - roomPlayback.rate) > 0.01) {
        player.changeRate(roomPlayback.rate);
      }
      return;
    }

    // Ignore echoes of our own playback commands — we already applied them locally.
    const currentRoom = roomRef.current;
    if (
      currentRoom &&
      roomSessionRef.current.lastPlaybackActorIdRef.current === currentRoom.you.id
    ) {
      return;
    }

    const target = playbackPositionAt(roomPlayback, roomSessionRef.current.getServerNow());
    const actualRate = player.getPlaybackRate();
    const actualTime = player.getCurrentTime();
    const actualState = player.getPlayerState();

    suppressSyncUntilRef.current = Date.now() + 2000;
    if (Math.abs(actualRate - roomPlayback.rate) > 0.01) {
      player.changeRate(roomPlayback.rate);
    }
    if (Math.abs(actualTime - target) > 1.75) {
      player.seek(target);
    }

    if (roomPlayback.playing) {
      if (actualState !== 1 && actualState !== 3) player.play();
    } else if (actualState !== 2 && actualState !== 5) {
      player.pause();
    }
  }, [inRoom, loadedId, ready, roomVideoId, roomPlayback]);

  // Periodic drift correction while watching with others in a room
  useEffect(() => {
    if (!inRoom || !ready || !loadedId || !roomVideoId) return;

    const interval = setInterval(() => {
      const currentRoom = roomRef.current;
      if (!currentRoom || !currentRoom.playback.playing || !currentRoom.playback.video) return;
      // When alone in the room, don't seek back/forth against server wall-clock drift.
      if (currentRoom.participants.length <= 1) return;
      if (!videoSettledRef.current || Date.now() < suppressSyncUntilRef.current) return;

      const state = player.getPlayerState();
      if (state !== 1) return;

      const target = playbackPositionAt(
        currentRoom.playback,
        roomSessionRef.current.getServerNow(),
      );
      if (Math.abs(player.getCurrentTime() - target) > 2.5) {
        suppressSyncUntilRef.current = Date.now() + 2000;
        player.seek(target);
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [inRoom, loadedId, ready, roomVideoId]);

  const togglePlayback = useCallback(() => {
    if (!inRoomRef.current) {
      player.togglePlayback();
      return;
    }

    const currentRoom = roomRef.current;
    if (!currentRoom || !currentRoom.you.canControl) return;
    const currentVideo = currentRoom.playback.video;
    if (!currentVideo) return;

    const playingNow = player.getPlayerState() === 1;
    const nextPlaying = !playingNow;
    const duration = player.getDuration();
    let position = Math.max(0, player.getCurrentTime());

    suppressSyncUntilRef.current = Date.now() + 1500;
    if (nextPlaying) {
      if (Number.isFinite(duration) && duration > 0 && position >= duration - 0.5) {
        position = 0;
        player.seek(0);
      }
      player.play();
    } else {
      player.pause();
    }

    roomSessionRef.current.sendPlayback({
      video: currentVideo,
      playing: nextPlaying,
      positionSeconds: position,
      rate: currentRoom.playback.rate,
    });
  }, [player]);

  toggleRef.current = togglePlayback;

  const seek = useCallback(
    (value: number) => {
      if (!inRoomRef.current) {
        player.seek(value);
        return;
      }

      const currentRoom = roomRef.current;
      if (!currentRoom || !currentRoom.you.canControl || !currentRoom.playback.video) return;
      suppressSyncUntilRef.current = Date.now() + 1500;
      player.seek(value);
      roomSessionRef.current.sendPlayback({
        video: currentRoom.playback.video,
        playing: currentRoom.playback.playing,
        positionSeconds: value,
        rate: currentRoom.playback.rate,
      });
    },
    [player],
  );

  const changeRate = useCallback(
    (value: number) => {
      if (!inRoomRef.current) {
        player.changeRate(value);
        return;
      }

      const currentRoom = roomRef.current;
      if (!currentRoom || !currentRoom.you.canControl || !currentRoom.playback.video) return;
      suppressSyncUntilRef.current = Date.now() + 1500;
      player.changeRate(value);
      roomSessionRef.current.sendPlayback({
        video: currentRoom.playback.video,
        playing: currentRoom.playback.playing,
        positionSeconds: Math.max(0, player.getCurrentTime()),
        rate: value,
      });
    },
    [player],
  );

  const resumeBlocked = useCallback(() => {
    const currentRoom = roomRef.current;
    if (inRoomRef.current && currentRoom?.playback.playing) {
      const target = playbackPositionAt(
        currentRoom.playback,
        roomSessionRef.current.getServerNow(),
      );
      const duration = player.getDuration();
      suppressSyncUntilRef.current = Date.now() + 2000;
      player.seek(Number.isFinite(duration) && duration > 0 ? Math.min(target, duration) : target);
    }
    player.play();
  }, [player]);

  // Unified playback actions (routes to room when in a room, solo otherwise)
  const play = useCallback(
    (item: Video, startAt = 0, options?: { openWatch?: boolean }) => {
      if (inRoomRef.current && roomRef.current) {
        const currentRoom = roomRef.current;
        if (!currentRoom.you.canControl) return;
        const sent = roomSessionRef.current.sendPlayback({
          video: item,
          playing: true,
          positionSeconds: startAt,
          rate: currentRoom.playback.rate,
        });
        if (sent && options?.openWatch !== false) {
          void navigate({ to: "/rooms/$id", params: { id: currentRoom.id } });
        }
        return;
      }

      setQueue(null);
      setIndex(0);
      setResumeAt(startAt);
      setSoloVideo(item);
      if (options?.openWatch !== false) {
        void navigate({ to: "/watch", search: { v: item.id } });
      }
    },
    [navigate],
  );

  externalVideoChangeRef.current = (info) => {
    const nextVideo: Video = {
      id: info.videoId,
      title: info.title,
      channel: info.channel,
      channelId: null,
      thumbnail: `https://i.ytimg.com/vi/${info.videoId}/hqdefault.jpg`,
      duration: null,
    };

    if (inRoomRef.current) {
      const currentRoom = roomRef.current;
      if (!currentRoom || !currentRoom.you.canControl) return false;
      roomSessionRef.current.sendPlayback({
        video: nextVideo,
        playing: true,
        positionSeconds: 0,
        rate: currentRoom.playback.rate,
      });
      return true;
    }

    const onWatchPage =
      typeof window !== "undefined" && window.location.pathname === "/watch";
    play(nextVideo, 0, { openWatch: onWatchPage });
    return true;
  };

  const playPlaylist = useCallback(
    (
      playlist: PlaylistDetail,
      videoId?: string,
      options?: { openWatch?: boolean; startAt?: number },
    ) => {
      if (playlist.items.length === 0) return;

      const found = videoId ? playlist.items.findIndex((item) => item.videoId === videoId) : 0;
      const start = found >= 0 ? found : 0;
      const current = playlist.items[start];

      if (inRoomRef.current && roomRef.current) {
        const currentRoom = roomRef.current;
        if (!currentRoom.you.canControl) return;

        const sent = roomSessionRef.current.sendPlayback({
          video: toVideo(current),
          playing: true,
          positionSeconds: options?.startAt ?? 0,
          rate: currentRoom.playback.rate,
        });
        if (!sent) return;

        // When playing the whole playlist ("Play all"), also add the rest to the room queue.
        if (!videoId) {
          const rest = playlist.items.slice(start + 1);
          const remainingSlots = Math.max(0, ROOM_MAX_QUEUE - currentRoom.queue.length);
          for (const item of rest.slice(0, remainingSlots)) {
            roomSessionRef.current.sendQueueAdd(toVideo(item));
          }
        }

        if (options?.openWatch !== false) {
          void navigate({ to: "/rooms/$id", params: { id: currentRoom.id } });
        }
        return;
      }

      const items = shuffle
        ? [current, ...shuffleItems(playlist.items.filter((item) => item.videoId !== current.videoId))]
        : playlist.items;

      setQueue({
        playlistId: playlist.id,
        name: playlist.name,
        items,
        originalItems: playlist.items,
      });
      setIndex(shuffle ? 0 : start);
      setResumeAt(options?.startAt ?? 0);
      setSoloVideo(toVideo(current));
      if (options?.openWatch !== false) {
        void navigate({
          to: "/watch",
          search: { v: current.videoId, list: playlist.id },
        });
      }
    },
    [shuffle, navigate],
  );

  const syncPlaylist = useCallback(
    (playlist: PlaylistDetail) => {
      if (!queue || queue.playlistId !== playlist.id) return;

      const currentId = queue.items[index]?.videoId;
      let items: PlaylistDetail["items"];

      if (shuffle) {
        const known = new Map(playlist.items.map((item) => [item.videoId, item]));
        items = queue.items
          .filter((item) => known.has(item.videoId))
          .map((item) => known.get(item.videoId)!);
        for (const item of playlist.items) {
          if (!items.some((entry) => entry.videoId === item.videoId)) items.push(item);
        }
      } else {
        items = playlist.items;
      }

      const found = items.findIndex((item) => item.videoId === currentId);
      if (found >= 0) {
        setQueue({ ...queue, name: playlist.name, items, originalItems: playlist.items });
        setIndex(found);
        return;
      }

      if (items.length > 0) {
        setQueue({ ...queue, name: playlist.name, items, originalItems: playlist.items });
        setIndex(0);
        setResumeAt(0);
        setSoloVideo(toVideo(items[0]));
        return;
      }

      setQueue(null);
      setIndex(0);
    },
    [queue, index, shuffle],
  );

  const clearQueue = useCallback(() => {
    setQueue(null);
    setIndex(0);
  }, []);

  const toggleShuffle = useCallback(() => {
    if (!queue) return;

    const current = queue.items[index];
    setShuffle((prev) => !prev);

    if (shuffle) {
      const items = queue.originalItems;
      setQueue({ ...queue, items });
      setIndex(Math.max(0, items.findIndex((item) => item.videoId === current?.videoId)));
    } else {
      const rest = queue.originalItems.filter((item) => item.videoId !== current?.videoId);
      const items = current ? [current, ...shuffleItems(rest)] : shuffleItems(rest);
      setQueue({ ...queue, items });
      setIndex(0);
    }
  }, [queue, index, shuffle]);

  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => (prev === "off" ? "all" : prev === "all" ? "one" : "off"));
  }, []);

  const previous = useCallback(() => {
    if (!queue) return;

    if (index > 0) {
      playQueueIndex(index - 1);
      return;
    }

    if (repeat === "all" && queue.items.length > 0) {
      playQueueIndex(queue.items.length - 1);
    }
  }, [queue, index, repeat, playQueueIndex]);

  const close = useCallback(() => {
    setSoloVideo(null);
    setResumeAt(0);
    setQueue(null);
    setIndex(0);
  }, []);

  const toggleTheater = useCallback(() => {
    setTheater((prev) => !prev);
  }, []);

  return {
    // Active unified state
    video: activeVideo,
    soloVideo,
    inRoom,
    canControl,
    theater,
    toggleTheater,
    // Slot registry
    activeSlot,
    registerSlot,
    // Solo queue state & actions
    queue,
    index,
    shuffle,
    repeat,
    play,
    playPlaylist,
    playQueueIndex,
    syncPlaylist,
    clearQueue,
    toggleShuffle,
    cycleRepeat,
    next,
    previous,
    close,
    // Unified YT player & transport
    player,
    togglePlayback,
    seek,
    changeRate,
    resumeBlocked,
  };
}

export type PlayerSession = ReturnType<typeof usePlayerSessionValue>;

const PlayerSessionContext = createContext<PlayerSession | null>(null);

export function PlayerSessionProvider({ children }: { children: ReactNode }) {
  const value = usePlayerSessionValue();
  return <PlayerSessionContext.Provider value={value}>{children}</PlayerSessionContext.Provider>;
}

export function usePlayerSession() {
  const session = useContext(PlayerSessionContext);
  if (!session) throw new Error("usePlayerSession must be used inside PlayerSessionProvider");
  return session;
}
