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

// ── Viewport Culling ────────────────────────────────────────

/**
 * Check if an isometric tile is visible within the viewport.
 *
 * Converts the tile to screen space, applies the camera offset,
 * and tests whether the tile's diamond overlaps the viewport rectangle.
 * Adds a full tile of padding to avoid popping at edges.
 *
 * @param col       - Tile column
 * @param row       - Tile row
 * @param viewportX - Viewport left edge in screen pixels
 * @param viewportY - Viewport top edge in screen pixels
 * @param viewportW - Viewport width in screen pixels
 * @param viewportH - Viewport height in screen pixels
 * @param offsetX   - World offset X (added to tile screen position)
 * @param offsetY   - World offset Y (added to tile screen position)
 */
export function isTileVisible(
  col: number,
  row: number,
  viewportX: number,
  viewportY: number,
  viewportW: number,
  viewportH: number,
  offsetX: number,
  offsetY: number,
): boolean {
  const screen = tileToScreen(col, row);
  const sx = screen.x + offsetX;
  const sy = screen.y + offsetY;

  // Tile diamond bounding box with one-tile padding to prevent pop-in
  const padX = TILE_WIDTH;
  const padY = TILE_HEIGHT;

  return (
    sx + padX >= viewportX &&
    sx - padX <= viewportX + viewportW &&
    sy + padY >= viewportY &&
    sy - padY <= viewportY + viewportH
  );
}

// ── Hit Testing ─────────────────────────────────────────────

/**
 * Convert a screen click position to a tile coordinate,
 * accounting for camera pan, zoom, and world offset.
 *
 * The inverse of the full transform chain:
 *   screen → undo camera translate → undo zoom → undo world offset → screenToTile
 *
 * @param screenX       - Click X in CSS pixels (e.g., event.clientX)
 * @param screenY       - Click Y in CSS pixels (e.g., event.clientY)
 * @param cameraOffsetX - Camera pan X (from CameraStore.offsetX)
 * @param cameraOffsetY - Camera pan Y (from CameraStore.offsetY)
 * @param zoom          - Camera zoom level (from CameraStore.zoom)
 * @param worldOffsetX  - World centering offset X (displayW / 2 / zoom)
 * @param worldOffsetY  - World centering offset Y (80 / zoom)
 */
export function screenToTileWithCamera(
  screenX: number,
  screenY: number,
  cameraOffsetX: number,
  cameraOffsetY: number,
  zoom: number,
  worldOffsetX: number,
  worldOffsetY: number,
): TileCoord {
  // Reverse the camera transform: translate then scale
  const worldX = (screenX - cameraOffsetX) / zoom - worldOffsetX;
  const worldY = (screenY - cameraOffsetY) / zoom - worldOffsetY;

  return screenToTile(worldX, worldY);
}

// ── Tile Bounds ─────────────────────────────────────────────

/**
 * Get the bounding diamond of an isometric tile in screen coordinates.
 * Returns the four vertices of the diamond: top, right, bottom, left.
 *
 * @param col - Tile column
 * @param row - Tile row
 */
export function getTileBounds(
  col: number,
  row: number,
): { top: ScreenPoint; right: ScreenPoint; bottom: ScreenPoint; left: ScreenPoint } {
  const center = tileToScreen(col, row);
  const halfW = TILE_WIDTH / 2;
  const halfH = TILE_HEIGHT / 2;

  return {
    top:    { x: center.x,         y: center.y - halfH },
    right:  { x: center.x + halfW, y: center.y         },
    bottom: { x: center.x,         y: center.y + halfH },
    left:   { x: center.x - halfW, y: center.y         },
  };
}

// ── Pixel Rounding ──────────────────────────────────────────

/**
 * Round a pixel coordinate to the nearest half-pixel for crisp rendering.
 * On high-DPI displays, sub-pixel positions cause blurry lines.
 * Rounding to the nearest integer aligns with physical pixels at DPR=1,
 * and provides a good-enough alignment at higher DPRs.
 */
export function snapPixel(value: number): number {
  return Math.round(value);
}

/**
 * Compute the squared distance between two tile positions.
 * Avoids the sqrt for fast proximity checks.
 */
export function tileDistanceSq(
  a: TileCoord,
  b: TileCoord,
): number {
  const dc = a.col - b.col;
  const dr = a.row - b.row;
  return dc * dc + dr * dr;
}
