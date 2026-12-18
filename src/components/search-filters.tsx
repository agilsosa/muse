import { Popover } from "@base-ui/react/popover";
import { X } from "@phosphor-icons/react";
import type {
  SearchDateFilter,
  SearchDurationFilter,
  SearchFeature,
  SearchFilters,
  SearchSortFilter,
  SearchTypeFilter,
} from "../../worker/youtube/types";
import {
  defaultSearchFilters,
  isSearchFilterActive,
  searchFeatureKeys,
  searchFeatureLabels,
} from "../lib/search-filters";

const selectClass =
  "h-8 rounded-lg border border-line bg-transparent px-2 text-[13px] text-ink transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

const typeOptions: { value: SearchTypeFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "video", label: "Videos" },
  { value: "channel", label: "Channels" },
];

const dateOptions: { value: SearchDateFilter; label: string }[] = [
  { value: "any", label: "Any time" },
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "year", label: "This year" },
];

const durationOptions: { value: SearchDurationFilter; label: string }[] = [
  { value: "any", label: "Any length" },
  { value: "short", label: "Under 3 min" },
  { value: "medium", label: "3–20 min" },
  { value: "long", label: "Over 20 min" },
];

const sortOptions: { value: SearchSortFilter; label: string }[] = [
  { value: "relevance", label: "Relevance" },
  { value: "popularity", label: "Popularity" },
];

export function SearchFiltersBar({
  value,
  onChange,
}: {
  value: SearchFilters;
  onChange: (next: SearchFilters) => void;
}) {
  const active = isSearchFilterActive(value);

  function toggleFeature(feature: SearchFeature, checked: boolean) {
    const features = checked
      ? [...new Set([...value.features, feature])].sort()
      : value.features.filter((item) => item !== feature);
    onChange({ ...value, features });
  }

  return (
    <div
      role="group"
      aria-label="Search filters"
      className="mt-3 flex flex-wrap items-center gap-2"
    >
      <label className="flex items-center gap-1.5 text-[13px] text-ink-soft">
        Type
        <select
          value={value.type}
          onChange={(event) =>
            onChange({ ...value, type: event.target.value as SearchTypeFilter })
          }
          className={selectClass}
        >
          {typeOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-1.5 text-[13px] text-ink-soft">
        Date
        <select
          value={value.date}
          onChange={(event) =>
            onChange({ ...value, date: event.target.value as SearchDateFilter })
          }
          className={selectClass}
        >
          {dateOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-1.5 text-[13px] text-ink-soft">
        Duration
        <select
          value={value.duration}
          onChange={(event) =>
            onChange({ ...value, duration: event.target.value as SearchDurationFilter })
          }
          className={selectClass}
        >
          {durationOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-1.5 text-[13px] text-ink-soft">
        Sort
        <select
          value={value.sort}
          onChange={(event) =>
            onChange({ ...value, sort: event.target.value as SearchSortFilter })
          }
          className={selectClass}
        >
          {sortOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <Popover.Root>
        <Popover.Trigger className="h-8 rounded-lg border border-line px-3 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
          Features
          {value.features.length > 0 && ` (${value.features.length})`}
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner sideOffset={6} align="start" className="z-50">
            <Popover.Popup className="w-56 rounded-xl border border-line bg-panel p-2 transition-[opacity,transform] duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0">
              <div className="flex items-center justify-between px-2 pb-1">
                <Popover.Title className="text-[12px] font-semibold text-ink-soft">
                  Features
                </Popover.Title>
                <Popover.Close
                  aria-label="Close features"
                  className="grid size-6 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  <X size={14} aria-hidden />
                </Popover.Close>
              </div>

              <ul className="flex flex-col">
                {searchFeatureKeys.map((feature) => (
                  <li key={feature}>
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] transition-colors duration-150 hover:bg-ink/5">
                      <input
                        type="checkbox"
                        checked={value.features.includes(feature)}
                        onChange={(event) => toggleFeature(feature, event.target.checked)}
                        className="size-4 accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                      />
                      {searchFeatureLabels[feature]}
                    </label>
                  </li>
                ))}
              </ul>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>

      {active && (
        <button
          type="button"
          onClick={() => onChange({ ...defaultSearchFilters, features: [] })}
          className="h-8 rounded-lg border border-line px-3 text-[13px] font-semibold text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}
