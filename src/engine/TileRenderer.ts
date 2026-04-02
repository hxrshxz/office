import type { OfficeLayout, Room } from '../types';
import { tileToScreen, drawIsoDiamond, TILE_WIDTH, TILE_HEIGHT } from './isoMath';

/**
 * Renders isometric floor tiles and walls for each room in the office layout.
 *
 * Uses per-tile gradients with edge darkening for 3D depth, subtle grid lines
 * between tiles, and a checkerboard tint for visual variety. Walls receive
 * gradient shading with a top-cap highlight.
 */
export class TileRenderer {
  private layout: OfficeLayout;

  /** Pre-rendered floor tile cache — one per unique floorColor */
  private tileCache: Map<string, HTMLCanvasElement> = new Map();

  constructor(layout: OfficeLayout) {
    this.layout = layout;
  }

  setLayout(layout: OfficeLayout): void {
    this.layout = layout;
    this.tileCache.clear(); // flush cache when layout changes
  }

  /**
   * Render all rooms: floors first, then walls on top so walls overlap floor edges.
   */
  render(ctx: CanvasRenderingContext2D, offsetX: number, offsetY: number): void {
    for (const room of this.layout.rooms) {
      this.renderRoomFloor(ctx, room, offsetX, offsetY);
    }
    for (const room of this.layout.rooms) {
      this.renderRoomWalls(ctx, room, offsetX, offsetY);
    }
  }

  // ── Floor Rendering ────────────────────────────────────────

  /**
   * Draw floor tiles for a single room.
   *
   * Each tile uses a multi-stop gradient from highlight → base → shadow for a
   * polished-floor 3D feel, plus a subtle checkerboard pattern for visual
   * richness. Tiles are cached as off-screen canvases keyed by floor color.
   */
  private renderRoomFloor(
    ctx: CanvasRenderingContext2D,
    room: Room,
    offsetX: number,
    offsetY: number,
  ): void {
    const baseColor = room.floorColor;
    const tileEven = this.getOrCreateTile(baseColor, false);
    const tileOdd = this.getOrCreateTile(baseColor, true);

    for (let row = 0; row < room.heightTiles; row++) {
      for (let col = 0; col < room.widthTiles; col++) {
        const worldCol = room.offsetCol + col;
        const worldRow = room.offsetRow + row;
        const screen = tileToScreen(worldCol, worldRow);
        const cx = screen.x + offsetX;
        const cy = screen.y + offsetY;

        // Alternate checkerboard tint
        const isOdd = (col + row) % 2 === 1;
        const tile = isOdd ? tileOdd : tileEven;

        // Blit pre-rendered tile (anchor: center of the tile canvas)
        ctx.drawImage(
          tile,
          cx - TILE_WIDTH / 2,
          cy - TILE_HEIGHT / 2,
        );

        // Subtle grid lines between tiles (drawn on top for crispness)
        ctx.save();
        ctx.globalAlpha = 0.12;
        ctx.strokeStyle = this.darkenColor(baseColor, 30);
        ctx.lineWidth = 0.5;
        drawIsoDiamond(ctx, cx, cy);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  /**
   * Create (and cache) a pre-rendered floor tile canvas for a given color.
   * The tile features a multi-stop vertical gradient with darkened edges.
   */
  private getOrCreateTile(baseColor: string, isOdd: boolean): HTMLCanvasElement {
    const key = `${baseColor}_${isOdd ? 'odd' : 'even'}`;
    const cached = this.tileCache.get(key);
    if (cached) return cached;

    const w = TILE_WIDTH;
    const h = TILE_HEIGHT;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const tctx = canvas.getContext('2d')!;

    const halfW = w / 2;
    const halfH = h / 2;
    const cx = halfW;
    const cy = halfH;

    // Checkerboard tint: odd tiles are slightly darker
    const tintedBase = isOdd ? this.darkenColor(baseColor, 5) : baseColor;
    const highlight = this.lightenColor(tintedBase, 18);
    const shadow = this.darkenColor(tintedBase, 12);
    const deepShadow = this.darkenColor(tintedBase, 22);

    // Clip to diamond shape
    tctx.beginPath();
    tctx.moveTo(cx, 0);         // top
    tctx.lineTo(w, cy);         // right
    tctx.lineTo(cx, h);         // bottom
    tctx.lineTo(0, cy);         // left
    tctx.closePath();
    tctx.clip();

    // Multi-stop vertical gradient for polished-floor look
    const grad = tctx.createLinearGradient(cx, 0, cx, h);
    grad.addColorStop(0, highlight);
    grad.addColorStop(0.35, tintedBase);
    grad.addColorStop(0.65, tintedBase);
    grad.addColorStop(1, shadow);
    tctx.fillStyle = grad;
    tctx.fillRect(0, 0, w, h);

    // Edge darkening — draw a second pass with radial gradient for depth
    const edgeGrad = tctx.createRadialGradient(cx, cy, halfH * 0.4, cx, cy, halfW * 0.95);
    edgeGrad.addColorStop(0, 'rgba(0,0,0,0)');
    edgeGrad.addColorStop(1, 'rgba(0,0,0,0.06)');
    tctx.fillStyle = edgeGrad;
    tctx.fillRect(0, 0, w, h);

    // Subtle specular highlight in upper-left quadrant
    tctx.save();
    tctx.globalAlpha = 0.07;
    const specGrad = tctx.createRadialGradient(cx - 6, cy - 4, 0, cx - 6, cy - 4, halfW * 0.5);
    specGrad.addColorStop(0, '#ffffff');
    specGrad.addColorStop(1, 'rgba(255,255,255,0)');
    tctx.fillStyle = specGrad;
    tctx.fillRect(0, 0, w, h);
    tctx.restore();

    // Bottom-edge shadow line (gives each tile a beveled look)
    tctx.save();
    tctx.globalAlpha = 0.15;
    tctx.beginPath();
    tctx.moveTo(0, cy);
    tctx.lineTo(cx, h);
    tctx.lineTo(w, cy);
    tctx.strokeStyle = deepShadow;
    tctx.lineWidth = 1;
    tctx.stroke();
    tctx.restore();

    this.tileCache.set(key, canvas);
    return canvas;
  }

  // ── Wall Rendering ─────────────────────────────────────────

  /**
   * Draw walls along the top-left and top-right edges of the room.
   * Walls are rendered as extruded isometric faces with gradient shading.
   */
  private renderRoomWalls(
    ctx: CanvasRenderingContext2D,
    room: Room,
    offsetX: number,
    offsetY: number,
  ): void {
    const wallHeight = 20;
    const wallColor = room.wallColor;
    const wallHighlight = this.lightenColor(wallColor, 20);
    const wallShadow = this.darkenColor(wallColor, 15);
    const wallOutline = this.darkenColor(wallColor, 25);

    const halfW = TILE_WIDTH / 2;
    const halfH = TILE_HEIGHT / 2;

    // --- Left wall (row = 0, along top-left edge) ---
    for (let col = 0; col < room.widthTiles; col++) {
      const worldCol = room.offsetCol + col;
      const worldRow = room.offsetRow;
      const screen = tileToScreen(worldCol, worldRow);
      const cx = screen.x + offsetX;
      const cy = screen.y + offsetY;

      // Wall face
      ctx.beginPath();
      ctx.moveTo(cx - halfW, cy);
      ctx.lineTo(cx, cy - halfH);
      ctx.lineTo(cx, cy - halfH - wallHeight);
      ctx.lineTo(cx - halfW, cy - wallHeight);
      ctx.closePath();

      const leftGrad = ctx.createLinearGradient(cx - halfW, cy, cx, cy - halfH);
      leftGrad.addColorStop(0, wallShadow);
      leftGrad.addColorStop(1, wallColor);
      ctx.fillStyle = leftGrad;
      ctx.fill();
      ctx.strokeStyle = wallOutline;
      ctx.lineWidth = 0.5;
      ctx.stroke();

      // Subtle baseboard — thin darker strip at wall bottom
      ctx.save();
      ctx.globalAlpha = 0.12;
      ctx.beginPath();
      ctx.moveTo(cx - halfW, cy);
      ctx.lineTo(cx, cy - halfH);
      ctx.lineTo(cx, cy - halfH + 3);
      ctx.lineTo(cx - halfW, cy + 3);
      ctx.closePath();
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.restore();
    }

    // --- Right wall (col = 0, along top-right edge) ---
    for (let row = 0; row < room.heightTiles; row++) {
      const worldCol = room.offsetCol;
      const worldRow = room.offsetRow + row;
      const screen = tileToScreen(worldCol, worldRow);
      const cx = screen.x + offsetX;
      const cy = screen.y + offsetY;

      ctx.beginPath();
      ctx.moveTo(cx, cy - halfH);
      ctx.lineTo(cx - halfW, cy);
      ctx.lineTo(cx - halfW, cy - wallHeight);
      ctx.lineTo(cx, cy - halfH - wallHeight);
      ctx.closePath();

      const rightGrad = ctx.createLinearGradient(cx, cy - halfH, cx - halfW, cy);
      rightGrad.addColorStop(0, wallHighlight);
      rightGrad.addColorStop(1, wallColor);
      ctx.fillStyle = rightGrad;
      ctx.fill();
      ctx.strokeStyle = wallOutline;
      ctx.lineWidth = 0.5;
      ctx.stroke();

      // Baseboard on right wall too
      ctx.save();
      ctx.globalAlpha = 0.12;
      ctx.beginPath();
      ctx.moveTo(cx, cy - halfH);
      ctx.lineTo(cx - halfW, cy);
      ctx.lineTo(cx - halfW, cy + 3);
      ctx.lineTo(cx, cy - halfH + 3);
      ctx.closePath();
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.restore();
    }

    // --- Wall top cap ---
    {
      const startScreen = tileToScreen(room.offsetCol, room.offsetRow);
      const endScreen = tileToScreen(room.offsetCol + room.widthTiles, room.offsetRow);

      ctx.beginPath();
      ctx.moveTo(
        startScreen.x + offsetX,
        startScreen.y + offsetY - halfH - wallHeight,
      );
      ctx.lineTo(
        endScreen.x + offsetX,
        endScreen.y + offsetY - halfH - wallHeight,
      );
      ctx.strokeStyle = wallHighlight;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // ── Color Utility Methods ──────────────────────────────────

  private lightenColor(hex: string, amount: number): string {
    return this.adjustColor(hex, amount);
  }

  private darkenColor(hex: string, amount: number): string {
    return this.adjustColor(hex, -amount);
  }

  private adjustColor(hex: string, amount: number): string {
    const num = parseInt(hex.replace('#', ''), 16);
    const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + amount));
    const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amount));
    const b = Math.min(255, Math.max(0, (num & 0xff) + amount));
    return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
  }
}
