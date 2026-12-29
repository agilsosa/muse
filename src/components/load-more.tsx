import { useEffect, useRef } from "react";
import { Button } from "./ui";

export function LoadMore({
  hasMore,
  loading,
  error,
  onLoad,
}: {
  hasMore: boolean;
  loading: boolean;
  error: string | null;
  onLoad: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onLoadRef = useRef(onLoad);

  useEffect(() => {
    onLoadRef.current = onLoad;
  }, [onLoad]);

  useEffect(() => {
    if (!hasMore || loading || error) return;
    const element = ref.current;
    if (!element) return;

    const scrollRoot = element.closest("main");
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onLoadRef.current();
      },
      { root: scrollRoot, rootMargin: "400px 0px" },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [hasMore, loading, error]);

  if (!hasMore) return null;

  return (
    <div ref={ref} className="mt-4 flex flex-col items-center py-4">
      {error ? (
        <div role="alert" className="flex flex-col items-center gap-2 text-sm">
          <p className="text-danger">{error}</p>
          <Button size="sm" variant="secondary" onClick={onLoad}>
            Try again
          </Button>
        </div>
      ) : (
        <Button size="md" variant="secondary" onClick={onLoad} disabled={loading}>
          {loading ? "Loading more…" : "Load more"}
        </Button>
      )}
    </div>
  );
}
