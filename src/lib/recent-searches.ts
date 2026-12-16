const key = "muse-recent-searches";
const max = 8;

export function readRecentSearches(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(raw)
      ? raw.filter((item): item is string => typeof item === "string").slice(0, max)
      : [];
  } catch {
    return [];
  }
}

export function rememberSearch(term: string): string[] {
  const clean = term.trim();
  if (!clean) return readRecentSearches();
  const next = [
    clean,
    ...readRecentSearches().filter((item) => item.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, max);
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Private mode or a full quota: keep the list in memory for this page.
  }
  return next;
}

export function clearRecentSearches() {
  localStorage.removeItem(key);
}
