import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { Select } from "@base-ui/react/select";
import { CaretDown, Check, MagnifyingGlass, SlidersHorizontal, X } from "@phosphor-icons/react";
import { useState } from "react";
import type {
  SearchDateFilter,
  SearchDurationFilter,
  SearchFeature,
  SearchFilters,
  SearchSortFilter,
  SearchTypeFilter,
} from "../../../worker/youtube/types";
import {
  defaultSearchFilters,
  isSearchFilterActive,
  searchFeatureKeys,
  searchFeatureLabels,
} from "../../lib/search/search-filters";
import { Button, IconButton } from "../ui";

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

function countActiveFilters(value: SearchFilters) {
  let count = 0;
  if (value.type !== "all") count += 1;
  if (value.date !== "any") count += 1;
  if (value.duration !== "any") count += 1;
  if (value.sort !== "relevance") count += 1;
  count += value.features.length;
  return count;
}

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
      <div className="flex items-center gap-1.5 text-[12px] text-secondary">
        <Select.Label>{label}</Select.Label>
        <Select.Trigger className="flex h-[var(--control-h-sm)] min-w-24 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-strong bg-surface pl-2.5 pr-2 text-left text-[12px] font-semibold text-primary transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent data-popup-open:bg-hover">
          <Select.Value />
          <Select.Icon className="flex text-secondary">
            <CaretDown size={12} aria-hidden />
          </Select.Icon>
        </Select.Trigger>
      </div>
      <Select.Portal>
        <Select.Positioner sideOffset={6} align="start" className="z-50">
          <Select.Popup className="min-w-[var(--anchor-width)] rounded-[var(--radius-card)] border border-subtle bg-elevated p-1.5 text-primary shadow-[var(--shadow-float)] outline-none transition-[opacity,transform] duration-150 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none">
            <Select.List>
              {options.map((option) => (
                <Select.Item
                  key={option.value}
                  value={option.value}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-[13px] outline-none transition-colors duration-100 data-highlighted:bg-hover data-selected:font-semibold"
                >
                  <Select.ItemText>{option.label}</Select.ItemText>
                  <Select.ItemIndicator className="flex text-accent">
                    <Check size={12} weight="bold" aria-hidden />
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

function MobileOptionGroup<T extends string>({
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
    <section>
      <h3 className="text-[12px] font-semibold text-secondary">{label}</h3>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(option.value)}
              className={`h-[var(--control-h-sm)] rounded-[var(--radius-control)] border px-3 text-[12px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                selected
                  ? "border-accent bg-accent-subtle text-primary"
                  : "border-strong bg-surface text-secondary hover:bg-hover hover:text-primary"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function SearchFiltersBar({
  value,
  onChange,
  query,
}: {
  value: SearchFilters;
  onChange: (next: SearchFilters) => void;
  query?: string;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const active = isSearchFilterActive(value);
  const activeCount = countActiveFilters(value);

  function toggleFeature(feature: SearchFeature, checked: boolean) {
    const features = checked
      ? [...new Set([...value.features, feature])].sort()
      : value.features.filter((item) => item !== feature);
    onChange({ ...value, features });
  }

  function resetAll() {
    onChange({ ...defaultSearchFilters, features: [] });
  }

  return (
    <>
      {/* Mobile: tappable query chip + discreet Filters trigger + bottom sheet */}
      <div className="flex items-center gap-2 border-b border-subtle pb-3 wide:hidden">
        {query && (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("muse:focus-search"))}
            aria-label={`Edit search query ${query}`}
            className="flex h-[var(--control-h-sm)] min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-control)] border border-subtle bg-surface px-3 text-left text-[13px] text-primary transition-colors duration-150 hover:border-strong hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <MagnifyingGlass size={14} className="shrink-0 text-muted" aria-hidden />
            <span className="truncate">{query}</span>
          </button>
        )}

        <Dialog.Root open={sheetOpen} onOpenChange={setSheetOpen}>
          <Dialog.Trigger
            render={
              <Button size="sm" variant={active ? "primary" : "secondary"}>
                <SlidersHorizontal size={14} aria-hidden />
                Filters
                {activeCount > 0 && (
                  <span className="tabular-nums opacity-90">({activeCount})</span>
                )}
              </Button>
            }
          />
          <Dialog.Portal>
            <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/45 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
            <Dialog.Popup className="fixed inset-x-0 bottom-0 z-50 flex max-h-[82dvh] flex-col overflow-hidden rounded-t-2xl border-t border-subtle bg-elevated shadow-[var(--shadow-float)]">
              <div className="flex shrink-0 items-center justify-between border-b border-subtle px-4 py-3">
                <Dialog.Title className="text-base font-semibold text-primary">
                  Filters
                </Dialog.Title>
                <Dialog.Close
                  render={
                    <IconButton size="sm" aria-label="Close filters">
                      <X size={16} aria-hidden />
                    </IconButton>
                  }
                />
              </div>

              <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
                <MobileOptionGroup
                  label="Type"
                  value={value.type}
                  options={typeOptions}
                  onChange={(next) => onChange({ ...value, type: next })}
                />
                <MobileOptionGroup
                  label="Upload date"
                  value={value.date}
                  options={dateOptions}
                  onChange={(next) => onChange({ ...value, date: next })}
                />
                <MobileOptionGroup
                  label="Duration"
                  value={value.duration}
                  options={durationOptions}
                  onChange={(next) => onChange({ ...value, duration: next })}
                />
                <MobileOptionGroup
                  label="Sort by"
                  value={value.sort}
                  options={sortOptions}
                  onChange={(next) => onChange({ ...value, sort: next })}
                />

                <section>
                  <h3 className="text-[12px] font-semibold text-secondary">Features</h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {searchFeatureKeys.map((feature) => {
                      const checked = value.features.includes(feature);
                      return (
                        <button
                          key={feature}
                          type="button"
                          aria-pressed={checked}
                          onClick={() => toggleFeature(feature, !checked)}
                          className={`h-[var(--control-h-sm)] rounded-[var(--radius-control)] border px-3 text-[12px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                            checked
                              ? "border-accent bg-accent-subtle text-primary"
                              : "border-strong bg-surface text-secondary hover:bg-hover hover:text-primary"
                          }`}
                        >
                          {searchFeatureLabels[feature]}
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>

              <div className="flex shrink-0 items-center justify-between gap-2 border-t border-subtle px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <Button size="sm" variant="ghost" onClick={resetAll} disabled={!active}>
                  Reset
                </Button>
                <Button size="sm" variant="primary" onClick={() => setSheetOpen(false)}>
                  Done
                </Button>
              </div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>

        {active && (
          <Button size="sm" variant="ghost" onClick={resetAll}>
            Clear
          </Button>
        )}
      </div>

      {/* Desktop: compact inline filter toolbar */}
      <div
        role="group"
        aria-label="Search filters"
        className="hidden flex-wrap items-center gap-2 border-b border-subtle pb-3.5 wide:flex"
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
          <Popover.Trigger className="h-[var(--control-h-sm)] rounded-[var(--radius-control)] border border-strong bg-surface px-3 text-[12px] font-semibold text-primary transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent data-popup-open:bg-hover">
            Features
            {value.features.length > 0 && ` (${value.features.length})`}
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner sideOffset={6} align="start" className="z-50">
              <Popover.Popup className="w-56 rounded-[var(--radius-card)] border border-subtle bg-elevated p-2 text-primary shadow-[var(--shadow-float)] outline-none transition-[opacity,transform] duration-150 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none">
                <div className="flex items-center justify-between px-2 pb-1">
                  <Popover.Title className="text-[12px] font-semibold text-secondary">
                    Features
                  </Popover.Title>
                  <Popover.Close
                    aria-label="Close features"
                    className="grid size-6 place-items-center rounded-[var(--radius-control)] text-secondary transition-colors duration-150 hover:bg-hover hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <X size={14} aria-hidden />
                  </Popover.Close>
                </div>

                <ul className="flex flex-col">
                  {searchFeatureKeys.map((feature) => (
                    <li key={feature}>
                      <label className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] px-2 py-1.5 text-[13px] text-primary transition-colors duration-150 hover:bg-hover">
                        <input
                          type="checkbox"
                          checked={value.features.includes(feature)}
                          onChange={(event) => toggleFeature(feature, event.target.checked)}
                          className="size-4 accent-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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
          <Button size="sm" variant="ghost" onClick={resetAll}>
            Clear filters
          </Button>
        )}
      </div>
    </>
  );
}
