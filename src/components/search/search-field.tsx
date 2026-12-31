import { MagnifyingGlass } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { fetchSuggestions } from "../../lib/search/search";

export function SearchField({
  initial,
  recent,
  onSubmit,
  large = false,
}: {
  initial: string;
  recent: string[];
  onSubmit: (term: string) => void;
  large?: boolean;
}) {
  const [term, setTerm] = useState(initial);
  const [debounced, setDebounced] = useState(initial.trim());
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => setTerm(initial), [initial]);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(term.trim()), 200);
    return () => clearTimeout(id);
  }, [term]);

  useEffect(() => () => clearTimeout(blurTimer.current), []);

  const suggestions = useQuery({
    queryKey: ["suggest", debounced],
    queryFn: ({ signal }) => fetchSuggestions(debounced, signal),
    enabled: debounced.length > 0,
    staleTime: 60_000,
    retry: false,
  });

  const typed = term.trim();
  const items = typed.length > 0 ? (suggestions.data ?? []) : recent;
  const listOpen = open && items.length > 0;

  function submit(value: string) {
    setOpen(false);
    setActive(-1);
    onSubmit(value);
  }

  function pick(item: string) {
    setTerm(item);
    submit(item);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (items.length === 0) return;
      event.preventDefault();
      setOpen(true);
      setActive((index) => {
        if (event.key === "ArrowDown") return (index + 1) % items.length;
        return index <= 0 ? items.length - 1 : index - 1;
      });
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
      return;
    }

    if (event.key === "Enter" && listOpen && active >= 0 && items[active]) {
      event.preventDefault();
      pick(items[active]);
    }
  }

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        submit(term);
      }}
      className={large ? "flex w-full max-w-xl gap-2" : "mt-6 flex max-w-2xl gap-2"}
    >
      <label htmlFor="search-term" className="sr-only">
        Search videos
      </label>

      <div className="relative min-w-0 flex-1">
        <input
          id="search-term"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={listOpen}
          aria-controls="search-suggestions"
          aria-activedescendant={
            listOpen && active >= 0 ? `search-option-${active}` : undefined
          }
          value={term}
          onChange={(event) => {
            setTerm(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={onKeyDown}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            blurTimer.current = setTimeout(() => setOpen(false), 100);
          }}
          placeholder="Songs, talks, live sets"
          autoComplete="off"
          className={`${
            large ? "h-12 px-4 text-base" : "h-10 px-3.5 text-sm"
          } w-full rounded-[var(--radius-control)] border border-strong bg-surface text-primary transition-[height,padding,font-size,color,border-color] duration-200 placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
        />

        {listOpen && (
          <ul
            role="listbox"
            id="search-suggestions"
            aria-label={typed.length > 0 ? "Search suggestions" : "Recent search options"}
            className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-72 overflow-y-auto rounded-[var(--radius-card)] border border-subtle bg-elevated p-1.5 text-primary shadow-[var(--shadow-float)]"
          >
            {items.map((item, index) => (
              <li key={`${index}-${item}`}>
                <button
                  type="button"
                  id={`search-option-${index}`}
                  role="option"
                  aria-selected={index === active}
                  tabIndex={-1}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pick(item)}
                  className={`block w-full truncate rounded-[var(--radius-control)] px-3 py-2 text-left text-sm text-primary transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    index === active ? "bg-hover" : "hover:bg-hover"
                  }`}
                >
                  {item}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button
        type="submit"
        className={`${
          large ? "h-12 px-5 text-base" : "h-10 px-4 text-sm"
        } flex shrink-0 items-center gap-2 rounded-[var(--radius-control)] bg-accent font-semibold text-accent-fg transition-[background-color,height,padding,font-size] duration-200 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
      >
        <MagnifyingGlass size={16} aria-hidden />
        Search
      </button>
    </form>
  );
}
