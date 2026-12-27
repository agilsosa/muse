import {
  AVATAR_SIZE,
  cellsToSvgRects,
  decodeAvatarData,
  defaultIdenticonCells,
  isValidAvatarData,
} from "./avatar-format";

export function renderAvatarSvg(avatarData: string | null | undefined, fallbackSeed: string): string {
  const cells = isValidAvatarData(avatarData)
    ? decodeAvatarData(avatarData)
    : defaultIdenticonCells(fallbackSeed);

  const rects = cellsToSvgRects(cells);
  const body = rects
    .map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="1" fill="${r.fill}"/>`)
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${AVATAR_SIZE} ${AVATAR_SIZE}" shape-rendering="crispEdges">${body}</svg>`;
}

export async function hashAvatarData(avatarData: string): Promise<string> {
  const bytes = new TextEncoder().encode(avatarData);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const arr = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < 6; i += 1) {
    hex += arr[i].toString(16).padStart(2, "0");
  }
  return hex;
}
