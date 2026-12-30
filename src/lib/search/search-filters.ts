import type {
  SearchDateFilter,
  SearchDurationFilter,
  SearchFeature,
  SearchFilters,
  SearchSortFilter,
  SearchTypeFilter,
} from "../../../worker/youtube/types";

export const defaultSearchFilters: SearchFilters = {
  type: "all",
  date: "any",
  duration: "any",
  sort: "relevance",
  features: [],
};

export type SearchRouteSearch = {
  q: string;
  type?: Exclude<SearchTypeFilter, "all">;
  date?: Exclude<SearchDateFilter, "any">;
  duration?: Exclude<SearchDurationFilter, "any">;
  sort?: Exclude<SearchSortFilter, "relevance">;
  features?: string;
};

const typeOptions = ["video", "channel"] as const;
const dateOptions = ["today", "week", "month", "year"] as const;
const durationOptions = ["short", "medium", "long"] as const;
const sortOptions = ["popularity"] as const;

export const searchFeatureKeys = [
  "hd",
  "4k",
  "hdr",
  "subtitles",
  "live",
  "cc",
  "3d",
  "360",
  "vr180",
  "location",
  "purchased",
] as const satisfies readonly SearchFeature[];

export const searchFeatureLabels: Record<SearchFeature, string> = {
  hd: "HD",
  "4k": "4K",
  hdr: "HDR",
  subtitles: "Subtitles",
  live: "Live",
  cc: "Creative Commons",
  "3d": "3D",
  "360": "360°",
  vr180: "VR180",
  location: "Location",
  purchased: "Purchased",
};

function pick<T extends string>(options: readonly T[], value: unknown): T | undefined {
  return typeof value === "string" && (options as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

function parseFeatures(value: unknown): SearchFeature[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  const parts = raw.flatMap((item) =>
    typeof item === "string" ? item.split(",").map((part) => part.trim()) : [],
  );
  const valid = parts.filter((part): part is SearchFeature =>
    (searchFeatureKeys as readonly string[]).includes(part),
  );
  return [...new Set(valid)].sort();
}

export function parseSearchRoute(search: Record<string, unknown>): SearchRouteSearch {
  const route: SearchRouteSearch = { q: typeof search.q === "string" ? search.q : "" };
  const type = pick(typeOptions, search.type);
  const date = pick(dateOptions, search.date);
  const duration = pick(durationOptions, search.duration);
  const sort = pick(sortOptions, search.sort);
  const features = parseFeatures(search.features);
  if (type) route.type = type;
  if (date) route.date = date;
  if (duration) route.duration = duration;
  if (sort) route.sort = sort;
  if (features.length > 0) route.features = features.join(",");
  return route;
}

export function toSearchFilters(search: SearchRouteSearch): SearchFilters {
  const type = pick(typeOptions, search.type);
  const date = pick(dateOptions, search.date);
  const duration = pick(durationOptions, search.duration);
  const sort = pick(sortOptions, search.sort);
  const features = parseFeatures(search.features);
  return {
    type: type ?? "all",
    date: date ?? "any",
    duration: duration ?? "any",
    sort: sort ?? "relevance",
    features,
  };
}

export function fromSearchFilters(filters: SearchFilters): Omit<SearchRouteSearch, "q"> {
  const route: Omit<SearchRouteSearch, "q"> = {};
  if (filters.type !== "all") route.type = filters.type;
  if (filters.date !== "any") route.date = filters.date;
  if (filters.duration !== "any") route.duration = filters.duration;
  if (filters.sort !== "relevance") route.sort = filters.sort;
  if (filters.features.length > 0) route.features = [...new Set(filters.features)].sort().join(",");
  return route;
}

export function isSearchFilterActive(filters: SearchFilters): boolean {
  return (
    filters.type !== "all" ||
    filters.date !== "any" ||
    filters.duration !== "any" ||
    filters.sort !== "relevance" ||
    filters.features.length > 0
  );
}
