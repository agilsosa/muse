import { useSyncExternalStore } from "react";

export const colorModes = [
  { id: "system", label: "System" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
] as const;

export const surfaces = [
  { id: "warm", label: "Warm Studio", description: "Warm paper & charcoal" },
  { id: "crisp", label: "Neutral Crisp", description: "Clean neutral tones" },
  { id: "midnight", label: "Midnight", description: "Deep dark canvas" },
] as const;

export const accents = [
  { id: "terracotta", label: "Terracotta", swatch: "#c24d2c" },
  { id: "amber", label: "Amber", swatch: "#b87119" },
  { id: "sage", label: "Sage", swatch: "#3b6e47" },
  { id: "teal", label: "Teal", swatch: "#1f6f78" },
  { id: "cobalt", label: "Cobalt", swatch: "#2c5cc5" },
  { id: "plum", label: "Plum", swatch: "#7b4596" },
  { id: "mono", label: "Monochrome", swatch: "#383430" },
] as const;

export const densities = [
  { id: "comfortable", label: "Comfortable" },
  { id: "compact", label: "Compact" },
] as const;

export const miniPlayerCorners = [
  { id: "bottom-right", label: "Bottom right" },
  { id: "bottom-left", label: "Bottom left" },
  { id: "top-right", label: "Top right" },
] as const;

export type ColorMode = (typeof colorModes)[number]["id"];
export type Surface = (typeof surfaces)[number]["id"];
export type Accent = (typeof accents)[number]["id"];
export type Density = (typeof densities)[number]["id"];
export type MiniPlayerCorner = (typeof miniPlayerCorners)[number]["id"];

export type Preferences = {
  mode: ColorMode;
  surface: Surface;
  accent: Accent;
  density: Density;
  sidebarCollapsed: boolean;
  defaultTheater: boolean;
  miniPlayerCorner: MiniPlayerCorner;
};

export const defaultPreferences: Preferences = {
  mode: "system",
  surface: "warm",
  accent: "terracotta",
  density: "comfortable",
  sidebarCollapsed: false,
  defaultTheater: false,
  miniPlayerCorner: "bottom-right",
};

const STORAGE_KEY = "muse-preferences";
const LEGACY_THEME_KEY = "muse-theme";

const validModes = new Set<string>(colorModes.map((m) => m.id));
const validSurfaces = new Set<string>(surfaces.map((s) => s.id));
const validAccents = new Set<string>(accents.map((a) => a.id));
const validDensities = new Set<string>(densities.map((d) => d.id));
const validCorners = new Set<string>(miniPlayerCorners.map((c) => c.id));

const legacyThemeToAccent: Record<string, Accent> = {
  coral: "terracotta",
  sage: "sage",
  mist: "cobalt",
  plum: "plum",
};

function readStoredPreferences(): Preferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<keyof Preferences, unknown>>;
      return {
        mode:
          typeof parsed.mode === "string" && validModes.has(parsed.mode)
            ? (parsed.mode as ColorMode)
            : defaultPreferences.mode,
        surface:
          typeof parsed.surface === "string" && validSurfaces.has(parsed.surface)
            ? (parsed.surface as Surface)
            : defaultPreferences.surface,
        accent:
          typeof parsed.accent === "string" && validAccents.has(parsed.accent)
            ? (parsed.accent as Accent)
            : defaultPreferences.accent,
        density:
          typeof parsed.density === "string" && validDensities.has(parsed.density)
            ? (parsed.density as Density)
            : defaultPreferences.density,
        sidebarCollapsed:
          typeof parsed.sidebarCollapsed === "boolean"
            ? parsed.sidebarCollapsed
            : defaultPreferences.sidebarCollapsed,
        defaultTheater:
          typeof parsed.defaultTheater === "boolean"
            ? parsed.defaultTheater
            : defaultPreferences.defaultTheater,
        miniPlayerCorner:
          typeof parsed.miniPlayerCorner === "string" &&
          validCorners.has(parsed.miniPlayerCorner)
            ? (parsed.miniPlayerCorner as MiniPlayerCorner)
            : defaultPreferences.miniPlayerCorner,
      };
    }

    // One-time migration from legacy muse-theme storage
    const legacyRaw = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as { theme?: string; mode?: string };
      return {
        ...defaultPreferences,
        mode: legacy.mode === "dark" || legacy.mode === "light" ? legacy.mode : "system",
        accent: (legacy.theme && legacyThemeToAccent[legacy.theme]) || defaultPreferences.accent,
      };
    }
  } catch {
    // Ignore storage errors in private browsing or restricted contexts.
  }

  return defaultPreferences;
}

let currentPreferences: Preferences = defaultPreferences;
const listeners = new Set<() => void>();
let mediaBound = false;

function resolveColorMode(mode: ColorMode): "light" | "dark" {
  if (mode === "light" || mode === "dark") return mode;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyPreferencesToDom(prefs: Preferences) {
  const root = document.documentElement;
  root.dataset.mode = resolveColorMode(prefs.mode);
  root.dataset.surface = prefs.surface;
  root.dataset.accent = prefs.accent;
  root.dataset.density = prefs.density;
}

export function initPreferences() {
  currentPreferences = readStoredPreferences();
  applyPreferencesToDom(currentPreferences);

  if (!mediaBound) {
    mediaBound = true;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (currentPreferences.mode === "system") {
        applyPreferencesToDom(currentPreferences);
      }
    };
    media.addEventListener("change", onChange);
  }
}

export function getPreferences(): Preferences {
  return currentPreferences;
}

export function updatePreferences(patch: Partial<Preferences>) {
  currentPreferences = { ...currentPreferences, ...patch };
  applyPreferencesToDom(currentPreferences);

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(currentPreferences));
  } catch {
    // Ignore storage quota errors.
  }

  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePreferences() {
  const preferences = useSyncExternalStore(subscribe, getPreferences, () => defaultPreferences);
  return { preferences, updatePreferences };
}
