import type { FurnitureItem, FurnitureType, OfficeLayout } from '../types';
import { tileToScreen, getTileSortKey, TILE_WIDTH, TILE_HEIGHT } from './isoMath';
import { spriteLoader } from './SpriteLoader';
import { getSpriteAnchor } from './sprites';

interface SortedFurniture {
  item: FurnitureItem;
  worldCol: number;
  worldRow: number;
  sortKey: number;
}

/**
 * Renders furniture items on the isometric canvas.
 *
 * Primary path: draws pre-rendered sprites from the SpriteLoader cache.
 * Fallback path: if a sprite isn't available, falls back to the original
 * inline vector drawing so the scene always renders.
 *
 * Adds drop shadows under each piece and ambient effects (screen glow,
 * coffee steam) for visual polish.
 */
export class FurnitureRenderer {
  private layout: OfficeLayout;
  /** Accumulates time for pulsing glow / steam animations */
  private animTime = 0;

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
  render(
    ctx: CanvasRenderingContext2D,
    offsetX: number,
    offsetY: number,
    deltaTime: number = 0,
  ): void {
    this.animTime += deltaTime;

    const sorted = this.getSortedFurniture();

    for (const entry of sorted) {
      const screen = tileToScreen(entry.worldCol, entry.worldRow);
      const sx = screen.x + offsetX;
      const sy = screen.y + offsetY;

      ctx.save();

      // Drop shadow under every furniture piece
      this.drawDropShadow(ctx, entry.item, sx, sy);

      // Try sprite first, fall back to vector
      if (!this.drawSprite(ctx, entry.item, sx, sy)) {
        this.renderItemFallback(ctx, entry.item, sx, sy);
      }

      // Ambient effects on top
      this.drawAmbientEffects(ctx, entry.item, sx, sy);

      ctx.restore();
    }
  }

  // ── Sorting ────────────────────────────────────────────────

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

  // ── Sprite Rendering ──────────────────────────────────────

  /**
   * Attempt to draw the item using its pre-rendered sprite.
   * Returns true if the sprite was drawn, false if fallback is needed.
   */
  private drawSprite(
    ctx: CanvasRenderingContext2D,
    item: FurnitureItem,
    cx: number,
    cy: number,
  ): boolean {
    if (!spriteLoader.ready) return false;

    const sprite = spriteLoader.getSprite(item.type);
    if (!sprite) return false;

    const anchor = getSpriteAnchor(item.type);

    // Draw with bottom-center anchoring: the sprite's bottom-center aligns
    // with the tile center position (cx, cy)
    ctx.drawImage(
      sprite,
      cx - anchor.w / 2,
      cy - anchor.h + anchor.h * 0.15, // offset slightly up so sprites sit ON the tile
    );

    return true;
  }

  // ── Drop Shadow ────────────────────────────────────────────

  private drawDropShadow(
    ctx: CanvasRenderingContext2D,
    item: FurnitureItem,
    cx: number,
    cy: number,
  ): void {
    // Skip shadow for architectural elements
    if (item.type === 'wall' || item.type === 'door') return;

    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#000';

    // Scale shadow based on furniture footprint
    const sizeMultiplier = Math.max(item.width, 1);
    const rx = 12 * sizeMultiplier;
    const ry = 5 * sizeMultiplier;

    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ── Ambient Effects ────────────────────────────────────────

  private drawAmbientEffects(
    ctx: CanvasRenderingContext2D,
    item: FurnitureItem,
    cx: number,
    cy: number,
  ): void {
    // Screen glow on desks and screens — subtle pulsing blue-white
    if (item.type === 'desk' || item.type === 'screen') {
      this.drawScreenGlow(ctx, cx, cy, item.type === 'desk' ? -22 : -28);
    }

    // Coffee steam near vending machines
    if (item.type === 'vending_machine') {
      this.drawSteamParticles(ctx, cx, cy);
    }
  }

  /**
   * Pulsing screen glow effect — uses animated shadowBlur.
   */
  private drawScreenGlow(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    yOffset: number,
  ): void {
    const pulse = 0.6 + Math.sin(this.animTime * 1.8) * 0.4;
    const glowRadius = 16 + pulse * 6;

    ctx.save();
    ctx.globalAlpha = 0.06 + pulse * 0.04;
    const glow = ctx.createRadialGradient(
      cx, cy + yOffset, 2,
      cx, cy + yOffset, glowRadius,
    );
    glow.addColorStop(0, 'rgba(120,180,255,0.35)');
    glow.addColorStop(0.5, 'rgba(120,180,255,0.1)');
    glow.addColorStop(1, 'rgba(120,180,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy + yOffset, glowRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Tiny rising particles near break-room items — coffee steam effect.
   */
  private drawSteamParticles(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
  ): void {
    ctx.save();
    const particleCount = 4;
    for (let i = 0; i < particleCount; i++) {
      const phase = (this.animTime * 0.8 + i * 1.5) % 3;
      const progress = phase / 3; // 0→1
      const alpha = 0.15 * (1 - progress);
      const px = cx + Math.sin(this.animTime * 1.2 + i * 2) * 4 + 6;
      const py = cy - 10 - progress * 18;
      const r = 1.5 + progress * 2;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ddd';
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ── Fallback Vector Drawing ────────────────────────────────
  // Kept for resilience: if sprites haven't loaded yet or fail,
  // we still render something recognizable.

  private renderItemFallback(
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

    ctx.shadowColor = 'rgba(0, 0, 0, 0.2)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;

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

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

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

    const monX = cx - 4;
    const monY = cy - deskHeight - 18;
    ctx.fillStyle = '#444';
    ctx.fillRect(monX - 1, monY + 12, 3, 6);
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
    ctx.beginPath();
    ctx.roundRect(monX - 6, monY + 1.5, 12, 8, 1);
    ctx.fillStyle = 'rgba(120, 180, 255, 0.35)';
    ctx.fill();
  }

  // ── CHAIR ────────────────────────────────────────────────────

  private drawChair(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    const seatSize = 14;
    const seatHeight = 6;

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

    ctx.beginPath();
    ctx.ellipse(cx, cy - seatHeight, seatSize / 2.5, seatSize / 5, 0, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#3a3a3a';
    ctx.fill();
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  // ── PLANT ────────────────────────────────────────────────────

  private drawPlant(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.15)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;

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

    ctx.strokeStyle = '#999';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - w / 3, cy + standH);
    ctx.lineTo(cx - w / 3, cy + standH + 10);
    ctx.moveTo(cx + w / 3, cy + standH);
    ctx.lineTo(cx + w / 3, cy + standH + 10);
    ctx.stroke();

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

  // ── SCREEN ──────────────────────────────────────────────────

  private drawScreen(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    ctx.fillStyle = '#555';
    ctx.fillRect(cx - 2, cy - 4, 4, 10);
    ctx.beginPath();
    ctx.ellipse(cx, cy + 6, 8, 3, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#444';
    ctx.fill();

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

  private drawVendingMachine(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    const machW = 20;
    const machH = 34;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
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

    const winGrad = ctx.createLinearGradient(cx, cy - machH + 3, cx, cy - machH / 2);
    winGrad.addColorStop(0, '#1a3a5c');
    winGrad.addColorStop(1, '#2a5a8c');
    ctx.beginPath();
    ctx.roundRect(cx - machW / 2 + 2, cy - machH + 3, machW - 4, machH / 2, 1);
    ctx.fillStyle = winGrad;
    ctx.fill();

    const dotColors = ['#ff4444', '#44ff44', '#4488ff', '#ffaa00'];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        ctx.beginPath();
        ctx.arc(cx - 5 + col * 5, cy - machH + 7 + row * 5, 1.5, 0, Math.PI * 2);
        ctx.fillStyle = dotColors[(row + col) % dotColors.length];
        ctx.fill();
      }
    }

    ctx.fillStyle = '#333';
    ctx.fillRect(cx + machW / 2 - 5, cy - machH / 3, 2, 5);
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

  private drawLamp(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    ctx.beginPath();
    ctx.ellipse(cx, cy + 6, 6, 2.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#555';
    ctx.fill();

    ctx.strokeStyle = '#666';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 6);
    ctx.lineTo(cx, cy - 18);
    ctx.stroke();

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
