import type { OfficeLayout } from '../types';
import { TileRenderer } from './TileRenderer';
import { FurnitureRenderer } from './FurnitureRenderer';
import { EffectsRenderer } from './EffectsRenderer';
import { ParticleSystem } from './ParticleSystem';
import { CharacterManager } from '../characters/CharacterManager';
import { spriteLoader } from './SpriteLoader';
import { generatePlaceholderSprites } from './sprites';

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
  private effectsRenderer: EffectsRenderer;
  private particleSystem: ParticleSystem;
  private characterManager: CharacterManager;

  private animFrameId: number | null = null;
  private running = false;
  private dirty = true;
  private paused = false;
  private lastTimestamp = 0;
  private lastDeltaSec = 0;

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
    this.effectsRenderer = new EffectsRenderer();
    this.effectsRenderer.setLayout(layout);
    this.particleSystem = new ParticleSystem();
    this.particleSystem.setLayout(layout);
    this.characterManager = new CharacterManager();
    this.characterManager.setLayout(layout);

    // Initialize pre-rendered sprites (synchronous — no network needed)
    if (!spriteLoader.ready) {
      spriteLoader.preloadCanvasSprites(generatePlaceholderSprites());
    }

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
    this.characterManager.destroy();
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
    this.effectsRenderer.setLayout(layout);
    this.particleSystem.setLayout(layout);
    this.characterManager.setLayout(layout);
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

    const deltaMs = timestamp - this.lastTimestamp;
    this.lastTimestamp = timestamp;

    // Clamp delta to 100ms max to avoid teleporting after tab resume
    const deltaSec = Math.min(deltaMs / 1000, 0.1);
    this.lastDeltaSec = deltaSec;

    // Update character animations every frame
    this.characterManager.update(deltaSec);

    // Update visual effects and particles
    this.effectsRenderer.update(deltaSec);
    this.particleSystem.update(deltaSec);

    // Always redraw (characters animate continuously)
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

    // Render layers in order:
    //  1. Floor tiles
    //  2. Ground effects (drop shadows + ambient occlusion)
    //  3. Furniture
    //  4. Characters (handled by CharacterManager)
    //  5. Screen glow on monitors (world-space, composited via 'screen' blend)
    //  6. Particles (dust, steam, sparkles)
    this.tileRenderer.render(ctx, worldOffsetX, worldOffsetY);
    this.effectsRenderer.renderGroundEffects(ctx, worldOffsetX, worldOffsetY);
    this.furnitureRenderer.render(ctx, worldOffsetX, worldOffsetY, this.lastDeltaSec);
    this.characterManager.draw(ctx, worldOffsetX, worldOffsetY, 1);
    this.effectsRenderer.renderScreenGlow(ctx, worldOffsetX, worldOffsetY);
    this.particleSystem.draw(ctx, worldOffsetX, worldOffsetY);

    ctx.restore();

    // 7. Viewport-space post-processing (warm overlay + vignette)
    this.effectsRenderer.renderPostProcessing(ctx, displayW, displayH);
  }
}
