export const AVATAR_SIZE = 16;
export const AVATAR_CELL_COUNT = AVATAR_SIZE * AVATAR_SIZE;
export const AVATAR_FORMAT_PREFIX = "v1:";
export const AVATAR_ENCODED_LENGTH = AVATAR_FORMAT_PREFIX.length + AVATAR_CELL_COUNT;
export const AVATAR_TRANSPARENT = ".";

/**
 * Curated 15-color studio pixel-art palette (indices '0'..'e') + '.' transparent.
 * Shared between Worker validation/SVG rendering and client editor so indices never drift.
 */
export const AVATAR_PALETTE = [
  { code: "0", hex: "#181425", label: "Obsidian" },
  { code: "1", hex: "#3a4466", label: "Slate" },
  { code: "2", hex: "#9badb7", label: "Silver" },
  { code: "3", hex: "#f4f4f4", label: "Chalk" },
  { code: "4", hex: "#e43b44", label: "Crimson" },
  { code: "5", hex: "#ff3b0e", label: "Vermilion" },
  { code: "6", hex: "#f77622", label: "Tangerine" },
  { code: "7", hex: "#feae34", label: "Amber" },
  { code: "8", hex: "#fee761", label: "Lemon" },
  { code: "9", hex: "#63c74d", label: "Mint" },
  { code: "a", hex: "#3e8948", label: "Forest" },
  { code: "b", hex: "#2ce8f5", label: "Cyan" },
  { code: "c", hex: "#0099db", label: "Cobalt" },
  { code: "d", hex: "#b77ce6", label: "Purple" },
  { code: "e", hex: "#e8b796", label: "Sand" },
] as const;

export type AvatarColorCode = (typeof AVATAR_PALETTE)[number]["code"];
export type AvatarCell = typeof AVATAR_TRANSPARENT | AvatarColorCode;

export const AVATAR_COLOR_MAP: Record<AvatarColorCode, string> = Object.fromEntries(
  AVATAR_PALETTE.map((entry) => [entry.code, entry.hex]),
) as Record<AvatarColorCode, string>;

export const AVATAR_DATA_PATTERN = /^v1:[.0-9a-e]{256}$/;

export const EMPTY_AVATAR_CELLS: AvatarCell[] = Array.from(
  { length: AVATAR_CELL_COUNT },
  () => AVATAR_TRANSPARENT,
);

export function isValidAvatarData(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length === AVATAR_ENCODED_LENGTH &&
    AVATAR_DATA_PATTERN.test(value)
  );
}

export function isEmptyAvatarData(value: string): boolean {
  if (!isValidAvatarData(value)) return true;
  for (let i = AVATAR_FORMAT_PREFIX.length; i < value.length; i += 1) {
    if (value[i] !== AVATAR_TRANSPARENT) return false;
  }
  return true;
}

export function encodeAvatarCells(cells: readonly AvatarCell[]): string {
  if (cells.length !== AVATAR_CELL_COUNT) {
    throw new Error(`Expected ${AVATAR_CELL_COUNT} cells.`);
  }
  return `${AVATAR_FORMAT_PREFIX}${cells.join("")}`;
}

export function decodeAvatarData(raw: string | null | undefined): AvatarCell[] {
  if (!isValidAvatarData(raw)) {
    return [...EMPTY_AVATAR_CELLS];
  }
  return raw.slice(AVATAR_FORMAT_PREFIX.length).split("") as AvatarCell[];
}

export type AvatarSvgRect = {
  x: number;
  y: number;
  width: number;
  fill: string;
};

/**
 * Merge horizontally adjacent same-color non-transparent pixels into minimal <rect> spans.
 */
export function cellsToSvgRects(cells: readonly AvatarCell[]): AvatarSvgRect[] {
  const rects: AvatarSvgRect[] = [];

  for (let y = 0; y < AVATAR_SIZE; y += 1) {
    const rowOffset = y * AVATAR_SIZE;
    let x = 0;
    while (x < AVATAR_SIZE) {
      const cell = cells[rowOffset + x];
      if (!cell || cell === AVATAR_TRANSPARENT) {
        x += 1;
        continue;
      }
      const fill = AVATAR_COLOR_MAP[cell];
      if (!fill) {
        x += 1;
        continue;
      }
      let width = 1;
      while (x + width < AVATAR_SIZE && cells[rowOffset + x + width] === cell) {
        width += 1;
      }
      rects.push({ x, y, width, fill });
      x += width;
    }
  }

  return rects;
}

/** Deterministic FNV-1a 32-bit hash for fallback identicons. */
function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Generate a crisp, symmetric 16x16 pixel-art identicon when a user has no custom avatar.
 * Uses a 6x6 mirrored core scaled 2x2 inside a 2px margin for clean readability at 24px-64px.
 */
export function defaultIdenticonCells(seed: string): AvatarCell[] {
  const h1 = fnv1a(seed || "muse");
  const h2 = fnv1a(`${seed || "muse"}:accent`);

  // Pick vibrant foreground + softer background from the curated palette
  const fgChoices: AvatarColorCode[] = ["4", "5", "6", "7", "8", "9", "b", "c", "d", "e"];
  const bgChoices: AvatarColorCode[] = ["0", "1"];
  const fg = fgChoices[h1 % fgChoices.length];
  const accent = fgChoices[(h1 + 3 + (h2 % 4)) % fgChoices.length];
  const bg = bgChoices[(h1 >>> 8) % bgChoices.length];

  const cells: AvatarCell[] = Array.from({ length: AVATAR_CELL_COUNT }, () => bg);

  // 6 rows x 3 half-columns mirrored across the vertical center, each block = 2x2 pixels
  for (let row = 0; row < 6; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const bitIndex = row * 3 + col;
      const on = ((h1 >>> (bitIndex % 24)) ^ (h2 >>> ((bitIndex + 7) % 24))) & 1;
      if (!on) continue;

      const color = (row === 1 || row === 2) && col === 1 ? accent : fg;
      const leftX = 2 + col * 2;
      const rightX = 2 + (5 - col) * 2;
      const topY = 2 + row * 2;

      for (let dy = 0; dy < 2; dy += 1) {
        const yOff = (topY + dy) * AVATAR_SIZE;
        cells[yOff + leftX] = color;
        cells[yOff + leftX + 1] = color;
        cells[yOff + rightX] = color;
        cells[yOff + rightX + 1] = color;
      }
    }
  }

  return cells;
}
