import { useSyncExternalStore } from "react";

export const colorModes = [
  { id: "system", label: "System" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
] as const;

export const surfaces = [
  { id: "obsidian", label: "Obsidian", description: "Warm pitch black & alabaster" },
  { id: "carbon", label: "Carbon", description: "Pure studio dark & stone" },
  { id: "midnight", label: "Midnight", description: "Deep ink canvas" },
  { id: "warm", label: "Warm Studio", description: "Warm paper & charcoal" },
  { id: "crisp", label: "Neutral Crisp", description: "Clean neutral tones" },
] as const;

export const accents = [
  { id: "vermilion", label: "Vermilion", swatch: "#ff3b0e" },
  { id: "terracotta", label: "Terracotta", swatch: "#c24d2c" },
  { id: "amber", label: "Amber", swatch: "#e59a24" },
  { id: "sage", label: "Sage", swatch: "#3b6e47" },
  { id: "teal", label: "Teal", swatch: "#1f8a96" },
  { id: "cobalt", label: "Cobalt", swatch: "#3b6ff5" },
  { id: "plum", label: "Plum", swatch: "#9b5de5" },
  { id: "rose", label: "Rose", swatch: "#e11d48" },
  { id: "mono", label: "Monochrome", swatch: "#eae6e0" },
  { id: "custom", label: "Custom", swatch: "#ff3b0e" },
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

export const backdropStyles = [
  { id: "sonar", label: "Sonar Pulse", description: "Concentric rings + ambient glow" },
  { id: "aura", label: "Soft Aura", description: "Ambient radial backlight" },
  { id: "grid", label: "Subtle Grid", description: "Architectural hairline grid" },
  { id: "clean", label: "Clean", description: "No background effects" },
] as const;

export const glowIntensities = [
  { id: "off", label: "Off" },
  { id: "subtle", label: "Subtle" },
  { id: "vibrant", label: "Vibrant" },
] as const;

export const radiusStyles = [
  { id: "pill", label: "Pill", description: "Full pills & 16px frames" },
  { id: "studio", label: "Studio", description: "Balanced 8px / 12px corners" },
  { id: "sharp", label: "Sharp", description: "Crisp architectural edges" },
] as const;

export const cardStyles = [
  { id: "framed", label: "Framed", description: "Translucent surface + 1px hairline" },
  { id: "borderless", label: "Borderless", description: "Minimal thumbnail-first" },
  { id: "elevated", label: "Beveled", description: "Outer ring frame & deeper hover" },
] as const;

export const gridDensities = [
  { id: "spacious", label: "Spacious", cols: "3 cols" },
  { id: "balanced", label: "Balanced", cols: "4 cols" },
  { id: "dense", label: "Dense", cols: "5 cols" },
] as const;

export const heroStyles = [
  { id: "spotlight", label: "Editorial Spotlight", description: "Backlit hero stage with featured video" },
  { id: "compact", label: "Compact Shelf", description: "Sleek horizontal summary bar" },
  { id: "minimal", label: "Minimal", description: "Straight to topics and feed" },
] as const;

export const homeSectionIds = ["hero", "continue", "friends", "topics", "feed"] as const;

export type ColorMode = (typeof colorModes)[number]["id"];
export type Surface = (typeof surfaces)[number]["id"];
export type Accent = (typeof accents)[number]["id"];
export type Density = (typeof densities)[number]["id"];
export type MiniPlayerCorner = (typeof miniPlayerCorners)[number]["id"];
export type BackdropStyle = (typeof backdropStyles)[number]["id"];
export type GlowIntensity = (typeof glowIntensities)[number]["id"];
export type RadiusStyle = (typeof radiusStyles)[number]["id"];
export type CardStyle = (typeof cardStyles)[number]["id"];
export type GridDensity = (typeof gridDensities)[number]["id"];

export const gridColumnsByDensity: Record<GridDensity, string> = {
  spacious: "grid-cols-1 gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3",
  balanced: "grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
  dense: "grid-cols-1 gap-x-3.5 gap-y-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5",
};
export type HeroStyle = (typeof heroStyles)[number]["id"];
export type HomeSectionId = (typeof homeSectionIds)[number];

export type HomeSectionConfig = {
  id: HomeSectionId;
  visible: boolean;
};

export const homeSectionLabels: Record<HomeSectionId, string> = {
  hero: "Spotlight Hero",
  continue: "Continue Watching",
  friends: "Friends Watching",
  topics: "Topic Filter Bar",
  feed: "Video Feed",
};

export const defaultHomeSections: HomeSectionConfig[] = [
  { id: "hero", visible: true },
  { id: "continue", visible: true },
  { id: "friends", visible: true },
  { id: "topics", visible: true },
  { id: "feed", visible: true },
];

export type Preferences = {
  mode: ColorMode;
  surface: Surface;
  accent: Accent;
  customAccentHex: string;
  density: Density;
  sidebarCollapsed: boolean;
  defaultTheater: boolean;
  miniPlayerCorner: MiniPlayerCorner;
  backdrop: BackdropStyle;
  glowIntensity: GlowIntensity;
  radiusStyle: RadiusStyle;
  cardStyle: CardStyle;
  gridDensity: GridDensity;
  heroStyle: HeroStyle;
  heroHeadline: string;
  homeSections: HomeSectionConfig[];
};

export const defaultPreferences: Preferences = {
  mode: "dark",
  surface: "obsidian",
  accent: "plum",
  customAccentHex: "#9b5de5",
  density: "comfortable",
  sidebarCollapsed: false,
  defaultTheater: false,
  miniPlayerCorner: "bottom-right",
  backdrop: "sonar",
  glowIntensity: "subtle",
  radiusStyle: "sharp",
  cardStyle: "borderless",
  gridDensity: "spacious",
  heroStyle: "spotlight",
  heroHeadline: "",
  homeSections: defaultHomeSections,
};

export type ThemePreset = {
  id: string;
  label: string;
  tagline: string;
  previewBg: string;
  previewAccent: string;
  previewText: string;
  patch: Partial<Preferences>;
};

export const themePresets: ThemePreset[] = [
  {
    id: "muse-purple",
    label: "Muse Purple",
    tagline: "Sharp obsidian + purple · 3 cols",
    previewBg: "#0e0803",
    previewAccent: "#b77ce6",
    previewText: "#f5f2ee",
    patch: {
      mode: "dark",
      surface: "obsidian",
      accent: "plum",
      backdrop: "sonar",
      glowIntensity: "subtle",
      radiusStyle: "sharp",
      cardStyle: "borderless",
      gridDensity: "spacious",
      heroStyle: "spotlight",
    },
  },
  {
    id: "obsidian-ember",
    label: "Obsidian Ember",
    tagline: "Obsidian + Vermilion sonar",
    previewBg: "#0e0803",
    previewAccent: "#ff3b0e",
    previewText: "#f5f2ee",
    patch: {
      mode: "dark",
      surface: "obsidian",
      accent: "vermilion",
      backdrop: "sonar",
      glowIntensity: "subtle",
      radiusStyle: "pill",
      cardStyle: "framed",
      gridDensity: "balanced",
      heroStyle: "spotlight",
    },
  },
  {
    id: "midnight-neon",
    label: "Midnight Neon",
    tagline: "Pitch black + Cobalt aura",
    previewBg: "#09090b",
    previewAccent: "#3b6ff5",
    previewText: "#f4f4f6",
    patch: {
      mode: "dark",
      surface: "midnight",
      accent: "cobalt",
      backdrop: "aura",
      glowIntensity: "vibrant",
      radiusStyle: "studio",
      cardStyle: "elevated",
      heroStyle: "spotlight",
    },
  },
  {
    id: "alabaster",
    label: "Alabaster",
    tagline: "Editorial light + Vermilion",
    previewBg: "#efece8",
    previewAccent: "#ff3b0e",
    previewText: "#1d1d1d",
    patch: {
      mode: "light",
      surface: "obsidian",
      accent: "vermilion",
      backdrop: "grid",
      glowIntensity: "off",
      radiusStyle: "pill",
      cardStyle: "framed",
      heroStyle: "spotlight",
    },
  },
  {
    id: "warm-studio",
    label: "Warm Studio",
    tagline: "Classic calm Muse",
    previewBg: "#171615",
    previewAccent: "#c24d2c",
    previewText: "#f2efe9",
    patch: {
      mode: "system",
      surface: "warm",
      accent: "terracotta",
      backdrop: "clean",
      glowIntensity: "off",
      radiusStyle: "studio",
      cardStyle: "borderless",
      heroStyle: "compact",
    },
  },
];

const STORAGE_KEY = "muse-preferences-v3";
const LEGACY_V2_KEY = "muse-preferences-v2";
const LEGACY_V1_KEY = "muse-preferences";
const LEGACY_THEME_KEY = "muse-theme";

const validModes = new Set<string>(colorModes.map((m) => m.id));
const validSurfaces = new Set<string>(surfaces.map((s) => s.id));
const validAccents = new Set<string>(accents.map((a) => a.id));
const validDensities = new Set<string>(densities.map((d) => d.id));
const validCorners = new Set<string>(miniPlayerCorners.map((c) => c.id));
const validBackdrops = new Set<string>(backdropStyles.map((b) => b.id));
const validGlows = new Set<string>(glowIntensities.map((g) => g.id));
const validRadii = new Set<string>(radiusStyles.map((r) => r.id));
const validCards = new Set<string>(cardStyles.map((c) => c.id));
const validGrids = new Set<string>(gridDensities.map((g) => g.id));
const validHeroes = new Set<string>(heroStyles.map((h) => h.id));
const validSectionIds = new Set<string>(homeSectionIds);

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeHex(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX_RE.test(value.trim()) ? value.trim().toLowerCase() : fallback;
}

function sanitizeSections(value: unknown): HomeSectionConfig[] {
  if (!Array.isArray(value)) return defaultHomeSections;
  const seen = new Set<HomeSectionId>();
  const next: HomeSectionConfig[] = [];

  for (const item of value) {
    if (
      item &&
      typeof item === "object" &&
      "id" in item &&
      typeof item.id === "string" &&
      validSectionIds.has(item.id)
    ) {
      const id = item.id as HomeSectionId;
      if (seen.has(id)) continue;
      seen.add(id);
      next.push({
        id,
        visible: "visible" in item && typeof item.visible === "boolean" ? item.visible : true,
      });
    }
  }

  for (const def of defaultHomeSections) {
    if (!seen.has(def.id)) {
      next.push({ ...def });
    }
  }

  return next;
}

function parsePreferencesObject(parsed: Partial<Record<keyof Preferences, unknown>>): Preferences {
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
    customAccentHex: sanitizeHex(parsed.customAccentHex, defaultPreferences.customAccentHex),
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
      typeof parsed.miniPlayerCorner === "string" && validCorners.has(parsed.miniPlayerCorner)
        ? (parsed.miniPlayerCorner as MiniPlayerCorner)
        : defaultPreferences.miniPlayerCorner,
    backdrop:
      typeof parsed.backdrop === "string" && validBackdrops.has(parsed.backdrop)
        ? (parsed.backdrop as BackdropStyle)
        : defaultPreferences.backdrop,
    glowIntensity:
      typeof parsed.glowIntensity === "string" && validGlows.has(parsed.glowIntensity)
        ? (parsed.glowIntensity as GlowIntensity)
        : defaultPreferences.glowIntensity,
    radiusStyle:
      typeof parsed.radiusStyle === "string" && validRadii.has(parsed.radiusStyle)
        ? (parsed.radiusStyle as RadiusStyle)
        : defaultPreferences.radiusStyle,
    cardStyle:
      typeof parsed.cardStyle === "string" && validCards.has(parsed.cardStyle)
        ? (parsed.cardStyle as CardStyle)
        : defaultPreferences.cardStyle,
    gridDensity:
      typeof parsed.gridDensity === "string" && validGrids.has(parsed.gridDensity)
        ? (parsed.gridDensity as GridDensity)
        : defaultPreferences.gridDensity,
    heroStyle:
      typeof parsed.heroStyle === "string" && validHeroes.has(parsed.heroStyle)
        ? (parsed.heroStyle as HeroStyle)
        : defaultPreferences.heroStyle,
    heroHeadline:
      typeof parsed.heroHeadline === "string"
        ? parsed.heroHeadline.slice(0, 80)
        : defaultPreferences.heroHeadline,
    homeSections: sanitizeSections(parsed.homeSections),
  };
}

function readStoredPreferences(): Preferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return parsePreferencesObject(JSON.parse(raw) as Partial<Record<keyof Preferences, unknown>>);
    }

    // Preserve behavioral prefs from earlier versions while applying the new default theme
    const prevRaw = localStorage.getItem(LEGACY_V2_KEY) ?? localStorage.getItem(LEGACY_V1_KEY);
    if (prevRaw) {
      const prev = JSON.parse(prevRaw) as Partial<Record<keyof Preferences, unknown>>;
      return {
        ...defaultPreferences,
        sidebarCollapsed:
          typeof prev.sidebarCollapsed === "boolean"
            ? prev.sidebarCollapsed
            : defaultPreferences.sidebarCollapsed,
        defaultTheater:
          typeof prev.defaultTheater === "boolean"
            ? prev.defaultTheater
            : defaultPreferences.defaultTheater,
        miniPlayerCorner:
          typeof prev.miniPlayerCorner === "string" && validCorners.has(prev.miniPlayerCorner)
            ? (prev.miniPlayerCorner as MiniPlayerCorner)
            : defaultPreferences.miniPlayerCorner,
      };
    }

    if (localStorage.getItem(LEGACY_THEME_KEY)) {
      return defaultPreferences;
    }
  } catch {
    // Ignore storage errors in private browsing or restricted contexts.
  }

  return defaultPreferences;
}

/** Pick white or dark ink for a custom hex accent using WCAG relative luminance. */
function contrastInkForHex(hex: string): string {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return lum > 0.34 ? "#120d0a" : "#ffffff";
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
  root.dataset.radius = prefs.radiusStyle;
  root.dataset.glow = prefs.glowIntensity;
  root.dataset.card = prefs.cardStyle;

  if (prefs.accent === "custom") {
    root.style.setProperty("--accent", prefs.customAccentHex);
    root.style.setProperty("--accent-fg", contrastInkForHex(prefs.customAccentHex));
  } else {
    root.style.removeProperty("--accent");
    root.style.removeProperty("--accent-fg");
  }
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

export function resetPreferences() {
  updatePreferences({
    ...defaultPreferences,
    homeSections: defaultHomeSections.map((s) => ({ ...s })),
  });
}

export function exportPreferencesJson(): string {
  return JSON.stringify(currentPreferences, null, 2);
}

export function importPreferencesJson(raw: string): { ok: true } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "Invalid theme JSON object." };
    }
    const next = parsePreferencesObject(parsed as Partial<Record<keyof Preferences, unknown>>);
    updatePreferences(next);
    return { ok: true };
  } catch {
    return { ok: false, error: "Could not parse JSON. Check formatting and try again." };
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
