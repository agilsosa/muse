export function RecentSearches({
  terms,
  onPick,
  onClear,
}: {
  terms: string[];
  onPick: (term: string) => void;
  onClear: () => void;
}) {
  if (terms.length === 0) return null;

  return (
    <div className="flex max-w-3xl flex-col items-center">
      <p className="text-[12px] font-semibold text-ink-soft">Recent</p>
      <ul aria-label="Recent searches" className="mt-2 flex flex-wrap justify-center gap-2">
        {terms.map((term) => (
          <li key={term}>
            <button
              type="button"
              onClick={() => onPick(term)}
              className="rounded-full border border-line px-3 py-1.5 text-sm transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {term}
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        aria-label="Clear recent searches"
        onClick={onClear}
        className="mt-3 text-[13px] text-ink-soft transition-colors duration-150 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        Clear
      </button>
    </div>
  );
}
