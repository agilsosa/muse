import {
  ArrowCounterClockwise,
  Check,
  Eraser,
  GridFour,
  PaintBrush,
  PaintBucket,
  Trash,
} from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  AVATAR_PALETTE,
  AVATAR_SIZE,
  AVATAR_TRANSPARENT,
  EMPTY_AVATAR_CELLS,
  cellsToSvgRects,
  decodeAvatarData,
  defaultIdenticonCells,
  encodeAvatarCells,
  isEmptyAvatarData,
  type AvatarCell,
  type AvatarColorCode,
} from "../../../worker/avatar-format";
import {
  AvatarConflictError,
  myAvatarQuery,
  resetMyAvatar,
  saveMyAvatar,
} from "../../lib/auth/avatar";
import { Button, IconButton, Skeleton } from "../ui";

const MAX_UNDO_STEPS = 30;

/** Bresenham line interpolation so rapid mouse/touch drags never skip pixels. */
function lineCells(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const out: [number, number][] = [];
  let cx = x0;
  let cy = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (true) {
    out.push([cx, cy]);
    if (cx === x1 && cy === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }
  return out;
}

/** 4-directional flood fill on the 16x16 grid. Returns null if no cells changed. */
function floodFill(
  cells: readonly AvatarCell[],
  startX: number,
  startY: number,
  fillValue: AvatarCell,
): AvatarCell[] | null {
  const startIdx = startY * AVATAR_SIZE + startX;
  const target = cells[startIdx];
  if (target === fillValue) return null;

  const next = [...cells];
  const queue: number[] = [startIdx];
  next[startIdx] = fillValue;

  while (queue.length > 0) {
    const idx = queue.pop()!;
    const x = idx % AVATAR_SIZE;
    const y = Math.floor(idx / AVATAR_SIZE);

    if (x > 0 && next[idx - 1] === target) {
      next[idx - 1] = fillValue;
      queue.push(idx - 1);
    }
    if (x < AVATAR_SIZE - 1 && next[idx + 1] === target) {
      next[idx + 1] = fillValue;
      queue.push(idx + 1);
    }
    if (y > 0 && next[idx - AVATAR_SIZE] === target) {
      next[idx - AVATAR_SIZE] = fillValue;
      queue.push(idx - AVATAR_SIZE);
    }
    if (y < AVATAR_SIZE - 1 && next[idx + AVATAR_SIZE] === target) {
      next[idx + AVATAR_SIZE] = fillValue;
      queue.push(idx + AVATAR_SIZE);
    }
  }

  return next;
}

function PixelPreview({ cells, size }: { cells: readonly AvatarCell[]; size: number }) {
  const rects = useMemo(() => cellsToSvgRects(cells), [cells]);
  return (
    <svg
      viewBox={`0 0 ${AVATAR_SIZE} ${AVATAR_SIZE}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      aria-hidden
      className="block rounded-[var(--radius-control)] border border-subtle bg-canvas"
    >
      {rects.map((r) => (
        <rect key={`${r.y}-${r.x}`} x={r.x} y={r.y} width={r.width} height={1} fill={r.fill} />
      ))}
    </svg>
  );
}

export function PixelAvatarEditor({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const avatarQuery = useQuery(myAvatarQuery());

  const [cells, setCells] = useState<AvatarCell[]>(() => [...EMPTY_AVATAR_CELLS]);
  const [undoStack, setUndoStack] = useState<AvatarCell[][]>([]);
  const [selectedColor, setSelectedColor] = useState<AvatarColorCode>("d");
  const [tool, setTool] = useState<"paint" | "fill" | "erase">("paint");
  const [showGrid, setShowGrid] = useState(true);
  const [focusedCell, setFocusedCell] = useState(0);
  const [initialized, setInitialized] = useState(false);

  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [conflictVersion, setConflictVersion] = useState<number | null>(null);

  const paintingRef = useRef<{
    active: boolean;
    paintValue: AvatarCell;
    lastX: number;
    lastY: number;
    snapshot: AvatarCell[];
    changed: boolean;
  } | null>(null);

  // Hydrate editor once from server avatar
  useEffect(() => {
    if (!avatarQuery.data || initialized) return;
    setCells(
      avatarQuery.data.avatarData
        ? decodeAvatarData(avatarQuery.data.avatarData)
        : defaultIdenticonCells(userId),
    );
    setInitialized(true);
  }, [avatarQuery.data, initialized, userId]);

  const encoded = useMemo(() => encodeAvatarCells(cells), [cells]);
  const isEmpty = useMemo(() => isEmptyAvatarData(encoded), [encoded]);
  const serverData = avatarQuery.data?.avatarData ?? null;
  const serverVersion = avatarQuery.data?.avatarVersion ?? 0;
  const isDirty = serverData ? encoded !== serverData : !isEmpty;

  const previewCells = useMemo(
    () => (isEmpty ? defaultIdenticonCells(userId) : cells),
    [cells, isEmpty, userId],
  );

  function pushUndo(snapshot: AvatarCell[]) {
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), snapshot]);
  }

  function cellFromPointer(event: ReactPointerEvent<HTMLDivElement>): [number, number] | null {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * AVATAR_SIZE);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * AVATAR_SIZE);
    if (x < 0 || x >= AVATAR_SIZE || y < 0 || y >= AVATAR_SIZE) return null;
    return [x, y];
  }

  function applyLine(x0: number, y0: number, x1: number, y1: number, value: AvatarCell) {
    const coords = lineCells(x0, y0, x1, y1);
    setCells((prev) => {
      let mutated = false;
      const next = [...prev];
      for (const [cx, cy] of coords) {
        const idx = cy * AVATAR_SIZE + cx;
        if (next[idx] !== value) {
          next[idx] = value;
          mutated = true;
        }
      }
      if (mutated && paintingRef.current) paintingRef.current.changed = true;
      return mutated ? next : prev;
    });
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.button !== 2) return;
    const pos = cellFromPointer(event);
    if (!pos) return;

    setSavedNotice(null);
    setError(null);
    setFocusedCell(pos[1] * AVATAR_SIZE + pos[0]);

    if (event.button === 0 && tool === "fill") {
      const filled = floodFill(cells, pos[0], pos[1], selectedColor);
      if (filled) {
        pushUndo([...cells]);
        setCells(filled);
      }
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);

    const paintValue: AvatarCell =
      event.button === 2 || tool === "erase" ? AVATAR_TRANSPARENT : selectedColor;

    paintingRef.current = {
      active: true,
      paintValue,
      lastX: pos[0],
      lastY: pos[1],
      snapshot: [...cells],
      changed: false,
    };

    applyLine(pos[0], pos[1], pos[0], pos[1], paintValue);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const state = paintingRef.current;
    if (!state?.active) return;
    const pos = cellFromPointer(event);
    if (!pos) return;
    if (pos[0] === state.lastX && pos[1] === state.lastY) return;

    applyLine(state.lastX, state.lastY, pos[0], pos[1], state.paintValue);
    state.lastX = pos[0];
    state.lastY = pos[1];
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const state = paintingRef.current;
    if (!state) return;
    paintingRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (state.changed) {
      pushUndo(state.snapshot);
    }
  }

  function handleGridKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const x = focusedCell % AVATAR_SIZE;
    const y = Math.floor(focusedCell / AVATAR_SIZE);

    if (event.key === "ArrowRight") {
      event.preventDefault();
      setFocusedCell(y * AVATAR_SIZE + Math.min(AVATAR_SIZE - 1, x + 1));
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      setFocusedCell(y * AVATAR_SIZE + Math.max(0, x - 1));
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setFocusedCell(Math.min(AVATAR_SIZE - 1, y + 1) * AVATAR_SIZE + x);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setFocusedCell(Math.max(0, y - 1) * AVATAR_SIZE + x);
    } else if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (tool === "fill") {
        const filled = floodFill(cells, x, y, selectedColor);
        if (filled) {
          pushUndo([...cells]);
          setCells(filled);
        }
        return;
      }
      const paintValue: AvatarCell = tool === "erase" ? AVATAR_TRANSPARENT : selectedColor;
      if (cells[focusedCell] !== paintValue) {
        pushUndo([...cells]);
        setCells((prev) => {
          const next = [...prev];
          next[focusedCell] = paintValue;
          return next;
        });
      }
    }
  }

  function handleUndo() {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setCells(last);
      return prev.slice(0, -1);
    });
    setSavedNotice(null);
    setError(null);
  }

  function handleClear() {
    if (isEmpty) return;
    pushUndo([...cells]);
    setCells([...EMPTY_AVATAR_CELLS]);
    setSavedNotice(null);
    setError(null);
  }

  async function handleSave(forceOverwrite = false) {
    if (saving || resetting) return;
    if (isEmpty) {
      setError("Draw at least one pixel, or click Reset to use the default avatar.");
      return;
    }

    setSaving(true);
    setError(null);
    setSavedNotice(null);
    setConflictVersion(null);

    try {
      const result = await saveMyAvatar(
        encoded,
        forceOverwrite ? undefined : serverVersion,
      );
      queryClient.setQueryData(["my-avatar"], result);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["session"] }),
        queryClient.invalidateQueries({ queryKey: ["friends"] }),
      ]);
      setSavedNotice("Avatar saved.");
    } catch (cause) {
      if (cause instanceof AvatarConflictError) {
        setConflictVersion(cause.latest.avatarVersion);
        setError(cause.message);
      } else {
        setError(cause instanceof Error ? cause.message : "Could not save avatar.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    if (saving || resetting) return;
    setResetting(true);
    setError(null);
    setSavedNotice(null);
    setConflictVersion(null);

    try {
      const result = await resetMyAvatar();
      queryClient.setQueryData(["my-avatar"], result);
      setCells(defaultIdenticonCells(userId));
      setUndoStack([]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["session"] }),
        queryClient.invalidateQueries({ queryKey: ["friends"] }),
      ]);
      setSavedNotice("Reset to default avatar.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not reset avatar.");
    } finally {
      setResetting(false);
    }
  }

  if (avatarQuery.isPending) {
    return (
      <div className="space-y-3" aria-label="Loading avatar editor">
        <Skeleton className="h-56 w-56 rounded-[var(--radius-card)]" />
        <Skeleton className="h-8 w-64" />
      </div>
    );
  }

  if (avatarQuery.isError) {
    return (
      <div role="alert" className="rounded-[var(--radius-card)] border border-subtle bg-surface p-4 text-sm">
        <p className="text-danger">{avatarQuery.error.message}</p>
        <Button size="sm" variant="secondary" onClick={() => avatarQuery.refetch()} className="mt-2">
          Try again
        </Button>
      </div>
    );
  }

  const rects = cellsToSvgRects(cells);

  return (
    <section
      aria-label="Pixel art avatar editor"
      className="rounded-[var(--radius-card)] border border-subtle bg-surface/75 p-4"
    >
      {/* Header row: title + compact preview + save/reset */}
      <div className="flex items-center justify-between gap-2 border-b border-subtle pb-3">
        <div className="flex min-w-0 items-center gap-2">
          <PixelPreview cells={previewCells} size={28} />
          <div className="hidden sm:block">
            <PixelPreview cells={previewCells} size={20} />
          </div>
          <h2 className="truncate text-[13px] font-semibold text-primary">Pixel avatar</h2>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {conflictVersion !== null && (
            <Button
              size="sm"
              variant="secondary"
              disabled={saving || resetting}
              onClick={() => handleSave(true)}
            >
              Overwrite
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            disabled={saving || resetting || !serverData}
            onClick={handleReset}
          >
            {resetting ? "Resetting…" : "Reset"}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={saving || resetting || isEmpty || (!isDirty && conflictVersion === null)}
            onClick={() => handleSave(false)}
          >
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      {/* Main studio body: aligned full-width on mobile, 224px 2-col on desktop */}
      <div className="mt-4 flex flex-col gap-3.5 sm:flex-row sm:items-stretch sm:gap-4">
        {/* 16x16 Drawing Canvas */}
        <div
          role="grid"
          tabIndex={0}
          aria-label="16 by 16 pixel avatar canvas. Use pointer to paint or arrow keys and Enter."
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onContextMenu={(event) => event.preventDefault()}
          onKeyDown={handleGridKeyDown}
          className="relative aspect-square w-full shrink-0 cursor-crosshair select-none overflow-hidden rounded-[var(--radius-thumb)] border border-strong touch-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:size-[224px] sm:aspect-auto"
          style={{
            backgroundImage:
              "repeating-conic-gradient(color-mix(in oklch, var(--text-primary) 7%, transparent) 0% 25%, transparent 0% 50%)",
            backgroundSize: "14px 14px",
          }}
        >
          <svg
            viewBox={`0 0 ${AVATAR_SIZE} ${AVATAR_SIZE}`}
            shapeRendering="crispEdges"
            className="pointer-events-none size-full"
          >
            {rects.map((r) => (
              <rect
                key={`${r.y}-${r.x}`}
                x={r.x}
                y={r.y}
                width={r.width}
                height={1}
                fill={r.fill}
              />
            ))}
          </svg>
          {showGrid && (
            <svg
              aria-hidden
              viewBox="0 0 224 224"
              className="pointer-events-none absolute inset-0 size-full text-primary"
            >
              {Array.from({ length: AVATAR_SIZE - 1 }).map((_, idx) => {
                const pos = (idx + 1) * 14;
                return (
                  <g
                    key={pos}
                    stroke="currentColor"
                    strokeOpacity="0.2"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  >
                    <line x1={pos} y1={0} x2={pos} y2={224} />
                    <line x1={0} y1={pos} x2={224} y2={pos} />
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* Right Controls: Tool Strip + Full-Width Palette Grid */}
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
          {/* Segmented tools + canvas actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Drawing tools"
              className="inline-flex items-center gap-0.5 rounded-[var(--radius-control)] border border-subtle bg-canvas p-0.5"
            >
              <button
                type="button"
                onClick={() => setTool("paint")}
                aria-pressed={tool === "paint"}
                className={`inline-flex h-7 items-center gap-1 rounded-[var(--radius-control)] px-2 text-[11px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:gap-1.5 sm:px-2.5 sm:text-[12px] ${
                  tool === "paint"
                    ? "bg-accent text-accent-fg"
                    : "text-secondary hover:bg-hover hover:text-primary"
                }`}
              >
                <PaintBrush size={13} aria-hidden />
                Paint
              </button>
              <button
                type="button"
                onClick={() => setTool("fill")}
                aria-pressed={tool === "fill"}
                className={`inline-flex h-7 items-center gap-1 rounded-[var(--radius-control)] px-2 text-[11px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:gap-1.5 sm:px-2.5 sm:text-[12px] ${
                  tool === "fill"
                    ? "bg-accent text-accent-fg"
                    : "text-secondary hover:bg-hover hover:text-primary"
                }`}
              >
                <PaintBucket size={13} aria-hidden />
                Fill
              </button>
              <button
                type="button"
                onClick={() => setTool("erase")}
                aria-pressed={tool === "erase"}
                className={`inline-flex h-7 items-center gap-1 rounded-[var(--radius-control)] px-2 text-[11px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:gap-1.5 sm:px-2.5 sm:text-[12px] ${
                  tool === "erase"
                    ? "bg-accent text-accent-fg"
                    : "text-secondary hover:bg-hover hover:text-primary"
                }`}
              >
                <Eraser size={13} aria-hidden />
                Erase
              </button>
            </div>

            <div className="flex items-center gap-1">
              <IconButton
                size="sm"
                variant="secondary"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                aria-label="Undo"
                title="Undo"
              >
                <ArrowCounterClockwise size={14} aria-hidden />
              </IconButton>
              <IconButton
                size="sm"
                variant="secondary"
                onClick={() => setShowGrid((prev) => !prev)}
                aria-pressed={showGrid}
                aria-label="Toggle grid lines"
                title="Toggle grid lines"
                className={showGrid ? "border-strong bg-active text-primary" : ""}
              >
                <GridFour size={14} aria-hidden />
              </IconButton>
              <IconButton
                size="sm"
                variant="secondary"
                onClick={handleClear}
                disabled={isEmpty}
                aria-label="Clear canvas"
                title="Clear canvas"
              >
                <Trash size={14} aria-hidden />
              </IconButton>
            </div>
          </div>

          {/* 5x3 Full-Width Swatch Matrix */}
          <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Avatar colors">
            {AVATAR_PALETTE.map((swatch) => {
              const active = tool !== "erase" && selectedColor === swatch.code;
              return (
                <button
                  key={swatch.code}
                  type="button"
                  onClick={() => {
                    setSelectedColor(swatch.code);
                    if (tool === "erase") setTool("paint");
                  }}
                  aria-label={swatch.label}
                  aria-pressed={active}
                  title={swatch.label}
                  style={{ backgroundColor: swatch.hex }}
                  className={`grid h-10 w-full place-items-center rounded-[var(--radius-control)] border border-black/25 transition-transform duration-150 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    active ? "ring-2 ring-primary ring-offset-1 ring-offset-surface" : ""
                  }`}
                >
                  {active && (
                    <Check
                      size={14}
                      weight="bold"
                      className={
                        swatch.code === "3" ||
                        swatch.code === "8" ||
                        swatch.code === "b" ||
                        swatch.code === "e"
                          ? "text-black"
                          : "text-white"
                      }
                      aria-hidden
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {(error || savedNotice) && (
        <div className="mt-3 border-t border-subtle pt-2.5">
          {error && (
            <p role="alert" className="text-[12px] text-danger">
              {error}
            </p>
          )}
          {savedNotice && (
            <p role="status" className="text-[12px] text-online">
              {savedNotice}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
