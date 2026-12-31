import {
  ArrowCounterClockwise,
  ArrowUpRight,
  Circle,
  CornersIn,
  PencilSimple,
  Trash,
  X,
} from "@phosphor-icons/react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ROOM_DRAW_COLORS,
  ROOM_MAX_STROKE_POINTS,
  type DrawingColor,
  type DrawingPoint,
  type DrawingSize,
  type DrawingTool,
  type RoomDrawingStroke,
} from "../../../worker/room-types";
import { useRoomSession } from "../../lib/rooms/room-session";
import { IconButton } from "../ui";

type TelestratorSettings = {
  drawMode: boolean;
  tool: DrawingTool;
  color: DrawingColor;
  size: DrawingSize;
};

let settingsState: TelestratorSettings = {
  drawMode: false,
  tool: "pen",
  color: "#ff3b0e",
  size: "medium",
};

const listeners = new Set<() => void>();

function updateSettings(patch: Partial<TelestratorSettings>) {
  settingsState = { ...settingsState, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function useTelestratorSettings() {
  const settings = useSyncExternalStore(subscribe, () => settingsState, () => settingsState);
  return { settings, updateSettings };
}

const sizeScale: Record<DrawingSize, number> = {
  thin: 0.0032,
  medium: 0.006,
  thick: 0.0105,
};

function renderStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Pick<RoomDrawingStroke, "tool" | "color" | "size" | "points">,
  width: number,
  height: number,
) {
  const { points, tool, color, size } = stroke;
  if (points.length < 2) return;

  const lineWidth = Math.max(2, Math.round(width * sizeScale[size]));

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
  ctx.shadowBlur = Math.max(3, lineWidth * 0.9);

  if (tool === "pen") {
    ctx.beginPath();
    const [x0, y0] = points[0];
    ctx.moveTo(x0 * width, y0 * height);

    if (points.length === 2) {
      const [x1, y1] = points[1];
      ctx.lineTo(x1 * width, y1 * height);
    } else {
      for (let i = 1; i < points.length - 1; i += 1) {
        const [cx, cy] = points[i];
        const [nx, ny] = points[i + 1];
        const midX = ((cx + nx) / 2) * width;
        const midY = ((cy + ny) / 2) * height;
        ctx.quadraticCurveTo(cx * width, cy * height, midX, midY);
      }
      const [lastX, lastY] = points[points.length - 1];
      ctx.lineTo(lastX * width, lastY * height);
    }
    ctx.stroke();
  } else if (tool === "arrow") {
    const [sx, sy] = points[0];
    const [ex, ey] = points[points.length - 1];
    const x1 = sx * width;
    const y1 = sy * height;
    const x2 = ex * width;
    const y2 = ey * height;

    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLength = Math.max(12, lineWidth * 3.6);
    const spread = Math.PI / 6;

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headLength * Math.cos(angle - spread),
      y2 - headLength * Math.sin(angle - spread),
    );
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headLength * Math.cos(angle + spread),
      y2 - headLength * Math.sin(angle + spread),
    );
    ctx.stroke();
  } else if (tool === "circle") {
    const [sx, sy] = points[0];
    const [ex, ey] = points[points.length - 1];
    const x1 = sx * width;
    const y1 = sy * height;
    const x2 = ex * width;
    const y2 = ey * height;
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const rx = Math.abs(x2 - x1) / 2;
    const ry = Math.abs(y2 - y1) / 2;

    if (rx > 1 || ry > 1) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function downsamplePoints(points: DrawingPoint[], maxPoints: number): DrawingPoint[] {
  if (points.length <= maxPoints) return points;
  const result: DrawingPoint[] = [points[0]];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i += 1) {
    result.push(points[Math.round(i * step)]);
  }
  result.push(points[points.length - 1]);
  return result;
}

export function RoomTelestratorOverlay() {
  const { room, status, sendDrawStroke } = useRoomSession();
  const { settings } = useTelestratorSettings();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draftRef = useRef<Pick<RoomDrawingStroke, "id" | "tool" | "color" | "size" | "points"> | null>(
    null,
  );
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [draftTick, setDraftTick] = useState(0);

  const isPaused = Boolean(room && room.playback.video && !room.playback.playing);
  const canDraw = Boolean(
    isPaused && room && !room.you.guest && room.you.canChat && status === "connected",
  );
  const interactive = canDraw && settings.drawMode;
  const strokes = room?.strokes ?? [];

  useEffect(() => {
    if (!isPaused) {
      draftRef.current = null;
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const updateSize = () => {
      const rect = canvas.getBoundingClientRect();
      setCanvasSize((prev) =>
        Math.abs(prev.width - rect.width) < 0.5 && Math.abs(prev.height - rect.height) < 0.5
          ? prev
          : { width: rect.width, height: rect.height },
      );
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [isPaused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || canvasSize.width <= 0 || canvasSize.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelW = Math.round(canvasSize.width * dpr);
    const pixelH = Math.round(canvasSize.height * dpr);
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvasSize.width, canvasSize.height);

    for (const stroke of strokes) {
      renderStroke(ctx, stroke, canvasSize.width, canvasSize.height);
    }
    if (draftRef.current) {
      renderStroke(ctx, draftRef.current, canvasSize.width, canvasSize.height);
    }
  }, [strokes, canvasSize, draftTick]);

  function normalizedPoint(event: ReactPointerEvent<HTMLCanvasElement>): DrawingPoint {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / Math.max(1, rect.height)));
    return [Number(x.toFixed(4)), Number(y.toFixed(4))];
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!interactive || !event.isPrimary) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const start = normalizedPoint(event);
    draftRef.current = {
      id: crypto.randomUUID(),
      tool: settings.tool,
      color: settings.color,
      size: settings.size,
      points: [start, start],
    };
    setDraftTick((t) => t + 1);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    const draft = draftRef.current;
    if (!draft || !event.isPrimary) return;
    event.preventDefault();
    const next = normalizedPoint(event);

    if (draft.tool === "pen") {
      const last = draft.points[draft.points.length - 1];
      const dx = next[0] - last[0];
      const dy = next[1] - last[1];
      if (dx * dx + dy * dy < 0.000016) return;
      draft.points.push(next);
    } else {
      draft.points = [draft.points[0], next];
    }

    setDraftTick((t) => t + 1);
  }

  function finishStroke(event: ReactPointerEvent<HTMLCanvasElement>) {
    const draft = draftRef.current;
    if (!draft) return;
    draftRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDraftTick((t) => t + 1);

    const [start, end] = [draft.points[0], draft.points[draft.points.length - 1]];
    const moved =
      draft.points.length > 2 || Math.hypot(end[0] - start[0], end[1] - start[1]) > 0.004;
    if (!moved) return;

    sendDrawStroke({
      id: draft.id,
      tool: draft.tool,
      color: draft.color,
      size: draft.size,
      points: downsamplePoints(draft.points, ROOM_MAX_STROKE_POINTS),
    });
  }

  if (!room || !room.playback.video || room.playback.playing) return null;

  return (
    <div
      aria-label="Paused frame telestrator overlay"
      className={`pointer-events-none absolute inset-0 z-10 select-none ${
        interactive ? "touch-none" : ""
      }`}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        className={`size-full select-none ${
          interactive ? "pointer-events-auto cursor-crosshair touch-none" : "pointer-events-none"
        }`}
      />
    </div>
  );
}

const colorLabels: Record<DrawingColor, string> = {
  "#ff3b0e": "Vermilion",
  "#facc15": "Yellow",
  "#22d3ee": "Cyan",
  "#a855f7": "Purple",
  "#ffffff": "White",
};

const sizeOptions: { id: DrawingSize; label: string; dot: string }[] = [
  { id: "thin", label: "Thin", dot: "size-1.5" },
  { id: "medium", label: "Medium", dot: "size-2.5" },
  { id: "thick", label: "Thick", dot: "size-3.5" },
];

export function RoomTelestratorTrigger() {
  const { room, status } = useRoomSession();
  const { settings, updateSettings } = useTelestratorSettings();

  if (!room || !room.playback.video || room.playback.playing) return null;

  const canDraw = !room.you.guest && room.you.canChat && status === "connected";
  if (!canDraw) return null;

  const strokeCount = room.strokes.length;

  return (
    <button
      type="button"
      onClick={() => updateSettings({ drawMode: !settings.drawMode })}
      aria-pressed={settings.drawMode}
      title={settings.drawMode ? "Stop drawing (Esc)" : "Draw on paused video"}
      className={`inline-flex h-[var(--control-h-sm)] items-center gap-1.5 rounded-[var(--radius-control)] border px-2.5 text-[12px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        settings.drawMode
          ? "border-accent bg-accent text-accent-fg hover:bg-accent-hover"
          : "border-strong bg-surface text-primary hover:bg-hover"
      }`}
    >
      <PencilSimple size={14} weight={settings.drawMode ? "bold" : "regular"} aria-hidden />
      <span>{settings.drawMode ? "Drawing" : "Draw"}</span>
      {!settings.drawMode && strokeCount > 0 && (
        <span className="rounded-full bg-accent-subtle px-1.5 py-0.5 text-[10px] tabular-nums text-accent">
          {strokeCount}
        </span>
      )}
      {settings.drawMode && <X size={12} weight="bold" aria-hidden />}
    </button>
  );
}

export function RoomTelestratorBar({
  floating = false,
  toolbarOnly = false,
  onExitFullscreen,
}: {
  floating?: boolean;
  toolbarOnly?: boolean;
  onExitFullscreen?: () => void;
} = {}) {
  const { room, status, sendDrawUndo, sendDrawClear } = useRoomSession();
  const { settings, updateSettings } = useTelestratorSettings();

  useEffect(() => {
    if (!settings.drawMode) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      updateSettings({ drawMode: false });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [settings.drawMode]);

  if (!room || !room.playback.video || room.playback.playing) return null;

  const canDraw = !room.you.guest && room.you.canChat && status === "connected";
  const strokeCount = room.strokes.length;

  if (!canDraw) {
    if (strokeCount === 0 && !onExitFullscreen) return null;
    return (
      <div
        className={`inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-subtle px-3 py-1 text-[12px] text-secondary ${
          floating ? "bg-elevated/95 shadow-[var(--shadow-float)]" : "bg-surface"
        }`}
      >
        {strokeCount > 0 && (
          <span>
            Paused · {strokeCount} {strokeCount === 1 ? "drawing" : "drawings"} (clears on play)
          </span>
        )}
        {onExitFullscreen && (
          <IconButton
            size="sm"
            variant="ghost"
            onClick={onExitFullscreen}
            aria-label="Exit fullscreen"
            title="Exit fullscreen"
          >
            <CornersIn size={14} aria-hidden />
          </IconButton>
        )}
      </div>
    );
  }

  // Collapsed state: single Draw trigger button until user enables drawing
  if (!settings.drawMode) {
    if (toolbarOnly) return null;
    return (
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => updateSettings({ drawMode: true })}
          aria-expanded={false}
          className={`inline-flex h-[var(--control-h-sm)] items-center gap-1.5 rounded-[var(--radius-control)] border border-strong px-3 text-[12px] font-semibold text-primary transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
            floating ? "bg-elevated/95 shadow-[var(--shadow-float)]" : "bg-surface"
          }`}
        >
          <PencilSimple size={14} aria-hidden />
          <span>Draw</span>
          {strokeCount > 0 && (
            <span className="rounded-full bg-accent-subtle px-1.5 py-0.5 text-[10px] tabular-nums text-accent">
              {strokeCount}
            </span>
          )}
        </button>

        {onExitFullscreen && (
          <IconButton
            size="md"
            variant="secondary"
            onClick={onExitFullscreen}
            aria-label="Exit fullscreen"
            title="Exit fullscreen"
            className={floating ? "bg-elevated/95 shadow-[var(--shadow-float)]" : ""}
          >
            <CornersIn size={14} aria-hidden />
          </IconButton>
        )}
      </div>
    );
  }

  const tools: { id: DrawingTool; label: string; icon: typeof PencilSimple }[] = [
    { id: "pen", label: "Freehand pen", icon: PencilSimple },
    { id: "arrow", label: "Arrow", icon: ArrowUpRight },
    { id: "circle", label: "Circle", icon: Circle },
  ];

  return (
    <div
      role="toolbar"
      aria-label="Telestrator drawing tools"
      className={`flex max-w-full items-center gap-1.5 overflow-x-auto rounded-[var(--radius-control)] border border-subtle px-2 py-1 ${
        floating ? "bg-elevated/95 shadow-[var(--shadow-float)]" : "bg-surface"
      }`}
    >
      <div className="flex shrink-0 items-center gap-1.5">
        {/* Active Drawing indicator + Done button */}
        <button
          type="button"
          onClick={() => updateSettings({ drawMode: false })}
          aria-pressed={true}
          title="Stop drawing (Esc)"
          className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-control)] border border-accent bg-accent px-2.5 text-[12px] font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <PencilSimple size={13} weight="bold" aria-hidden />
          <span>Drawing</span>
          <X size={12} weight="bold" aria-hidden />
        </button>

        <span className="mx-0.5 h-4 w-px bg-subtle" aria-hidden />

        {/* Tools */}
        <div className="flex items-center gap-0.5">
          {tools.map((item) => {
            const Icon = item.icon;
            const active = settings.tool === item.id;
            return (
              <IconButton
                key={item.id}
                size="sm"
                variant={active ? "secondary" : "ghost"}
                onClick={() => updateSettings({ tool: item.id })}
                aria-label={item.label}
                aria-pressed={active}
                title={item.label}
                className={active ? "border-accent bg-accent-subtle text-primary" : ""}
              >
                <Icon size={14} weight={active ? "bold" : "regular"} aria-hidden />
              </IconButton>
            );
          })}
        </div>

        <span className="mx-0.5 h-4 w-px bg-subtle" aria-hidden />

        {/* Colors */}
        <div className="flex items-center gap-1.5" role="group" aria-label="Ink color">
          {ROOM_DRAW_COLORS.map((hex) => {
            const active = settings.color === hex;
            return (
              <button
                key={hex}
                type="button"
                onClick={() => updateSettings({ color: hex })}
                aria-label={colorLabels[hex]}
                aria-pressed={active}
                title={colorLabels[hex]}
                style={{ backgroundColor: hex }}
                className={`size-5 rounded-full border border-black/30 transition-transform duration-150 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  active ? "scale-110 ring-2 ring-primary ring-offset-1 ring-offset-surface" : ""
                }`}
              />
            );
          })}
        </div>

        <span className="mx-0.5 hidden h-4 w-px bg-subtle sm:inline-block" aria-hidden />

        {/* Sizes */}
        <div className="hidden items-center gap-0.5 sm:flex" role="group" aria-label="Stroke size">
          {sizeOptions.map((opt) => {
            const active = settings.size === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSettings({ size: opt.id })}
                aria-label={`${opt.label} stroke`}
                aria-pressed={active}
                title={`${opt.label} stroke`}
                className={`grid size-7 place-items-center rounded-[var(--radius-control)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  active ? "bg-accent-subtle text-primary" : "text-secondary hover:bg-hover"
                }`}
              >
                <span className={`rounded-full bg-current ${opt.dot}`} aria-hidden />
              </button>
            );
          })}
        </div>
      </div>

      {/* Actions */}
      <div className="flex shrink-0 items-center gap-1">
        <IconButton
          size="sm"
          variant="ghost"
          onClick={sendDrawUndo}
          disabled={strokeCount === 0}
          aria-label="Undo your last stroke"
          title="Undo your last stroke"
        >
          <ArrowCounterClockwise size={14} aria-hidden />
        </IconButton>
        <IconButton
          size="sm"
          variant="ghost"
          onClick={sendDrawClear}
          disabled={strokeCount === 0}
          aria-label="Clear all drawings"
          title="Clear all drawings"
        >
          <Trash size={14} aria-hidden />
        </IconButton>
        {onExitFullscreen && (
          <IconButton
            size="sm"
            variant="ghost"
            onClick={onExitFullscreen}
            aria-label="Exit fullscreen"
            title="Exit fullscreen"
          >
            <CornersIn size={14} aria-hidden />
          </IconButton>
        )}
      </div>
    </div>
  );
}
