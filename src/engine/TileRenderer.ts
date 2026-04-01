import type { OfficeLayout, Room } from '../types';
import { tileToScreen, drawIsoDiamond, TILE_WIDTH, TILE_HEIGHT } from './isoMath';

/**
 * Renders isometric floor tiles and walls for each room in the office layout.
 * Uses Canvas 2D with gradients and subtle styling for an illustrated vector look.
 */
export class TileRenderer {
  private layout: OfficeLayout;

  constructor(layout: OfficeLayout) {
    this.layout = layout;
  }

  setLayout(layout: OfficeLayout): void {
    this.layout = layout;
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

  /**
   * Draw the floor tiles for a single room.
   * Each tile gets a subtle gradient to create a polished-floor look.
   */
  private renderRoomFloor(
    ctx: CanvasRenderingContext2D,
    room: Room,
    offsetX: number,
    offsetY: number,
  ): void {
    const baseColor = room.floorColor;
    const highlightColor = this.lightenColor(baseColor, 15);
    const shadowColor = this.darkenColor(baseColor, 10);

    for (let row = 0; row < room.heightTiles; row++) {
      for (let col = 0; col < room.widthTiles; col++) {
        const worldCol = room.offsetCol + col;
        const worldRow = room.offsetRow + row;
        const screen = tileToScreen(worldCol, worldRow);
        const cx = screen.x + offsetX;
        const cy = screen.y + offsetY;

        // Draw tile diamond with gradient fill
        drawIsoDiamond(ctx, cx, cy);

        const grad = ctx.createLinearGradient(
          cx,
          cy - TILE_HEIGHT / 2,
          cx,
          cy + TILE_HEIGHT / 2,
        );
        grad.addColorStop(0, highlightColor);
        grad.addColorStop(1, baseColor);
        ctx.fillStyle = grad;
        ctx.fill();

        // Tile border for grid visibility
        ctx.strokeStyle = shadowColor;
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }
    }
  }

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
    const wallHeight = 20; // pixels of wall extrusion
    const wallColor = room.wallColor;
    const wallHighlight = this.lightenColor(wallColor, 20);
    const wallShadow = this.darkenColor(wallColor, 15);

    // --- Left wall (row = 0, along top-left edge) ---
    for (let col = 0; col < room.widthTiles; col++) {
      const worldCol = room.offsetCol + col;
      const worldRow = room.offsetRow;
      const screen = tileToScreen(worldCol, worldRow);
      const cx = screen.x + offsetX;
      const cy = screen.y + offsetY;

      const halfW = TILE_WIDTH / 2;
      const halfH = TILE_HEIGHT / 2;

      // Left wall face (from top diamond vertex to left vertex)
      ctx.beginPath();
      ctx.moveTo(cx - halfW, cy);                   // left of diamond
      ctx.lineTo(cx, cy - halfH);                    // top of diamond
      ctx.lineTo(cx, cy - halfH - wallHeight);       // top extruded
      ctx.lineTo(cx - halfW, cy - wallHeight);       // left extruded
      ctx.closePath();

      const leftGrad = ctx.createLinearGradient(cx - halfW, cy, cx, cy - halfH);
      leftGrad.addColorStop(0, wallShadow);
      leftGrad.addColorStop(1, wallColor);
      ctx.fillStyle = leftGrad;
      ctx.fill();
      ctx.strokeStyle = this.darkenColor(wallColor, 25);
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }

    // --- Right wall (col = 0, along top-right edge) ---
    for (let row = 0; row < room.heightTiles; row++) {
      const worldCol = room.offsetCol;
      const worldRow = room.offsetRow + row;
      const screen = tileToScreen(worldCol, worldRow);
      const cx = screen.x + offsetX;
      const cy = screen.y + offsetY;

      const halfW = TILE_WIDTH / 2;
      const halfH = TILE_HEIGHT / 2;

      // Right wall face (from top diamond vertex to right vertex — but this is the left edge of the room)
      ctx.beginPath();
      ctx.moveTo(cx, cy - halfH);                    // top of diamond
      ctx.lineTo(cx - halfW, cy);                    // left of diamond
      ctx.lineTo(cx - halfW, cy - wallHeight);       // left extruded
      ctx.lineTo(cx, cy - halfH - wallHeight);       // top extruded
      ctx.closePath();

      const rightGrad = ctx.createLinearGradient(cx, cy - halfH, cx - halfW, cy);
      rightGrad.addColorStop(0, wallHighlight);
      rightGrad.addColorStop(1, wallColor);
      ctx.fillStyle = rightGrad;
      ctx.fill();
      ctx.strokeStyle = this.darkenColor(wallColor, 25);
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }

    // --- Wall top cap (a thin line along the very top edge) ---
    // Top-left corner to top-right corner (along row=0)
    {
      const startScreen = tileToScreen(room.offsetCol, room.offsetRow);
      const endScreen = tileToScreen(room.offsetCol + room.widthTiles, room.offsetRow);

      ctx.beginPath();
      ctx.moveTo(startScreen.x + offsetX, startScreen.y + offsetY - TILE_HEIGHT / 2 - wallHeight);
      ctx.lineTo(endScreen.x + offsetX, endScreen.y + offsetY - TILE_HEIGHT / 2 - wallHeight);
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
