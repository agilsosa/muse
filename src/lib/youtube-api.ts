export type PlayerState = -1 | 0 | 1 | 2 | 3 | 5;

export type YouTubeVideoData = {
  video_id?: string;
  title?: string;
  author?: string;
};

export type YouTubePlayer = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getVolume(): number;
  setVolume(volume: number): void;
  isMuted(): boolean;
  mute(): void;
  unMute(): void;
  loadVideoById(videoId: string, startSeconds?: number): void;
  cueVideoById(videoId: string, startSeconds?: number): void;
  getIframe(): HTMLIFrameElement;
  getPlaybackRate(): number;
  setPlaybackRate(rate: number): void;
  getVideoData?: () => YouTubeVideoData | undefined;
  destroy(): void;
};

type PlayerEvent = { data: number; target: YouTubePlayer };

type PlayerOptions = {
  videoId?: string;
  playerVars: Record<string, string | number>;
  events?: {
    onReady?: (event: PlayerEvent) => void;
    onStateChange?: (event: PlayerEvent) => void;
    onPlaybackRateChange?: (event: PlayerEvent) => void;
    onError?: (event: PlayerEvent) => void;
    onAutoplayBlocked?: () => void;
  };
};

declare global {
  interface Window {
    YT?: { Player: new (element: HTMLElement, options: PlayerOptions) => YouTubePlayer };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let api: Promise<void> | undefined;

export function loadYouTubeApi() {
  api ??= new Promise<void>((resolve, reject) => {
    if (window.YT?.Player) return resolve();

    window.onYouTubeIframeAPIReady = () => {
      delete window.onYouTubeIframeAPIReady;
      resolve();
    };

    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      api = undefined;
      script.remove();
      reject(new Error("YouTube player failed to load"));
    };
    document.head.appendChild(script);
  });

  return api;
}
