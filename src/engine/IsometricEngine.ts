import type { OfficeLayout } from '../types';
import { TileRenderer } from './TileRenderer';
import { FurnitureRenderer } from './FurnitureRenderer';

/**
 * IsometricEngine — Main rendering engine for the isometric office.
 *
 * Manages the Canvas 2D context, runs a game loop with requestAnimationFrame,
 * and uses dirty-flag rendering to avoid unnecessary redraws. Pauses
 * automatically when the browser tab is hidden.
 */
export class IsometricEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private tileRenderer: TileRenderer;
  private furnitureRenderer: FurnitureRenderer;

  private animFrameId: number | null = null;
  private running = false;
  private dirty = true;
  private paused = false;
  private lastTimestamp = 0;

  // Camera state (set externally by React via setCamera)
  private cameraOffsetX = 0;
  private cameraOffsetY = 0;
  private cameraZoom = 1;

  // Visibility change handler reference for cleanup
  private onVisibilityChange: () => void;

  constructor(canvas: HTMLCanvasElement, layout: OfficeLayout) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('IsometricEngine: Failed to get Canvas 2D context');
    }

    this.canvas = canvas;
    this.ctx = ctx;
    this.tileRenderer = new TileRenderer(layout);
    this.furnitureRenderer = new FurnitureRenderer(layout);

    // Bind visibility handler
    this.onVisibilityChange = () => {
      if (document.hidden) {
        this.paused = true;
      } else {
        this.paused = false;
        this.markDirty();
      }
    };
  }

  // ── Public API ─────────────────────────────────────────────

  /** Start the rendering loop. */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.dirty = true;
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.lastTimestamp = performance.now();
    this.loop(this.lastTimestamp);
  }

  /** Stop the rendering loop and clean up. */
  stop(): void {
    this.running = false;
    if (this.animFrameId !== null) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  /** Flag that the scene needs redrawing on the next frame. */
  markDirty(): void {
    this.dirty = true;
  }

  /** Update camera position and zoom. Marks the scene dirty. */
  setCamera(offsetX: number, offsetY: number, zoom: number): void {
    if (
      this.cameraOffsetX !== offsetX ||
      this.cameraOffsetY !== offsetY ||
      this.cameraZoom !== zoom
    ) {
      this.cameraOffsetX = offsetX;
      this.cameraOffsetY = offsetY;
      this.cameraZoom = zoom;
      this.markDirty();
    }
  }

  /** Update the office layout (e.g., when switching layouts). */
  setLayout(layout: OfficeLayout): void {
    this.tileRenderer.setLayout(layout);
    this.furnitureRenderer.setLayout(layout);
    this.markDirty();
  }

  /** Resize the canvas to match its display size. */
  resize(width: number, height: number): void {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = width * dpr;
    this.canvas.height = height * dpr;
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.markDirty();
  }

  // ── Private ────────────────────────────────────────────────

  private loop = (timestamp: number): void => {
    if (!this.running) return;
    this.animFrameId = requestAnimationFrame(this.loop);

    if (this.paused) return;

    const _deltaMs = timestamp - this.lastTimestamp;
    this.lastTimestamp = timestamp;

    // Only redraw when dirty
    if (!this.dirty) return;
    this.dirty = false;

    this.render();
  };

  private render(): void {
    const { ctx, canvas } = this;
    const displayW = canvas.width / (window.devicePixelRatio || 1);
    const displayH = canvas.height / (window.devicePixelRatio || 1);

    // Clear
    ctx.clearRect(0, 0, displayW, displayH);

    // Apply camera transform
    ctx.save();
    ctx.translate(this.cameraOffsetX, this.cameraOffsetY);
    ctx.scale(this.cameraZoom, this.cameraZoom);

    // Center the world in the canvas
    const worldOffsetX = displayW / 2 / this.cameraZoom;
    const worldOffsetY = 80 / this.cameraZoom;

    // Render layers in order: floor → furniture
    this.tileRenderer.render(ctx, worldOffsetX, worldOffsetY);
    this.furnitureRenderer.render(ctx, worldOffsetX, worldOffsetY);

    ctx.restore();
  }
}
