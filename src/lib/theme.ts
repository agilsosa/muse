export const themes = [
  { id: "coral", label: "Coral" },
  { id: "sage", label: "Sage" },
  { id: "mist", label: "Mist" },
  { id: "plum", label: "Plum" },
] as const;

export type Theme = (typeof themes)[number]["id"];
export type Mode = "light" | "dark";

const key = "muse-theme";

export function initTheme() {
  let saved: { theme?: Theme; mode?: Mode } = {};
  try {
    saved = JSON.parse(localStorage.getItem(key) ?? "{}");
  } catch {
    saved = {};
  }
  document.documentElement.dataset.theme = saved.theme ?? "coral";
  document.documentElement.dataset.mode =
    saved.mode ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
}

export function saveTheme(theme: Theme, mode: Mode) {
  localStorage.setItem(key, JSON.stringify({ theme, mode }));
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.mode = mode;
}
