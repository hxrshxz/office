/**
 * LayerCache — Pre-renders static content onto an OffscreenCanvas for fast blitting.
 *
 * Use one instance per static layer (e.g., floor tiles, furniture).
 * Call invalidate() when the layout changes, then build() will re-render
 * on the next frame. draw() blits the cached bitmap onto the main canvas
 * in a single drawImage call — orders of magnitude faster than re-drawing
 * hundreds of individual tiles.
 *
 * Falls back to a regular HTMLCanvasElement when OffscreenCanvas is unavailable.
 */

type CacheCanvas = OffscreenCanvas | HTMLCanvasElement;
type CacheContext = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** Check OffscreenCanvas availability once at module load */
const supportsOffscreen =
  typeof OffscreenCanvas !== 'undefined' &&
  typeof OffscreenCanvas.prototype.getContext === 'function';

function createCacheCanvas(width: number, height: number): CacheCanvas {
  if (supportsOffscreen) {
    return new OffscreenCanvas(width, height);
  }
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function getContext(canvas: CacheCanvas): CacheContext | null {
  return canvas.getContext('2d') as CacheContext | null;
}

export class LayerCache {
  private cache: CacheCanvas | null = null;
  private cacheCtx: CacheContext | null = null;
  private dirty = true;
  private cachedWidth = 0;
  private cachedHeight = 0;

  // ── Public API ──────────────────────────────────────────────

  /** Mark cache as needing rebuild (call when layout changes). */
  invalidate(): void {
    this.dirty = true;
  }

  /**
   * Build/rebuild the cached layer by calling the render function.
   *
   * Only re-renders when dirty or dimensions changed.
   * The renderFn receives a clean context sized to (width, height) —
   * draw the entire layer onto it exactly as you would onto the main canvas.
   */
  build(
    width: number,
    height: number,
    renderFn: (ctx: OffscreenCanvasRenderingContext2D) => void,
  ): void {
    if (!this.dirty && this.cachedWidth === width && this.cachedHeight === height) {
      return; // cache is still valid
    }

    // Create or resize the backing canvas
    if (!this.cache || this.cachedWidth !== width || this.cachedHeight !== height) {
      this.cache = createCacheCanvas(width, height);
      this.cacheCtx = getContext(this.cache);
      this.cachedWidth = width;
      this.cachedHeight = height;
    }

    const ctx = this.cacheCtx;
    if (!ctx) return;

    // Clear and re-render
    ctx.clearRect(0, 0, width, height);

    if (import.meta.env.DEV) {
      console.time('LayerCache.build');
    }

    renderFn(ctx as OffscreenCanvasRenderingContext2D);

    if (import.meta.env.DEV) {
      console.timeEnd('LayerCache.build');
    }

    this.dirty = false;
  }

  /**
   * Draw the cached layer onto the main canvas in a single drawImage call.
   *
   * @param ctx - The main canvas rendering context
   * @param x   - Destination X offset (default 0)
   * @param y   - Destination Y offset (default 0)
   */
  draw(ctx: CanvasRenderingContext2D, x = 0, y = 0): void {
    if (!this.cache) return;
    ctx.drawImage(this.cache as CanvasImageSource, x, y);
  }

  /** Check if cache needs rebuilding. */
  get isDirty(): boolean {
    return this.dirty;
  }

  /** Dispose the backing canvas to free memory. */
  dispose(): void {
    this.cache = null;
    this.cacheCtx = null;
    this.dirty = true;
    this.cachedWidth = 0;
    this.cachedHeight = 0;
  }
}
