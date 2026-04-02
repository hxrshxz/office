import type { OfficeLayout } from '../types';
import { tileToScreen, TILE_WIDTH, TILE_HEIGHT } from './isoMath';

// ── Cached positions for effects ───────────────────────────

interface FurnitureShadowData {
  screenX: number;
  screenY: number;
  radiusX: number;
  radiusY: number;
}

interface ScreenGlowData {
  screenX: number;
  screenY: number;
}

interface WallEdgeData {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  normalX: number;
  normalY: number;
}

// ── EffectsRenderer ────────────────────────────────────────

/**
 * Post-processing and visual effects layer for the isometric office.
 *
 * Renders two passes:
 *  1. `renderGroundEffects()` — AFTER floor tiles, BEFORE furniture:
 *       - Drop shadows under furniture
 *       - Ambient occlusion along wall bases
 *  2. `renderPostProcessing()` — AFTER everything:
 *       - Screen glow on monitors (animated pulse)
 *       - Warm ambient colour grading
 *       - Vignette darkening at viewport edges
 *
 * All effects are deliberately subtle — they enhance, never distract.
 */
export class EffectsRenderer {
  private layout: OfficeLayout | null = null;

  // Pre-computed data (rebuilt on setLayout)
  private furnitureShadows: FurnitureShadowData[] = [];
  private screenGlows: ScreenGlowData[] = [];
  private wallEdges: WallEdgeData[] = [];

  // Animation state
  private time = 0;

  // ── Setup ──────────────────────────────────────────────

  setLayout(layout: OfficeLayout): void {
    this.layout = layout;
    this.cacheLayoutData();
  }

  /**
   * Walk the layout once and pre-compute all screen-space positions
   * that the effects system needs each frame.
   */
  private cacheLayoutData(): void {
    this.furnitureShadows = [];
    this.screenGlows = [];
    this.wallEdges = [];

    if (!this.layout) return;

    for (const room of this.layout.rooms) {
      // ── Furniture shadows & glow sources ───────────────
      for (const item of room.furniture) {
        // Skip architectural types
        if (item.type === 'wall' || item.type === 'door') continue;

        const worldCol = room.offsetCol + item.position.col;
        const worldRow = room.offsetRow + item.position.row;
        const s = tileToScreen(worldCol, worldRow);

        // Shadow ellipse — scale with furniture footprint
        const footprint = Math.max(item.width, item.height);
        this.furnitureShadows.push({
          screenX: s.x,
          screenY: s.y,
          radiusX: (footprint * TILE_WIDTH) / 4 + 4,
          radiusY: (footprint * TILE_HEIGHT) / 4 + 2,
        });

        // Screen glow for monitors
        if (item.type === 'desk' || item.type === 'screen') {
          this.screenGlows.push({
            screenX: s.x,
            screenY: s.y,
          });
        }
      }

      // ── Wall edges for ambient occlusion ───────────────
      // Top-left wall (row = 0): runs from left→right along the top edge
      {
        const startS = tileToScreen(room.offsetCol, room.offsetRow);
        const endS = tileToScreen(
          room.offsetCol + room.widthTiles,
          room.offsetRow,
        );
        this.wallEdges.push({
          x1: startS.x,
          y1: startS.y,
          x2: endS.x,
          y2: endS.y,
          // Normal points inward (down-right for top-left wall)
          normalX: 0.5,
          normalY: 0.5,
        });
      }
      // Left wall (col = 0): runs from top→bottom along the left edge
      {
        const startS = tileToScreen(room.offsetCol, room.offsetRow);
        const endS = tileToScreen(
          room.offsetCol,
          room.offsetRow + room.heightTiles,
        );
        this.wallEdges.push({
          x1: startS.x,
          y1: startS.y,
          x2: endS.x,
          y2: endS.y,
          // Normal points inward (down-left for left wall)
          normalX: -0.5,
          normalY: 0.5,
        });
      }
    }
  }

  // ── Update ─────────────────────────────────────────────

  update(dt: number): void {
    this.time += dt;
  }

  // ── Ground Effects (render AFTER tiles, BEFORE furniture) ──

  /**
   * Renders:
   *  - Semi-transparent drop shadows beneath each furniture piece
   *  - Subtle ambient occlusion darkening along wall bases
   */
  renderGroundEffects(
    ctx: CanvasRenderingContext2D,
    offsetX: number,
    offsetY: number,
  ): void {
    this.drawFurnitureShadows(ctx, offsetX, offsetY);
    this.drawAmbientOcclusion(ctx, offsetX, offsetY);
  }

  // ── Post-Processing (render AFTER everything) ──────────

  /**
   * Renders screen glow on monitors. Must be called while the camera
   * transform is still active (world-space coordinates).
   */
  renderScreenGlow(
    ctx: CanvasRenderingContext2D,
    offsetX: number,
    offsetY: number,
  ): void {
    this.drawScreenGlow(ctx, offsetX, offsetY);
  }

  /**
   * Renders viewport-space post-processing effects on top of everything.
   * Must be called AFTER ctx.restore() (no camera transform).
   *  - Warm ambient colour overlay
   *  - Vignette darkening at viewport edges
   *
   * @param displayW  Viewport width in CSS pixels
   * @param displayH  Viewport height in CSS pixels
   */
  renderPostProcessing(
    ctx: CanvasRenderingContext2D,
    displayW: number,
    displayH: number,
  ): void {
    this.drawWarmOverlay(ctx, displayW, displayH);
    this.drawVignette(ctx, displayW, displayH);
  }

  // ── Drop Shadows ───────────────────────────────────────

  private drawFurnitureShadows(
    ctx: CanvasRenderingContext2D,
    offsetX: number,
    offsetY: number,
  ): void {
    if (this.furnitureShadows.length === 0) return;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';

    // Use blur if the browser supports ctx.filter
    const supportsFilter = typeof ctx.filter !== 'undefined';
    if (supportsFilter) {
      ctx.filter = 'blur(3px)';
    }

    for (const shadow of this.furnitureShadows) {
      const sx = shadow.screenX + offsetX;
      // Offset shadow slightly down-right (light from top-left)
      const sy = shadow.screenY + offsetY + 4;

      ctx.beginPath();
      ctx.ellipse(sx + 2, sy, shadow.radiusX, shadow.radiusY, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (supportsFilter) {
      ctx.filter = 'none';
    }

    ctx.restore();
  }

  // ── Ambient Occlusion ──────────────────────────────────

  private drawAmbientOcclusion(
    ctx: CanvasRenderingContext2D,
    offsetX: number,
    offsetY: number,
  ): void {
    if (this.wallEdges.length === 0) return;

    ctx.save();

    const aoDepth = 18; // px depth of the darkened band

    for (const edge of this.wallEdges) {
      const ex1 = edge.x1 + offsetX;
      const ey1 = edge.y1 + offsetY;
      const ex2 = edge.x2 + offsetX;
      const ey2 = edge.y2 + offsetY;

      // Direction along the wall
      const dx = ex2 - ex1;
      const dy = ey2 - ey1;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1) continue;

      // Perpendicular (inward direction)
      const nx = edge.normalX;
      const ny = edge.normalY;

      // Build a gradient along the inward normal from the wall midpoint
      const midX = (ex1 + ex2) / 2;
      const midY = (ey1 + ey2) / 2;

      const grad = ctx.createLinearGradient(
        midX,
        midY,
        midX + nx * aoDepth,
        midY + ny * aoDepth,
      );
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.08)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      // Draw a quad from the wall edge outward by aoDepth
      ctx.beginPath();
      ctx.moveTo(ex1, ey1);
      ctx.lineTo(ex2, ey2);
      ctx.lineTo(ex2 + nx * aoDepth, ey2 + ny * aoDepth);
      ctx.lineTo(ex1 + nx * aoDepth, ey1 + ny * aoDepth);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }

    ctx.restore();
  }

  // ── Screen Glow ────────────────────────────────────────

  private drawScreenGlow(
    ctx: CanvasRenderingContext2D,
    offsetX: number,
    offsetY: number,
  ): void {
    if (this.screenGlows.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Pulse opacity between 0.15 and 0.35 on a 3s cycle
    const pulse = 0.15 + 0.2 * (0.5 + 0.5 * Math.sin(this.time * ((2 * Math.PI) / 3)));

    for (const glow of this.screenGlows) {
      const sx = glow.screenX + offsetX;
      // Position glow at monitor height (offset upward from tile center)
      const sy = glow.screenY + offsetY - 20;

      const radius = 22;
      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
      grad.addColorStop(0, `rgba(140, 190, 255, ${pulse.toFixed(3)})`);
      grad.addColorStop(0.4, `rgba(100, 160, 255, ${(pulse * 0.5).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(100, 160, 255, 0)');

      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }

    ctx.restore();
  }

  // ── Warm Ambient Overlay ───────────────────────────────

  /**
   * Full-viewport colour grading: a very gentle warm tint via
   * `multiply` composite mode. Gives the scene a warm-lamp feeling
   * without turning it orange.
   */
  private drawWarmOverlay(
    ctx: CanvasRenderingContext2D,
    displayW: number,
    displayH: number,
  ): void {
    ctx.save();

    // Must be drawn in un-transformed viewport space
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const dpr = window.devicePixelRatio || 1;
    ctx.scale(dpr, dpr);

    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = 'rgba(255, 251, 240, 1)'; // very faint warm yellow
    ctx.fillRect(0, 0, displayW, displayH);

    ctx.restore();
  }

  // ── Vignette ───────────────────────────────────────────

  /**
   * Darken viewport edges with a radial gradient.
   * Draws in viewport space (on top of everything, including UI overlay region).
   */
  private drawVignette(
    ctx: CanvasRenderingContext2D,
    displayW: number,
    displayH: number,
  ): void {
    ctx.save();

    // Draw in un-transformed viewport space
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const dpr = window.devicePixelRatio || 1;
    ctx.scale(dpr, dpr);

    const cx = displayW / 2;
    const cy = displayH / 2;
    // Radius: distance from center to corner
    const maxR = Math.sqrt(cx * cx + cy * cy);

    const grad = ctx.createRadialGradient(cx, cy, maxR * 0.45, cx, cy, maxR);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.3)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, displayW, displayH);

    ctx.restore();
  }
}
