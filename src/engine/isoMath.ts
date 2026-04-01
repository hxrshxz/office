import type { ScreenPoint, TileCoord } from '../types';

/** Standard isometric tile dimensions */
export const TILE_WIDTH = 64;
export const TILE_HEIGHT = 32;

/**
 * Convert tile coordinates (col, row) to screen pixel position.
 * Returns the center-top of the isometric diamond.
 */
export function tileToScreen(
  col: number,
  row: number,
  tileW: number = TILE_WIDTH,
  tileH: number = TILE_HEIGHT,
): ScreenPoint {
  return {
    x: (col - row) * (tileW / 2),
    y: (col + row) * (tileH / 2),
  };
}

/**
 * Convert screen pixel position to tile coordinates.
 * Returns fractional tile coords — caller should Math.floor for grid snapping.
 */
export function screenToTile(
  screenX: number,
  screenY: number,
  tileW: number = TILE_WIDTH,
  tileH: number = TILE_HEIGHT,
): TileCoord {
  const col = (screenX / (tileW / 2) + screenY / (tileH / 2)) / 2;
  const row = (screenY / (tileH / 2) - screenX / (tileW / 2)) / 2;
  return { col, row };
}

/**
 * Sort key for depth ordering: objects with higher (row + col) render later (on top).
 * Secondary sort by row to break ties so objects further "down-screen" overlap correctly.
 */
export function getTileSortKey(col: number, row: number): number {
  return (row + col) * 1000 + row;
}

/**
 * Draw an isometric diamond path on a Canvas 2D context.
 * The diamond is centered at (cx, cy) with the given tile dimensions.
 */
export function drawIsoDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  tileW: number = TILE_WIDTH,
  tileH: number = TILE_HEIGHT,
): void {
  const halfW = tileW / 2;
  const halfH = tileH / 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy - halfH);        // top
  ctx.lineTo(cx + halfW, cy);        // right
  ctx.lineTo(cx, cy + halfH);        // bottom
  ctx.lineTo(cx - halfW, cy);        // left
  ctx.closePath();
}
