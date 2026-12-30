import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "../ui";

export function LoadMore({
  hasMore,
  loading,
  error,
  onLoad,
  skeleton,
}: {
  hasMore: boolean;
  loading: boolean;
  error: string | null;
  onLoad: () => void;
  skeleton?: ReactNode;
}) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const onLoadRef = useRef(onLoad);
  const isFetchingRef = useRef(false);

  useEffect(() => {
    onLoadRef.current = onLoad;
  }, [onLoad]);

  useEffect(() => {
    if (!loading) {
      isFetchingRef.current = false;
    }
  }, [loading, error]);

  useEffect(() => {
    if (!hasMore || loading || error) return;
    const element = sentinelRef.current;
    if (!element) return;

    const scrollRoot = element.closest("main");
    const trigger = () => {
      if (isFetchingRef.current) return;
      isFetchingRef.current = true;
      onLoadRef.current();
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          trigger();
        }
      },
      { root: scrollRoot, rootMargin: "300px 0px" },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [hasMore, loading, error]);

  if (!hasMore && !loading && !error) return null;

  return (
    <div className="relative [overflow-anchor:none]">
      {loading && (
        <div
          role="status"
          aria-label="Loading more videos"
          className={skeleton ? "relative mt-5" : "relative"}
        >
          {skeleton}
          <span className="sr-only">Loading more videos</span>
        </div>
      )}

      {error && (
        <div role="alert" className="mt-5 flex flex-col items-center gap-2 py-4 text-sm">
          <p className="text-danger">{error}</p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              if (isFetchingRef.current) return;
              isFetchingRef.current = true;
              onLoad();
            }}
          >
            Try again
          </Button>
        </div>
      )}

      <div ref={sentinelRef} aria-hidden className="h-px w-full" />
    </div>
  );
}
