import { queryOptions } from "@tanstack/react-query";
import { request } from "../api";

const key = "muse-recent-searches";
const max = 8;

export function addRecentTerm(terms: string[], term: string): string[] {
  const clean = term.trim();
  if (!clean) return terms;
  return [
    clean,
    ...terms.filter((item) => item.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, max);
}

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
  const next = addRecentTerm(readRecentSearches(), term);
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

export const recentSearchesQuery = () =>
  queryOptions({
    queryKey: ["recent-searches"],
    queryFn: async ({ signal }) => request<{ terms: string[] }>("/recent-searches", { signal }),
    staleTime: 30_000,
  });

export async function addServerSearch(term: string) {
  await request("/recent-searches", { method: "POST", body: JSON.stringify({ term }) });
}

export async function clearServerSearches() {
  await request("/recent-searches", { method: "DELETE" });
}
