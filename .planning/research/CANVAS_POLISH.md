# Canvas 2D Polish: Libraries, Techniques & Effects

> Research on making Canvas 2D rendering look polished and professional without WebGL.

---

## 1. Library Catalog

### Canvas Frameworks (Full Scene Graph)

| Library | npm | Size (min+gz) | Weekly Downloads | What It Does |
|---------|-----|---------------|-----------------|--------------|
| **Konva.js** | `konva` | ~65KB | ~450K | Full 2D canvas framework with object model, events, drag/drop, layering, built-in filters (blur, brighten, contrast, HSL, noise, pixelate). Best for interactive apps. |
| **Fabric.js** | `fabric` | ~100KB | ~300K | Object model on HTML5 canvas, SVG import/export, image filters, text editing. Best for design tools. |
| **PixiJS** | `pixi.js` | ~130KB | ~200K | Primarily WebGL but has Canvas 2D fallback. Sprite batching, filters, blend modes. Overkill for pure Canvas 2D. |

### Particle Systems

| Library | npm | Size (min+gz) | What It Does |
|---------|-----|---------------|--------------|
| **tsParticles** | `tsparticles` (full) / `@tsparticles/basic` (basic) | Full: ~150KB, Basic: ~30KB | Highly customizable particle effects: confetti, fireworks, floating dots, connections. Canvas 2D renderer included. Framework adapters for React/Vue/Svelte. |
| **tsParticles Slim** | `tsparticles-slim` | ~70KB | Reduced feature set, still covers most use cases (movement, opacity, size, links). |
| **2D-Canvas-Image-Particles** | `2d-canvas-image-particles` | ~5KB | Ultralight particle system using canvas. Image-based particles with basic physics. |
| **proton-engine** | `proton-engine` | ~30KB | Canvas 2D particle engine with emitters, zones, behaviors (gravity, attraction, collision). |

### Animation Libraries

| Library | npm | Size (min+gz) | What It Does |
|---------|-----|---------------|--------------|
| **Popmotion** | `popmotion` | ~12KB | Spring physics, keyframes, decay, inertia animations. Powers Framer Motion internally. Works with any numeric value - perfect for animating canvas properties. 1.9M weekly downloads. |
| **GSAP** | `gsap` | ~25KB | Industry-standard animation. Easing, timelines, spring physics (`CustomEase`, `CustomBounce`). Can animate any JS object property (position, opacity, scale for canvas). |
| **anime.js** | `animejs` | ~17KB | Lightweight animation with spring easing (`spring(mass, stiffness, damping, velocity)`). Timeline support. |
| **Motion One** | `motion` | ~5KB | Successor to Popmotion. Spring animations, Web Animations API. Can animate arbitrary values for canvas use. |

### Lottie (Pre-made Animations on Canvas)

| Library | npm | Size (min+gz) | What It Does |
|---------|-----|---------------|--------------|
| **lottie-web** | `lottie-web` | ~250KB (full) / ~150KB (light) | Render After Effects animations. Has `canvas` renderer mode. 31K+ GitHub stars. |
| **dotlottie-web** | `@lottiefiles/dotlottie-web` | ~50KB | Newer, optimized Lottie player. Canvas renderer. Only renders visible area. |

### Canvas Filters Polyfill

| Library | npm | Size | What It Does |
|---------|-----|------|--------------|
| **context-filter-polyfill** | `context-filter-polyfill` | ~8KB | Polyfills `ctx.filter` for browsers that don't support it (Safari). Supports blur, brightness, contrast, drop-shadow, etc. |

---

## 2. Technique Cookbook

### 2.1 Glow Effects (shadowBlur + composite)

The cheapest way to get a glow on Canvas 2D. Use `shadowBlur` with zero offset and a colored shadow. Loop multiple draws to intensify.

```js
function drawGlow(ctx, x, y, radius, color, intensity = 3) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 40;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = color;

  // Multiple draws intensify the glow
  for (let i = 0; i < intensity; i++) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
```

**Performance note**: `shadowBlur` is expensive. Cache glows to an offscreen canvas and `drawImage` them.

### 2.2 Lighting with globalCompositeOperation

Use `"lighter"` (additive blending) to create realistic light accumulation:

```js
function drawLight(ctx, x, y, radius, r, g, b, alpha = 0.6) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;

  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
  gradient.addColorStop(0.4, `rgba(${r}, ${g}, ${b}, 0.4)`);
  gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);

  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}
```

**Key composite operations for visual effects:**
| Operation | Effect | Use Case |
|-----------|--------|----------|
| `lighter` | Additive blending (RGB channels add) | Light sources, glowing effects |
| `multiply` | Darkens (multiplies RGB) | Shadows, dark overlays |
| `screen` | Lightens (inverse multiply) | Light leaks, fog |
| `overlay` | Contrast boost (multiply+screen) | Texture overlays, color grading |
| `destination-out` | Erases pixels | Fog of war, reveal effects |
| `source-atop` | Draws only on existing pixels | Masking, clipping effects |

### 2.3 Fog of War / Darkness with Light Holes

Perfect for isometric games/workspaces:

```js
function drawDarknessWithLights(ctx, width, height, lights) {
  // Create darkness layer on offscreen canvas
  const dark = new OffscreenCanvas(width, height);
  const dCtx = dark.getContext('2d');

  // Fill with darkness
  dCtx.fillStyle = 'rgba(0, 0, 0, 0.85)';
  dCtx.fillRect(0, 0, width, height);

  // Cut out light holes
  dCtx.globalCompositeOperation = 'destination-out';
  for (const light of lights) {
    const grad = dCtx.createRadialGradient(
      light.x, light.y, 0,
      light.x, light.y, light.radius
    );
    grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
    grad.addColorStop(0.7, 'rgba(0, 0, 0, 0.6)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    dCtx.fillStyle = grad;
    dCtx.fillRect(
      light.x - light.radius, light.y - light.radius,
      light.radius * 2, light.radius * 2
    );
  }

  // Stamp onto main canvas
  ctx.drawImage(dark, 0, 0);
}
```

### 2.4 Grainy Gradient / Noise Texture

SVG turbulence filter + CSS contrast/brightness creates beautiful grain:

```js
// Generate noise texture once, cache as ImageData
function createNoiseTexture(width, height, alpha = 25) {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const imageData = ctx.createImageData(width, height);
  const data = imageData.data;

  for (let i = 0; i < data.length; i += 4) {
    const noise = Math.random() * 255;
    data[i] = noise;       // R
    data[i + 1] = noise;   // G
    data[i + 2] = noise;   // B
    data[i + 3] = alpha;   // A (subtle)
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

// Apply as overlay
function applyGrain(ctx, noiseCanvas) {
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.08; // Very subtle
  ctx.drawImage(noiseCanvas, 0, 0);
  ctx.restore();
}
```

**SVG approach** (higher quality, CSS-only for static elements):
```html
<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0">
  <filter id="noise">
    <feTurbulence type="fractalNoise" baseFrequency="0.65"
                  numOctaves="3" stitchTiles="stitch"/>
  </filter>
</svg>
```

### 2.5 Depth with Gradients

Create atmospheric depth in isometric scenes:

```js
// Vertical depth fade (things further back fade)
function drawDepthFade(ctx, width, height) {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, 'rgba(100, 130, 180, 0.3)'); // Atmospheric blue at top
  gradient.addColorStop(0.6, 'rgba(100, 130, 180, 0)'); // Clear at bottom
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

// Vignette effect
function drawVignette(ctx, width, height, intensity = 0.4) {
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.max(width, height) * 0.7;
  const gradient = ctx.createRadialGradient(cx, cy, radius * 0.5, cx, cy, radius);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
  gradient.addColorStop(1, `rgba(0, 0, 0, ${intensity})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}
```

### 2.6 Canvas ctx.filter API

Applies CSS-style filters directly on the canvas context. **Not supported in Safari** (as of early 2026 - "Limited availability" per MDN). Use `context-filter-polyfill` for cross-browser.

```js
// Apply blur to subsequent draws
ctx.filter = 'blur(4px)';
ctx.drawImage(backgroundImage, 0, 0);
ctx.filter = 'none'; // Reset

// Combine filters
ctx.filter = 'contrast(1.4) sepia(0.3) drop-shadow(-2px 2px 3px rgba(0,0,0,0.5))';
ctx.drawImage(img, 0, 0);
ctx.filter = 'none';

// Brightness for glow passes
ctx.filter = 'blur(8px) brightness(1.5)';
ctx.globalCompositeOperation = 'lighter';
ctx.drawImage(glowLayer, 0, 0);
```

**Browser support for `ctx.filter`:**
- Chrome 52+
- Firefox 49+
- Edge 79+
- Safari: **NOT SUPPORTED** (use polyfill)

### 2.7 Bloom Effect (Canvas 2D)

Fake bloom by drawing bright elements twice - once normal, once blurred and additively blended:

```js
function drawWithBloom(ctx, width, height, drawScene) {
  // 1. Draw scene normally
  drawScene(ctx);

  // 2. Create bloom layer (downscaled for performance)
  const scale = 0.25; // Quarter resolution
  const bloom = new OffscreenCanvas(width * scale, height * scale);
  const bCtx = bloom.getContext('2d');

  // Draw scene at reduced resolution
  bCtx.scale(scale, scale);
  drawScene(bCtx);

  // 3. Apply blur (use ctx.filter or manual box blur)
  // Option A: ctx.filter (not Safari)
  const blurred = new OffscreenCanvas(width * scale, height * scale);
  const blurCtx = blurred.getContext('2d');
  blurCtx.filter = 'blur(8px)';
  blurCtx.drawImage(bloom, 0, 0);

  // 4. Composite bloom over original
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.4;
  ctx.drawImage(blurred, 0, 0, width, height); // Scale back up
  ctx.restore();
}
```

### 2.8 Film Grain Post-Processing

```js
class FilmGrain {
  constructor(width, height) {
    this.canvas = new OffscreenCanvas(width, height);
    this.ctx = this.canvas.getContext('2d');
    this.regenerate();
  }

  regenerate() {
    const imageData = this.ctx.createImageData(
      this.canvas.width, this.canvas.height
    );
    const d = imageData.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = (Math.random() - 0.5) * 40; // -20 to +20
      d[i] = 128 + v;
      d[i+1] = 128 + v;
      d[i+2] = 128 + v;
      d[i+3] = 255;
    }
    this.ctx.putImageData(imageData, 0, 0);
  }

  apply(ctx, opacity = 0.05) {
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = opacity;
    ctx.drawImage(this.canvas, 0, 0);
    ctx.restore();
  }
}

// Usage: regenerate every N frames to animate the grain
const grain = new FilmGrain(canvas.width, canvas.height);
function render() {
  drawScene(ctx);
  if (frameCount % 3 === 0) grain.regenerate(); // Animate grain
  grain.apply(ctx, 0.04);
}
```

---

## 3. Performance Techniques

### 3.1 Multi-Layer Canvas Architecture

The single most impactful performance technique for complex scenes:

```
Layer Stack (bottom to top):
  [background-layer]  - Static background, grid, terrain (rarely redrawn)
  [entity-layer]      - Objects, furniture, interactive elements
  [effects-layer]     - Particles, glows, animations (redrawn every frame)
  [ui-layer]          - Labels, tooltips, selection indicators
```

```html
<div id="stage" style="position: relative;">
  <canvas id="bg" style="position:absolute; z-index:1;"></canvas>
  <canvas id="entities" style="position:absolute; z-index:2;"></canvas>
  <canvas id="effects" style="position:absolute; z-index:3;"></canvas>
  <canvas id="ui" style="position:absolute; z-index:4;"></canvas>
</div>
```

**Why**: Background/static layers only redraw on viewport change. Only the effects layer runs at 60fps. This can reduce draw calls by 70-80%.

### 3.2 OffscreenCanvas for Static Layer Caching

```js
class CachedLayer {
  constructor(width, height) {
    this.cache = new OffscreenCanvas(width, height);
    this.ctx = this.cache.getContext('2d');
    this.dirty = true;
  }

  invalidate() { this.dirty = true; }

  render(mainCtx, drawFn) {
    if (this.dirty) {
      this.ctx.clearRect(0, 0, this.cache.width, this.cache.height);
      drawFn(this.ctx);
      this.dirty = false;
    }
    mainCtx.drawImage(this.cache, 0, 0);
  }
}

// Usage
const bgCache = new CachedLayer(1920, 1080);
function frame() {
  bgCache.render(ctx, (bCtx) => {
    drawIsometricGrid(bCtx);
    drawStaticFurniture(bCtx);
  });
  drawDynamicEntities(ctx); // Only dynamic stuff redraws every frame
}
```

### 3.3 OffscreenCanvas + Web Worker

Move expensive rendering off the main thread:

```js
// main.js
const offscreen = document.querySelector('#effects-canvas')
  .transferControlToOffscreen();
const worker = new Worker('effects-worker.js');
worker.postMessage({ canvas: offscreen }, [offscreen]);

// effects-worker.js
self.onmessage = function(e) {
  const canvas = e.data.canvas;
  const ctx = canvas.getContext('2d');

  function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    updateParticles();
    drawParticles(ctx);
    requestAnimationFrame(animate); // Works in workers!
  }
  animate();
};
```

**Browser support**: All modern browsers (Chrome 69+, Firefox 105+, Safari 16.4+, Edge 79+).

### 3.4 Critical Performance Tips

From MDN and real-world benchmarks:

| Technique | Impact | Effort |
|-----------|--------|--------|
| Turn off alpha: `getContext('2d', { alpha: false })` | ~15% faster | Trivial |
| Use integer coordinates (avoid sub-pixel) | ~10% faster | Low |
| Batch similar draw calls together | ~20% faster | Medium |
| Cache with offscreen canvases | ~50-80% faster for static content | Medium |
| Avoid `shadowBlur` in hot loops | Major (it's very expensive) | Low |
| Scale canvas with CSS transforms (GPU) | Smooth zoom/pan | Low |
| DPR-aware sizing | Crisp on retina | Low |
| Minimize state changes (`save`/`restore`) | ~5-10% faster | Low |
| Use `clearRect` over `fillRect` for clearing | Slightly faster | Trivial |
| Avoid text rendering in hot path | Text is slow on canvas | Medium |

### 3.5 DPR-Aware Canvas Setup

Essential for crisp rendering on retina/HiDPI displays:

```js
function setupCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();

  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  canvas.style.width = `${rect.width}px`;
  canvas.style.height = `${rect.height}px`;

  return ctx;
}
```

---

## 4. Anti-Aliasing & Crisp Isometric Lines

### The Half-Pixel Rule

Canvas draws lines centered on coordinates. For 1px lines on integer coordinates, the line spans 0.5px on each side, causing blur.

**Rules:**
- **Odd-width lines** (1px, 3px): Position at half-pixel coordinates (e.g., `x + 0.5`)
- **Even-width lines** (2px, 4px): Position at whole-pixel coordinates

```js
// Crisp 1px isometric grid lines
function drawIsometricLine(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  // Snap to half-pixel for 1px lines
  ctx.moveTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5);
  ctx.lineTo(Math.round(x2) + 0.5, Math.round(y2) + 0.5);
  ctx.lineWidth = 1;
  ctx.stroke();
}

// Alternative: Draw lines as 1px rectangles (always use integer coords)
function drawCrispHLine(ctx, x, y, width) {
  ctx.fillRect(Math.round(x), Math.round(y), width, 1);
}
```

### Disable Image Smoothing for Pixel Art

```js
ctx.imageSmoothingEnabled = false; // Crisp pixel-art scaling
// or
ctx.imageSmoothingQuality = 'high'; // Best interpolation for photos
```

---

## 5. Smooth Animation Techniques

### 5.1 Delta-Time Animation

Frame-rate independent movement:

```js
let lastTime = 0;
function gameLoop(timestamp) {
  const dt = (timestamp - lastTime) / 1000; // Delta in seconds
  lastTime = timestamp;

  // Move at 200 pixels per second regardless of frame rate
  object.x += object.velocityX * dt;
  object.y += object.velocityY * dt;

  draw();
  requestAnimationFrame(gameLoop);
}
requestAnimationFrame(gameLoop);
```

### 5.2 Spring Physics (Popmotion-style)

```js
class Spring {
  constructor(target, stiffness = 170, damping = 26) {
    this.target = target;
    this.value = target;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  setTarget(newTarget) {
    this.target = newTarget;
  }

  update(dt) {
    const displacement = this.value - this.target;
    const springForce = -this.stiffness * displacement;
    const dampingForce = -this.damping * this.velocity;
    const acceleration = springForce + dampingForce;

    this.velocity += acceleration * dt;
    this.value += this.velocity * dt;

    return this.value;
  }

  isSettled(threshold = 0.01) {
    return Math.abs(this.value - this.target) < threshold
        && Math.abs(this.velocity) < threshold;
  }
}

// Usage: smooth camera follow, object hover, selection snap
const cameraX = new Spring(0, 120, 20);
const cameraY = new Spring(0, 120, 20);

function update(dt) {
  cameraX.setTarget(player.x);
  cameraY.setTarget(player.y);
  viewport.x = cameraX.update(dt);
  viewport.y = cameraY.update(dt);
}
```

### 5.3 Easing Functions

```js
const Easing = {
  // Cubic ease-in-out (smooth start and stop)
  cubicInOut: (t) => t < 0.5
    ? 4 * t * t * t
    : 1 - Math.pow(-2 * t + 2, 3) / 2,

  // Quadratic ease-out (decelerate)
  quadOut: (t) => 1 - (1 - t) * (1 - t),

  // Elastic (bounce at end)
  elasticOut: (t) => {
    const c4 = (2 * Math.PI) / 3;
    return t === 0 ? 0 : t === 1 ? 1
      : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },

  // Back (slight overshoot)
  backOut: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
};

// Usage with canvas animation
function animateProperty(from, to, duration, easingFn, onUpdate) {
  const start = performance.now();
  function tick(now) {
    const elapsed = now - start;
    const t = Math.min(elapsed / duration, 1);
    const eased = easingFn(t);
    const value = from + (to - from) * eased;
    onUpdate(value);
    if (t < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
```

---

## 6. Lottie on Canvas 2D

### Setup

```js
import lottie from 'lottie-web';

const anim = lottie.loadAnimation({
  container: document.getElementById('lottie-canvas'),
  renderer: 'canvas',  // Key: use canvas renderer
  loop: true,
  autoplay: true,
  path: '/animations/loading.json',
  rendererSettings: {
    context: existingCanvasCtx,  // Use YOUR canvas context
    clearCanvas: true,
    progressiveLoad: true,       // Load frames progressively
  }
});
```

### Performance Considerations

- **Canvas renderer vs SVG**: Canvas is faster for complex animations with many shapes (fewer DOM nodes). SVG is better for simple animations with few elements.
- **Known issues**: Canvas renderer has some rendering artifacts with certain After Effects features (masks, mattes). Test animations in canvas mode.
- **Memory**: Large animations can consume significant memory. Use `progressiveLoad: true`.
- **CPU**: Multiple Lottie animations on canvas can spike CPU. Limit to 2-3 concurrent animations, or use `dotlottie-web` which only renders visible frames.
- **Recommendation**: Use for small accent animations (status indicators, micro-interactions), NOT for full-scene effects. Pre-rendered sprite sheets may be more performant for repeated animations.

---

## 7. Color Grading / Post-Processing Stack

A full post-processing pipeline for Canvas 2D:

```js
class PostProcessor {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.buffer = new OffscreenCanvas(width, height);
    this.bufCtx = this.buffer.getContext('2d');
  }

  // Apply vignette
  vignette(ctx, intensity = 0.35) {
    const cx = this.width / 2, cy = this.height / 2;
    const r = Math.max(this.width, this.height) * 0.7;
    const grad = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, r);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${intensity})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);
  }

  // Color tint overlay
  colorGrade(ctx, color = 'rgba(255, 240, 220, 0.05)') {
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.restore();
  }

  // Scanlines (retro CRT effect)
  scanlines(ctx, spacing = 4, opacity = 0.04) {
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${opacity})`;
    for (let y = 0; y < this.height; y += spacing) {
      ctx.fillRect(0, y, this.width, 1);
    }
    ctx.restore();
  }

  // Full pipeline
  apply(ctx) {
    this.colorGrade(ctx, 'rgba(255, 248, 235, 0.04)'); // Warm tint
    this.vignette(ctx, 0.3);
    // grain.apply(ctx, 0.03); // From FilmGrain class above
  }
}
```

---

## 8. Quick Wins: Visual Impact vs Effort

Ranked by bang-for-buck (highest impact, lowest effort first):

| # | Technique | Visual Impact | Effort | Notes |
|---|-----------|--------------|--------|-------|
| 1 | **DPR-aware canvas setup** | High | Trivial | Everything looks 2x crisper on retina. Do this first. |
| 2 | **Multi-layer canvases** | High | Low | Immediate perf boost + enables all other effects cheaply. |
| 3 | **Turn off alpha** | Medium | Trivial | `getContext('2d', {alpha:false})` - free perf. |
| 4 | **Half-pixel line snapping** | Medium | Low | Crisp isometric grid lines instantly. |
| 5 | **Vignette overlay** | Medium | Low | 5 lines of code, adds cinematic depth. |
| 6 | **Radial gradient lighting** | High | Low | `globalCompositeOperation: 'lighter'` + radial gradients. |
| 7 | **Subtle noise/grain overlay** | Medium | Low | Adds texture, breaks flat digital look. Cache the noise. |
| 8 | **Spring physics for movement** | High | Medium | Everything feels alive. Use for camera, hover, selections. |
| 9 | **Warm color tint overlay** | Low-Medium | Trivial | 3 lines, subtle warmth. |
| 10 | **Eased animations** | High | Medium | Use cubic/back easing instead of linear for all motion. |
| 11 | **Fake bloom on highlights** | High | Medium | Downscale + blur + additive blend. Need offscreen canvas. |
| 12 | **Ambient particles** | Medium | Medium | Floating dust motes, subtle sparkles. tsParticles or custom. |
| 13 | **Depth fog gradient** | Medium | Low | Linear gradient overlay fading distant objects. |
| 14 | **Lottie micro-animations** | Medium | Medium | Status indicators, loading states. Setup overhead. |
| 15 | **OffscreenCanvas + Workers** | High (perf) | High | For 1000+ entities or complex particle systems. |

---

## 9. What Works on Canvas 2D vs Requires WebGL

| Effect | Canvas 2D | WebGL Required? | Notes |
|--------|-----------|-----------------|-------|
| Glow / outer glow | Yes (shadowBlur or multi-draw) | No | Cache to offscreen for perf |
| Additive blending (lights) | Yes (`lighter` composite) | No | Works great |
| Bloom | Partial (fake with blur+add) | Better in WebGL | Canvas version is decent |
| Blur | Yes (`ctx.filter` or manual) | No | `ctx.filter` is fastest but not in Safari |
| Vignette | Yes (radial gradient) | No | Easy and cheap |
| Film grain | Yes (noise ImageData + overlay) | No | Regenerate periodically |
| Color grading | Yes (composite overlay) | No | Limited vs WebGL shaders |
| Normal mapping / per-pixel lighting | No | Yes | Requires fragment shaders |
| Real-time shadows (ray casting) | Partial (expensive) | Better in WebGL | Can fake with composites |
| Displacement mapping | No | Yes | Needs shader access to texels |
| Custom shaders (CRT, chromatic aberration) | No | Yes | Pixel manipulation possible but slow |
| Particle systems (< 1000) | Yes | No | Fine at this scale |
| Particle systems (> 10000) | No | Yes | Too slow without GPU batching |
| Smooth gradients | Yes | Yes | Both handle well |
| Texture atlases / sprite sheets | Yes | Yes | Both handle well |
| Instanced rendering | No | Yes | Canvas redraws each instance |

---

## 10. Recommended Stack for Isometric Workspace Polish

For a polished isometric workspace on Canvas 2D without WebGL:

### Must-Have
- **DPR-aware setup** + half-pixel snapping
- **Multi-layer canvas** (background, entities, effects, UI)
- **OffscreenCanvas caching** for static layers
- **Spring physics** (custom or Popmotion) for all motion
- **Easing functions** for transitions

### High-Impact Polish
- **Vignette** + warm color grade (post-processing stack)
- **Radial gradient lights** with `lighter` composite
- **Subtle grain overlay** (cached, regenerated every ~3 frames)
- **Fake bloom** on highlighted/selected elements

### Nice-to-Have
- **Lottie** for status indicators and micro-animations
- **tsParticles** (basic bundle) for ambient floating particles
- **ctx.filter** with polyfill for blur effects
- **OffscreenCanvas in Worker** for particle system if >500 particles

### Skip (Not Worth It in Canvas 2D)
- Normal mapping (use WebGL or fake with gradients)
- Per-pixel shader effects (CRT, chromatic aberration)
- >10K particle systems (WebGL territory)
- Real-time ray-cast shadows (too expensive without GPU)

---

## Sources

- MDN: [Optimizing Canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)
- MDN: [ctx.filter](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/filter)
- MDN: [globalCompositeOperation](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/globalCompositeOperation)
- web.dev: [OffscreenCanvas](https://web.dev/articles/offscreen-canvas)
- CSS-Tricks: [Grainy Gradients](https://css-tricks.com/grainy-gradients/)
- CSS-Tricks: [Easing Animations in Canvas](https://css-tricks.com/easing-animations-in-canvas/)
- Kirupa: [Drawing Sharp Lines](https://www.kirupa.com/canvas/drawing_sharp_lines_canvas.htm)
- SO: [Canvas Glow Effect](https://stackoverflow.com/questions/5067368/html5-canvas-create-outer-glow-effect-of-shape)
- SO: [Multiple Light Effects](https://stackoverflow.com/questions/63543071/javascript-how-to-make-multiple-light-effects-in-a-canvas)
