import type { FurnitureItem, FurnitureType, Room, OfficeLayout } from '../types';
import { tileToScreen, getTileSortKey, TILE_WIDTH, TILE_HEIGHT } from './isoMath';

interface SortedFurniture {
  item: FurnitureItem;
  worldCol: number;
  worldRow: number;
  sortKey: number;
}

/**
 * Renders furniture items as illustrated vector shapes on the isometric canvas.
 * Each furniture type has a dedicated drawing method that uses Canvas 2D paths,
 * gradients, and shadows for a clean illustrated art style.
 */
export class FurnitureRenderer {
  private layout: OfficeLayout;

  constructor(layout: OfficeLayout) {
    this.layout = layout;
  }

  setLayout(layout: OfficeLayout): void {
    this.layout = layout;
  }

  /**
   * Collect all furniture from all rooms, compute world coords,
   * Z-sort by (row + col), then render in order.
   */
  render(ctx: CanvasRenderingContext2D, offsetX: number, offsetY: number): void {
    const sorted = this.getSortedFurniture();

    for (const entry of sorted) {
      const screen = tileToScreen(entry.worldCol, entry.worldRow);
      const sx = screen.x + offsetX;
      const sy = screen.y + offsetY;

      ctx.save();
      this.renderItem(ctx, entry.item, sx, sy);
      ctx.restore();
    }
  }

  private getSortedFurniture(): SortedFurniture[] {
    const items: SortedFurniture[] = [];

    for (const room of this.layout.rooms) {
      for (const item of room.furniture) {
        const worldCol = room.offsetCol + item.position.col;
        const worldRow = room.offsetRow + item.position.row;
        items.push({
          item,
          worldCol,
          worldRow,
          sortKey: getTileSortKey(worldCol, worldRow),
        });
      }
    }

    items.sort((a, b) => a.sortKey - b.sortKey);
    return items;
  }

  private renderItem(
    ctx: CanvasRenderingContext2D,
    item: FurnitureItem,
    cx: number,
    cy: number,
  ): void {
    const drawFn = this.drawFunctions[item.type];
    if (drawFn) {
      drawFn(ctx, cx, cy, item);
    }
  }

  // ── Drawing Functions by Furniture Type ──────────────────────

  private drawFunctions: Record<
    FurnitureType,
    (ctx: CanvasRenderingContext2D, cx: number, cy: number, item: FurnitureItem) => void
  > = {
    desk: (ctx, cx, cy, item) => this.drawDesk(ctx, cx, cy, item),
    chair: (ctx, cx, cy) => this.drawChair(ctx, cx, cy),
    plant: (ctx, cx, cy) => this.drawPlant(ctx, cx, cy),
    whiteboard: (ctx, cx, cy, item) => this.drawWhiteboard(ctx, cx, cy, item),
    screen: (ctx, cx, cy) => this.drawScreen(ctx, cx, cy),
    bookshelf: (ctx, cx, cy, item) => this.drawBookshelf(ctx, cx, cy, item),
    vending_machine: (ctx, cx, cy) => this.drawVendingMachine(ctx, cx, cy),
    couch: (ctx, cx, cy, item) => this.drawCouch(ctx, cx, cy, item),
    table: (ctx, cx, cy, item) => this.drawTable(ctx, cx, cy, item),
    lamp: (ctx, cx, cy) => this.drawLamp(ctx, cx, cy),
    wall: () => { /* walls handled by TileRenderer */ },
    door: () => { /* doors are architectural, not furniture objects */ },
  };

  // ── DESK ─────────────────────────────────────────────────────
  // Flat surface with a monitor shape on top

  private drawDesk(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    item: FurnitureItem,
  ): void {
    const w = item.width * TILE_WIDTH;
    const h = TILE_HEIGHT;
    const deskHeight = 10;
    const halfW = w / 2;
    const halfH = h / 2;

    // Desk shadow
    ctx.shadowColor = 'rgba(0, 0, 0, 0.2)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;

    // Desktop surface (isometric parallelogram for multi-tile width)
    const topGrad = ctx.createLinearGradient(cx, cy - halfH - deskHeight, cx, cy + halfH);
    topGrad.addColorStop(0, '#c4956a');
    topGrad.addColorStop(1, '#a87d56');
    ctx.beginPath();
    ctx.moveTo(cx, cy - halfH - deskHeight);
    ctx.lineTo(cx + halfW, cy - deskHeight);
    ctx.lineTo(cx, cy + halfH - deskHeight);
    ctx.lineTo(cx - halfW, cy - deskHeight);
    ctx.closePath();
    ctx.fillStyle = topGrad;
    ctx.fill();
    ctx.strokeStyle = '#8b6b47';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Reset shadow
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Front face of desk
    const frontGrad = ctx.createLinearGradient(cx, cy - deskHeight, cx, cy + halfH);
    frontGrad.addColorStop(0, '#a87d56');
    frontGrad.addColorStop(1, '#8b6b47');
    ctx.beginPath();
    ctx.moveTo(cx, cy + halfH - deskHeight);
    ctx.lineTo(cx + halfW, cy - deskHeight);
    ctx.lineTo(cx + halfW, cy);
    ctx.lineTo(cx, cy + halfH);
    ctx.closePath();
    ctx.fillStyle = frontGrad;
    ctx.fill();
    ctx.strokeStyle = '#7a5c3a';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // Left face of desk
    ctx.beginPath();
    ctx.moveTo(cx - halfW, cy - deskHeight);
    ctx.lineTo(cx, cy + halfH - deskHeight);
    ctx.lineTo(cx, cy + halfH);
    ctx.lineTo(cx - halfW, cy);
    ctx.closePath();
    ctx.fillStyle = '#96704c';
    ctx.fill();
    ctx.strokeStyle = '#7a5c3a';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // Monitor on desk
    const monX = cx - 4;
    const monY = cy - deskHeight - 18;
    // Monitor stand
    ctx.fillStyle = '#444';
    ctx.fillRect(monX - 1, monY + 12, 3, 6);
    // Monitor screen
    const screenGrad = ctx.createLinearGradient(monX - 8, monY, monX + 8, monY + 12);
    screenGrad.addColorStop(0, '#3a3a5a');
    screenGrad.addColorStop(0.5, '#5a5a8a');
    screenGrad.addColorStop(1, '#3a3a5a');
    ctx.beginPath();
    ctx.roundRect(monX - 8, monY, 16, 12, 1.5);
    ctx.fillStyle = screenGrad;
    ctx.fill();
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // Screen glow
    ctx.beginPath();
    ctx.roundRect(monX - 6, monY + 1.5, 12, 8, 1);
    ctx.fillStyle = 'rgba(120, 180, 255, 0.35)';
    ctx.fill();
  }

  // ── CHAIR ────────────────────────────────────────────────────

  private drawChair(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
  ): void {
    const seatSize = 14;
    const seatHeight = 6;

    // Chair legs (small lines)
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy + 3);
    ctx.lineTo(cx - 5, cy + 8);
    ctx.moveTo(cx + 5, cy + 3);
    ctx.lineTo(cx + 5, cy + 8);
    ctx.moveTo(cx, cy + 5);
    ctx.lineTo(cx, cy + 10);
    ctx.stroke();

    // Seat cushion (rounded iso shape)
    const cushGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, seatSize);
    cushGrad.addColorStop(0, '#4a4a4a');
    cushGrad.addColorStop(1, '#2d2d2d');
    ctx.beginPath();
    ctx.ellipse(cx, cy, seatSize / 2, seatSize / 3, 0, 0, Math.PI * 2);
    ctx.fillStyle = cushGrad;
    ctx.fill();
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 0.6;
    ctx.stroke();

    // Backrest (small arc behind seat)
    ctx.beginPath();
    ctx.ellipse(cx, cy - seatHeight, seatSize / 2.5, seatSize / 5, 0, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#3a3a3a';
    ctx.fill();
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  // ── PLANT ────────────────────────────────────────────────────
  // Green oval/triangle foliage on a terracotta pot

  private drawPlant(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
  ): void {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.15)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;

    // Pot
    const potGrad = ctx.createLinearGradient(cx - 6, cy, cx + 6, cy + 12);
    potGrad.addColorStop(0, '#c4713b');
    potGrad.addColorStop(1, '#a85a2a');
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy);
    ctx.lineTo(cx + 7, cy);
    ctx.lineTo(cx + 5, cy + 11);
    ctx.lineTo(cx - 5, cy + 11);
    ctx.closePath();
    ctx.fillStyle = potGrad;
    ctx.fill();
    ctx.strokeStyle = '#8a4a20';
    ctx.lineWidth = 0.6;
    ctx.stroke();

    // Pot rim
    ctx.beginPath();
    ctx.ellipse(cx, cy, 8, 3, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#d4814b';
    ctx.fill();
    ctx.strokeStyle = '#a85a2a';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Foliage — layered ovals for a bushy look
    const leafColors = ['#2d8a4e', '#3ba55d', '#4cc06c', '#3ba55d'];
    const positions = [
      { dx: 0, dy: -16, rx: 11, ry: 9 },
      { dx: -5, dy: -10, rx: 8, ry: 7 },
      { dx: 5, dy: -12, rx: 8, ry: 7 },
      { dx: 0, dy: -8, rx: 7, ry: 5 },
    ];

    for (let i = 0; i < positions.length; i++) {
      const p = positions[i];
      const leafGrad = ctx.createRadialGradient(
        cx + p.dx, cy + p.dy, 0,
        cx + p.dx, cy + p.dy, p.rx,
      );
      leafGrad.addColorStop(0, leafColors[i]);
      leafGrad.addColorStop(1, this.darkenColor(leafColors[i], 20));
      ctx.beginPath();
      ctx.ellipse(cx + p.dx, cy + p.dy, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = leafGrad;
      ctx.fill();
    }
  }

  // ── WHITEBOARD ───────────────────────────────────────────────

  private drawWhiteboard(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    item: FurnitureItem,
  ): void {
    const w = item.width * 22;
    const boardH = 24;
    const standH = 8;

    // Stand legs
    ctx.strokeStyle = '#999';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - w / 3, cy + standH);
    ctx.lineTo(cx - w / 3, cy + standH + 10);
    ctx.moveTo(cx + w / 3, cy + standH);
    ctx.lineTo(cx + w / 3, cy + standH + 10);
    ctx.stroke();

    // Board frame
    ctx.shadowColor = 'rgba(0, 0, 0, 0.15)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 2;

    ctx.beginPath();
    ctx.roundRect(cx - w / 2 - 2, cy - boardH + 2, w + 4, boardH + 4, 2);
    ctx.fillStyle = '#888';
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // White surface
    const boardGrad = ctx.createLinearGradient(cx, cy - boardH, cx, cy);
    boardGrad.addColorStop(0, '#ffffff');
    boardGrad.addColorStop(1, '#f0f0f0');
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, cy - boardH + 4, w, boardH, 1);
    ctx.fillStyle = boardGrad;
    ctx.fill();
    ctx.strokeStyle = '#bbb';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // Scribble marks
    ctx.strokeStyle = 'rgba(50, 50, 200, 0.3)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(cx - w / 3, cy - boardH + 10);
    ctx.lineTo(cx + w / 4, cy - boardH + 10);
    ctx.moveTo(cx - w / 3, cy - boardH + 14);
    ctx.lineTo(cx + w / 5, cy - boardH + 14);
    ctx.moveTo(cx - w / 3, cy - boardH + 18);
    ctx.lineTo(cx, cy - boardH + 18);
    ctx.stroke();
  }

  // ── SCREEN (standalone monitor) ──────────────────────────────

  private drawScreen(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
  ): void {
    // Stand
    ctx.fillStyle = '#555';
    ctx.fillRect(cx - 2, cy - 4, 4, 10);

    // Base
    ctx.beginPath();
    ctx.ellipse(cx, cy + 6, 8, 3, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#444';
    ctx.fill();

    // Screen
    ctx.shadowColor = 'rgba(0, 0, 0, 0.2)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;

    const screenGrad = ctx.createLinearGradient(cx - 12, cy - 20, cx + 12, cy - 4);
    screenGrad.addColorStop(0, '#2a2a4a');
    screenGrad.addColorStop(0.5, '#3a3a6a');
    screenGrad.addColorStop(1, '#2a2a4a');
    ctx.beginPath();
    ctx.roundRect(cx - 12, cy - 20, 24, 16, 2);
    ctx.fillStyle = screenGrad;
    ctx.fill();
    ctx.strokeStyle = '#1a1a2a';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Screen glow
    ctx.beginPath();
    ctx.roundRect(cx - 10, cy - 18, 20, 12, 1);
    ctx.fillStyle = 'rgba(100, 160, 255, 0.25)';
    ctx.fill();
  }

  // ── BOOKSHELF ────────────────────────────────────────────────

  private drawBookshelf(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    item: FurnitureItem,
  ): void {
    const w = item.width * 18;
    const shelfH = 28;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.2)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 2;

    // Main body
    const bodyGrad = ctx.createLinearGradient(cx - w / 2, cy - shelfH, cx + w / 2, cy);
    bodyGrad.addColorStop(0, '#8b6b47');
    bodyGrad.addColorStop(1, '#6b4f33');
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, cy - shelfH, w, shelfH + 4, 1.5);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.strokeStyle = '#5a3e26';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Shelf dividers (horizontal lines)
    ctx.strokeStyle = '#5a3e26';
    ctx.lineWidth = 0.8;
    const shelves = 3;
    for (let i = 1; i <= shelves; i++) {
      const y = cy - shelfH + (i * (shelfH / (shelves + 1)));
      ctx.beginPath();
      ctx.moveTo(cx - w / 2 + 2, y);
      ctx.lineTo(cx + w / 2 - 2, y);
      ctx.stroke();
    }

    // Books on shelves (colored rectangles)
    const bookColors = ['#c04040', '#4060b0', '#40a050', '#d0a030', '#8050a0', '#d06030'];
    let colorIdx = 0;
    for (let i = 0; i <= shelves; i++) {
      const shelfTop = cy - shelfH + (i * (shelfH / (shelves + 1))) + 1;
      const shelfBottom = cy - shelfH + ((i + 1) * (shelfH / (shelves + 1))) - 1;
      const bookH = shelfBottom - shelfTop;
      let bx = cx - w / 2 + 3;
      while (bx < cx + w / 2 - 5) {
        const bw = 3 + Math.random() * 3;
        ctx.fillStyle = bookColors[colorIdx % bookColors.length];
        ctx.fillRect(bx, shelfTop, bw, bookH);
        bx += bw + 1;
        colorIdx++;
      }
    }
  }

  // ── VENDING MACHINE ──────────────────────────────────────────

  private drawVendingMachine(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
  ): void {
    const machW = 20;
    const machH = 34;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;

    // Main body
    const bodyGrad = ctx.createLinearGradient(cx - machW / 2, cy - machH, cx + machW / 2, cy);
    bodyGrad.addColorStop(0, '#e8e8e8');
    bodyGrad.addColorStop(1, '#c8c8c8');
    ctx.beginPath();
    ctx.roundRect(cx - machW / 2, cy - machH, machW, machH + 4, 2);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.strokeStyle = '#999';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Display window (upper section with colored items)
    const winGrad = ctx.createLinearGradient(cx, cy - machH + 3, cx, cy - machH / 2);
    winGrad.addColorStop(0, '#1a3a5c');
    winGrad.addColorStop(1, '#2a5a8c');
    ctx.beginPath();
    ctx.roundRect(cx - machW / 2 + 2, cy - machH + 3, machW - 4, machH / 2, 1);
    ctx.fillStyle = winGrad;
    ctx.fill();

    // Product rows (small colored dots)
    const dotColors = ['#ff4444', '#44ff44', '#4488ff', '#ffaa00'];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        ctx.beginPath();
        ctx.arc(
          cx - 5 + col * 5,
          cy - machH + 7 + row * 5,
          1.5,
          0,
          Math.PI * 2,
        );
        ctx.fillStyle = dotColors[(row + col) % dotColors.length];
        ctx.fill();
      }
    }

    // Coin slot
    ctx.fillStyle = '#333';
    ctx.fillRect(cx + machW / 2 - 5, cy - machH / 3, 2, 5);

    // Dispenser slot at bottom
    ctx.beginPath();
    ctx.roundRect(cx - machW / 2 + 3, cy - 6, machW - 6, 5, 1);
    ctx.fillStyle = '#222';
    ctx.fill();
  }

  // ── COUCH ────────────────────────────────────────────────────

  private drawCouch(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    item: FurnitureItem,
  ): void {
    const couchW = item.width * 22;
    const couchH = 14;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.2)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 2;

    // Back rest
    const backGrad = ctx.createLinearGradient(cx, cy - couchH - 6, cx, cy - 2);
    backGrad.addColorStop(0, '#5a6a8a');
    backGrad.addColorStop(1, '#4a5a7a');
    ctx.beginPath();
    ctx.roundRect(cx - couchW / 2, cy - couchH - 6, couchW, couchH, 3);
    ctx.fillStyle = backGrad;
    ctx.fill();
    ctx.strokeStyle = '#3a4a6a';
    ctx.lineWidth = 0.6;
    ctx.stroke();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Seat cushion
    const seatGrad = ctx.createLinearGradient(cx, cy - 6, cx, cy + 4);
    seatGrad.addColorStop(0, '#6a7a9a');
    seatGrad.addColorStop(1, '#5a6a8a');
    ctx.beginPath();
    ctx.roundRect(cx - couchW / 2 + 1, cy - 5, couchW - 2, couchH / 2 + 4, 2);
    ctx.fillStyle = seatGrad;
    ctx.fill();
    ctx.strokeStyle = '#4a5a7a';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // Armrests
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.roundRect(
        cx + side * (couchW / 2 - 2) - 3,
        cy - couchH - 2,
        6,
        couchH + 2,
        2,
      );
      ctx.fillStyle = '#4a5a7a';
      ctx.fill();
    }

    // Cushion seam lines
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.1)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5);
    ctx.lineTo(cx, cy + 2);
    ctx.stroke();
  }

  // ── TABLE ────────────────────────────────────────────────────

  private drawTable(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    item: FurnitureItem,
  ): void {
    const tableW = item.width * TILE_WIDTH;
    const halfW = tableW / 2;
    const halfH = TILE_HEIGHT / 2;
    const tableHeight = 8;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.15)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;

    // Table top (isometric diamond)
    const topGrad = ctx.createLinearGradient(cx, cy - halfH - tableHeight, cx, cy + halfH - tableHeight);
    topGrad.addColorStop(0, '#d4c4a8');
    topGrad.addColorStop(1, '#c0b090');
    ctx.beginPath();
    ctx.moveTo(cx, cy - halfH - tableHeight);
    ctx.lineTo(cx + halfW, cy - tableHeight);
    ctx.lineTo(cx, cy + halfH - tableHeight);
    ctx.lineTo(cx - halfW, cy - tableHeight);
    ctx.closePath();
    ctx.fillStyle = topGrad;
    ctx.fill();
    ctx.strokeStyle = '#a09070';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Front face
    ctx.beginPath();
    ctx.moveTo(cx, cy + halfH - tableHeight);
    ctx.lineTo(cx + halfW, cy - tableHeight);
    ctx.lineTo(cx + halfW, cy);
    ctx.lineTo(cx, cy + halfH);
    ctx.closePath();
    ctx.fillStyle = '#b0a080';
    ctx.fill();
    ctx.strokeStyle = '#a09070';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // Left face
    ctx.beginPath();
    ctx.moveTo(cx - halfW, cy - tableHeight);
    ctx.lineTo(cx, cy + halfH - tableHeight);
    ctx.lineTo(cx, cy + halfH);
    ctx.lineTo(cx - halfW, cy);
    ctx.closePath();
    ctx.fillStyle = '#a09878';
    ctx.fill();
    ctx.strokeStyle = '#a09070';
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  // ── LAMP ─────────────────────────────────────────────────────

  private drawLamp(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
  ): void {
    // Base
    ctx.beginPath();
    ctx.ellipse(cx, cy + 6, 6, 2.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#555';
    ctx.fill();

    // Pole
    ctx.strokeStyle = '#666';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 6);
    ctx.lineTo(cx, cy - 18);
    ctx.stroke();

    // Lamp shade
    const shadeGrad = ctx.createRadialGradient(cx, cy - 20, 0, cx, cy - 20, 10);
    shadeGrad.addColorStop(0, '#fff8e0');
    shadeGrad.addColorStop(1, '#e8d8a0');
    ctx.beginPath();
    ctx.moveTo(cx - 9, cy - 16);
    ctx.lineTo(cx + 9, cy - 16);
    ctx.lineTo(cx + 6, cy - 24);
    ctx.lineTo(cx - 6, cy - 24);
    ctx.closePath();
    ctx.fillStyle = shadeGrad;
    ctx.fill();
    ctx.strokeStyle = '#c8b888';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // Light glow
    const glowGrad = ctx.createRadialGradient(cx, cy - 12, 0, cx, cy - 12, 14);
    glowGrad.addColorStop(0, 'rgba(255, 248, 200, 0.2)');
    glowGrad.addColorStop(1, 'rgba(255, 248, 200, 0)');
    ctx.beginPath();
    ctx.arc(cx, cy - 12, 14, 0, Math.PI * 2);
    ctx.fillStyle = glowGrad;
    ctx.fill();
  }

  // ── Color Utility ────────────────────────────────────────────

  private darkenColor(hex: string, amount: number): string {
    const num = parseInt(hex.replace('#', ''), 16);
    const r = Math.max(0, ((num >> 16) & 0xff) - amount);
    const g = Math.max(0, ((num >> 8) & 0xff) - amount);
    const b = Math.max(0, (num & 0xff) - amount);
    return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
  }
}
