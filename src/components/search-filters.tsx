import { Popover } from "@base-ui/react/popover";
import { Select } from "@base-ui/react/select";
import { CaretDown, Check, X } from "@phosphor-icons/react";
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

type Option<T extends string> = { value: T; label: string };

const typeOptions: Option<SearchTypeFilter>[] = [
  { value: "all", label: "All" },
  { value: "video", label: "Videos" },
  { value: "channel", label: "Channels" },
];

const dateOptions: Option<SearchDateFilter>[] = [
  { value: "any", label: "Any time" },
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "year", label: "This year" },
];

const durationOptions: Option<SearchDurationFilter>[] = [
  { value: "any", label: "Any length" },
  { value: "short", label: "Under 3 min" },
  { value: "medium", label: "3–20 min" },
  { value: "long", label: "Over 20 min" },
];

const sortOptions: Option<SearchSortFilter>[] = [
  { value: "relevance", label: "Relevance" },
  { value: "popularity", label: "Popularity" },
];

function FilterSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <Select.Root
      items={options}
      value={value}
      onValueChange={(next) => {
        if (next !== null && next !== value) onChange(next);
      }}
    >
      <div className="flex items-center gap-1.5 text-[13px] text-ink-soft">
        <Select.Label>{label}</Select.Label>
        <Select.Trigger className="flex h-8 min-w-24 items-center justify-between gap-2 rounded-lg border border-line bg-transparent pl-2 pr-1.5 text-left text-[13px] text-ink transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink data-popup-open:bg-ink/5">
          <Select.Value />
          <Select.Icon className="flex text-ink-soft">
            <CaretDown size={12} aria-hidden />
          </Select.Icon>
        </Select.Trigger>
      </div>
      <Select.Portal>
        <Select.Positioner sideOffset={6} align="start" className="z-50">
          <Select.Popup className="min-w-[var(--anchor-width)] rounded-xl border border-line bg-panel p-1 text-ink transition-[opacity,transform] duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0">
            <Select.List>
              {options.map((option) => (
                <Select.Item
                  key={option.value}
                  value={option.value}
                  className="flex cursor-default items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[13px] outline-none data-highlighted:bg-ink/5 data-selected:font-semibold"
                >
                  <Select.ItemText>{option.label}</Select.ItemText>
                  <Select.ItemIndicator className="flex text-ink-soft">
                    <Check size={12} aria-hidden />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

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
      <FilterSelect
        label="Type"
        value={value.type}
        options={typeOptions}
        onChange={(next) => onChange({ ...value, type: next })}
      />

      <FilterSelect
        label="Date"
        value={value.date}
        options={dateOptions}
        onChange={(next) => onChange({ ...value, date: next })}
      />

      <FilterSelect
        label="Duration"
        value={value.duration}
        options={durationOptions}
        onChange={(next) => onChange({ ...value, duration: next })}
      />

      <FilterSelect
        label="Sort"
        value={value.sort}
        options={sortOptions}
        onChange={(next) => onChange({ ...value, sort: next })}
      />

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
