/**
 * SpriteLoader — Loads, caches, and manages sprite images for the isometric engine.
 *
 * Supports loading from URLs (PNG/SVG) or directly caching HTMLCanvasElement /
 * HTMLImageElement objects produced by the procedural sprite generator.
 * Provides a graceful fallback: callers can check `getSprite()` and fall back
 * to vector drawing when a sprite is unavailable.
 */

type SpriteSource = HTMLImageElement | HTMLCanvasElement;

export class SpriteLoader {
  private cache: Map<string, SpriteSource> = new Map();
  private loading: Map<string, Promise<SpriteSource>> = new Map();
  private failed: Set<string> = new Set();
  private _ready = false;

  /** True once `preloadAll` (or `preloadCanvasSprites`) has resolved. */
  get ready(): boolean {
    return this._ready;
  }

  /**
   * Load a single sprite image from a URL.
   * Returns a cached version if already loaded.
   */
  loadSprite(key: string, url: string): Promise<HTMLImageElement> {
    // Already cached
    const cached = this.cache.get(key);
    if (cached instanceof HTMLImageElement) return Promise.resolve(cached);

    // Already in-flight
    const inflight = this.loading.get(key);
    if (inflight) return inflight as Promise<HTMLImageElement>;

    const promise = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        this.cache.set(key, img);
        this.loading.delete(key);
        resolve(img);
      };
      img.onerror = () => {
        this.failed.add(key);
        this.loading.delete(key);
        reject(new Error(`SpriteLoader: failed to load "${key}" from ${url}`));
      };
      img.src = url;
    });

    this.loading.set(key, promise);
    return promise;
  }

  /**
   * Retrieve a cached sprite by key. Returns null if not loaded or failed.
   */
  getSprite(key: string): SpriteSource | null {
    return this.cache.get(key) ?? null;
  }

  /**
   * Returns true if the given sprite key failed to load.
   */
  hasFailed(key: string): boolean {
    return this.failed.has(key);
  }

  /**
   * Preload a batch of URL-based sprites.
   * Failures are caught and logged — they don't reject the overall promise.
   */
  async preloadAll(sprites: Record<string, string>): Promise<void> {
    const entries = Object.entries(sprites);
    const results = await Promise.allSettled(
      entries.map(([key, url]) => this.loadSprite(key, url)),
    );

    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      if (result.status === 'rejected') {
        console.warn(`SpriteLoader: skipping "${entries[i][0]}" — ${result.reason}`);
      }
    }

    this._ready = true;
  }

  /**
   * Directly cache pre-rendered canvas sprites (from the procedural generator).
   * This is the primary path used when we don't have external image assets.
   */
  preloadCanvasSprites(sprites: Record<string, HTMLCanvasElement>): void {
    for (const [key, canvas] of Object.entries(sprites)) {
      this.cache.set(key, canvas);
    }
    this._ready = true;
  }

  /**
   * Clear the entire cache and reset state.
   */
  clear(): void {
    this.cache.clear();
    this.loading.clear();
    this.failed.clear();
    this._ready = false;
  }
}

/** Singleton sprite loader instance shared across the engine. */
export const spriteLoader = new SpriteLoader();
