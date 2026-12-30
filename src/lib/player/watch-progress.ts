import type { Video } from "../search/search";

export type WatchProgress = {
  video: Video;
  positionSeconds: number;
  durationSeconds: number;
  updatedAt: number;
};

const key = "muse-watch";

export function readWatchProgress(): WatchProgress | null {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null") as WatchProgress | null;
    if (!raw || typeof raw !== "object") return null;
    if (!raw.video || typeof raw.video.id !== "string" || !raw.video.title) return null;
    if (!Number.isFinite(raw.positionSeconds) || !Number.isFinite(raw.durationSeconds)) return null;
    if (raw.durationSeconds <= 0) return null;
    return {
      ...raw,
      positionSeconds: Math.max(0, Math.min(raw.positionSeconds, raw.durationSeconds)),
    };
  } catch {
    return null;
  }
}

export function saveWatchProgress(input: Omit<WatchProgress, "updatedAt">) {
  if (!input.video.id || !(input.durationSeconds > 0) || !(input.positionSeconds > 0)) return;
  try {
    localStorage.setItem(key, JSON.stringify({ ...input, updatedAt: Date.now() }));
  } catch {
    // Private mode or a full quota: resuming is a nicety, watching still works.
  }
}

export function clearWatchProgress() {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage can throw in locked-down browsers; there is nothing to resume there anyway.
  }
}
