# Isometric Lighting, Shadows & Depth Effects for Canvas 2D

> Research completed: 2026-04-02
> Context: Isometric office workspace rendered with Canvas 2D (no WebGL)

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [2D Lighting Libraries](#2d-lighting-libraries)
3. [Shadow Casting Techniques](#shadow-casting-techniques)
4. [Ambient Lighting & Color Zones](#ambient-lighting--color-zones)
5. [Depth-of-Field & Focus Effects](#depth-of-field--focus-effects)
6. [Post-Processing on Canvas 2D](#post-processing-on-canvas-2d)
7. [Techniques from Isometric Games](#techniques-from-isometric-games)
8. [What NOT to Use](#what-not-to-use)
9. [Quick Wins (High Impact, Low Effort)](#quick-wins)
10. [Recommended Architecture](#recommended-architecture)
11. [Code Snippets](#code-snippets)

---

## Executive Summary

Canvas 2D can produce compelling lighting, shadow, and depth effects without WebGL. The core strategy is a **screen-space lightmap** approach: render lights and shadows to an offscreen canvas, then composite it over the main scene using `globalCompositeOperation`. This is the dominant technique used in professional 2D game engines and is well-suited to isometric projection.

**Top-level recommendations (ranked by impact/effort ratio):**

1. **Lightmap overlay** with `multiply` blending -- instant atmosphere, ~20 lines of code
2. **Radial gradient lights** on offscreen canvas with `lighter` blending -- colored point lights
3. **Pre-baked isometric drop shadows** via canvas transforms -- depth cues with zero runtime cost
4. **Vignette overlay** via radial gradient -- focus and mood for almost free
5. **Day/night cycle** via animated ambient color -- dynamic atmosphere

---

## 2D Lighting Libraries

### illuminated.js (Original)

- **URL:** https://github.com/gre/illuminated.js
- **Stars:** ~420
- **Language:** JavaScript
- **Last updated:** 2020 (archived/unmaintained)
- **License:** Custom (NOASSERTION)
- **What it does:** Full 2D lights and shadows engine for Canvas 2D. Supports `Lamp` (point/spot lights), `RectangleObject`, `DiscObject`, `PolygonObject` as shadow casters. Renders diffuse lighting, light cones, shadow projection.
- **Isometric compatibility:** Works on flat 2D plane. For isometric, lights operate on the ground plane -- objects need to be represented as their ground-plane cross-sections.
- **Verdict:** Good reference implementation but dated. No npm package, no ES modules, no TypeScript. Use as inspiration, not as a dependency.

### illuminated (TypeScript rewrite)

- **URL:** https://github.com/lemueldls/illuminated
- **npm:** `illuminated`
- **Stars:** 2
- **Language:** TypeScript
- **Last updated:** Oct 2023 (v1.3.7)
- **License:** LGPL-3.0
- **What it does:** Modern rewrite of illuminated.js with TypeScript, ES modules, Vite build.
- **Verdict:** Better than the original for integration into a TS project, but very low adoption (2 stars). LGPL license may be a concern. Useful as a code reference for shadow projection math.

### pixi-lights (PixiJS plugin)

- **URL:** https://github.com/pixijs/pixi-lights
- **Stars:** ~226
- **Language:** TypeScript
- **What it does:** Deferred lighting for PixiJS with normal maps. Adds dynamic 2D lighting via deferred shading.
- **Verdict:** Requires PixiJS + WebGL. **Not applicable** to our Canvas 2D approach. Listed for reference only.

### @box2d/lights

- **URL:** https://www.npmjs.com/package/@box2d/lights
- **Stars:** Part of box2d.ts monorepo
- **Language:** TypeScript
- **Last updated:** Aug 2024
- **What it does:** TypeScript port of Box2DLights (libGDX). Ray-based 2D lighting.
- **Verdict:** Tightly coupled to Box2D physics engine. Overkill for our use case.

### kig/canvasfilters

- **URL:** https://github.com/kig/canvasfilters
- **Stars:** ~274
- **Language:** JavaScript
- **Last updated:** 2018
- **What it does:** Image filter library for Canvas (blur, sharpen, edge detect, etc.). Pixel-level manipulation via `getImageData`/`putImageData`.
- **Verdict:** Useful for post-processing effects like bloom approximation. Very old but simple enough to extract specific filters.

### Summary Table

| Library | Stars | Canvas 2D | TypeScript | Maintained | Recommendation |
|---------|-------|-----------|------------|------------|----------------|
| illuminated.js | 420 | Yes | No | No | Reference only |
| illuminated (TS) | 2 | Yes | Yes | Partial | Code reference |
| pixi-lights | 226 | No (WebGL) | Yes | Yes | Not applicable |
| @box2d/lights | - | No (WebGL) | Yes | Yes | Not applicable |
| canvasfilters | 274 | Yes | No | No | Extract filters |

**Recommendation:** Don't depend on any of these libraries directly. Instead, implement a custom lightmap system (the core technique is simple) and reference illuminated.js for shadow projection math.

---

## Shadow Casting Techniques

### Technique 1: Screen-Space Lightmap (RECOMMENDED)

The dominant approach for 2D game lighting. Works perfectly with Canvas 2D.

**How it works:**
1. Create an offscreen canvas the same size as the viewport (or smaller for performance)
2. Clear it to your ambient light color (e.g., dark blue for night)
3. Draw radial gradient "blobs" at light positions using `globalCompositeOperation = "lighter"`
4. Optionally draw shadow masks using `destination-out` to cut holes in the light
5. Draw the lightmap over the scene using `globalCompositeOperation = "multiply"`

**Key properties:**
- Extremely fast (GPU-accelerated compositing)
- No per-pixel manipulation needed
- Works at reduced resolution (1/2 or 1/4) for massive performance gains
- Shadows look fine at lower resolution, especially with blur

**Source:** Scott Lembcke's definitive 3-part series on 2D lighting:
- Part 1: https://www.slembcke.net/blog/2DLightingTechniques/
- Part 2: https://www.slembcke.net/blog/SuperFastHardShadows/
- Part 3 covers soft shadows

### Technique 2: Shadow Projection Quads

For each shadow-casting edge (line segment), project a quad away from the light source:

```
quad[0] = segment.a
quad[1] = segment.a + 100 * (segment.a - light_position)
quad[2] = segment.b
quad[3] = segment.b + 100 * (segment.b - light_position)
```

Draw these quads using `destination-out` compositing to mask the light. This gives hard shadows.

**For isometric:** Shadow casters should be the ground-level cross-sections of objects (circles for round objects, rectangles for boxes). The light only operates on the ground plane.

### Technique 3: Pre-baked Isometric Drop Shadows (RECOMMENDED FOR QUICK WIN)

For an isometric office workspace, simple drop shadows provide excellent depth cues without any raycasting:

1. For each object, draw its silhouette offset and skewed to match the isometric light direction
2. Use `ctx.globalAlpha = 0.15-0.25` for transparency
3. Fill with black or dark color

This is what Habbo Hotel and many isometric games use. No dynamic calculation needed.

**Implementation:**
- Draw a flattened, offset copy of the object's base shape
- Use `ctx.transform()` to skew the shadow in the isometric light direction
- Or pre-render shadow sprites alongside your object sprites

### Technique 4: Visibility Polygons (Raycasting)

Cast rays from a light source to find visible area boundaries. Creates a polygon representing lit area.

**Reference implementation:** Nicky Case's "Sight & Light" (https://ncase.me/sight-and-light/)
- Cast rays from light to each vertex of wall segments
- For each vertex, cast rays at angles slightly left and right of the vertex
- Find closest intersection with all wall segments
- Build polygon from intersection points
- Fill polygon to create lit area

**Math for intersection (parametric form):**
```
T2 = (r_dx*(s_py-r_py) + r_dy*(r_px-s_px)) / (s_dx*r_dy - s_dy*r_dx)
T1 = (s_px + s_dx*T2 - r_px) / r_dx
// Valid if T1 > 0 and 0 < T2 < 1
```

**Verdict:** CPU-intensive. Better for small numbers of shadow casters. The lightmap + shadow quad approach is faster for larger scenes.

### Technique 5: Ambient Occlusion Approximation

For isometric tiles, approximate AO by darkening corners and edges where surfaces meet:

1. For each tile, check adjacent tiles for height differences
2. Draw subtle dark gradients at edges where a taller tile is adjacent
3. This simulates contact shadows and adds depth

Can be pre-computed once when the scene changes.

---

## Ambient Lighting & Color Zones

### Day/Night Cycle

The simplest impactful lighting effect. Change the lightmap's ambient color over time:

```javascript
// Cycle through ambient colors
const timeOfDay = (Date.now() % CYCLE_LENGTH) / CYCLE_LENGTH;
const ambientColors = [
  { time: 0.0, color: [10, 10, 40] },    // midnight - deep blue
  { time: 0.25, color: [60, 40, 30] },   // sunrise - warm orange
  { time: 0.5, color: [200, 200, 210] }, // noon - near white
  { time: 0.75, color: [80, 50, 30] },   // sunset - amber
];
```

Fill the lightmap with the interpolated ambient color before drawing lights. The `multiply` blend naturally darkens the scene.

### Warm/Cool Lighting Zones

Use multiple radial gradients with different colors:
- **Warm zones** (desk lamps, monitors): Orange/yellow gradients `rgba(255, 200, 100, alpha)`
- **Cool zones** (overhead fluorescent): Blue-white gradients `rgba(200, 220, 255, alpha)`
- **Monitor glow:** Small, bright blue-ish lights at screen positions `rgba(100, 150, 255, alpha)`

### Screen Glow Effects (Monitor/Lamp)

For objects that emit light (monitors, desk lamps):
1. Draw a soft radial gradient centered on the light-emitting surface
2. Use `lighter` compositing for additive glow
3. Add a second, larger but dimmer gradient for ambient bounce
4. Optionally animate the intensity with subtle `sin(time)` oscillation for realism

---

## Depth-of-Field & Focus Effects

### Canvas 2D Filter API

Modern browsers support `ctx.filter` for GPU-accelerated blur:

```javascript
ctx.filter = 'blur(4px)';
ctx.drawImage(backgroundLayer, 0, 0);
ctx.filter = 'none';
ctx.drawImage(focusedLayer, 0, 0);
```

**Browser support:** Chrome, Edge, Firefox support `CanvasRenderingContext2D.filter`. Safari has partial support. Check https://caniuse.com/mdn-api_canvasrenderingcontext2d_filter.

**Warning:** The `filter` property is marked as "Limited availability" on MDN as of 2025. Not yet Baseline. For production, consider fallbacks.

### Tilt-Shift (Fake DoF) for Isometric

Apply blur to the top and bottom edges of the scene to simulate a tilt-shift camera effect:

1. Render the full scene to an offscreen canvas
2. Draw the center strip (focused area) normally
3. Draw the top and bottom strips with `ctx.filter = 'blur(2-4px)'`
4. Use a gradient mask to smoothly transition between focused and blurred areas

This is particularly effective for isometric views because it mimics miniature/diorama photography.

### CSS Filter Alternative

Instead of Canvas filter API (which has browser support issues), apply CSS filter to the canvas element itself or use stacked canvas elements:

```html
<canvas id="background" style="filter: blur(2px)"></canvas>
<canvas id="foreground"></canvas>
```

Downside: applies uniformly to entire canvas. Use multiple stacked canvases for selective blur.

### OffscreenCanvas for Background Processing

Use `OffscreenCanvas` in a Web Worker for blur/filter processing without blocking the main thread:

```javascript
const offscreen = new OffscreenCanvas(width, height);
const offCtx = offscreen.getContext('2d');
// Process blur in worker, transfer back
```

---

## Post-Processing on Canvas 2D

### Vignette Effect

Draw a large radial gradient from transparent center to dark edges:

```javascript
const vignette = ctx.createRadialGradient(
  cx, cy, innerRadius,  // center, start at ~40% of screen
  cx, cy, outerRadius   // extends to corners
);
vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
vignette.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
ctx.fillStyle = vignette;
ctx.fillRect(0, 0, width, height);
```

Almost zero performance cost, significant atmospheric impact.

### Bloom Approximation

True bloom requires multi-pass Gaussian blur on bright areas. In Canvas 2D:

1. After rendering lights to the lightmap, copy the lightmap
2. Apply `ctx.filter = 'blur(8px)'` to the copy
3. Draw the blurred copy over the scene using `lighter` compositing with reduced alpha
4. This creates a soft glow around bright areas

```javascript
// Simple bloom pass
bloomCtx.filter = 'blur(8px)';
bloomCtx.globalAlpha = 0.3;
bloomCtx.drawImage(lightmapCanvas, 0, 0);
bloomCtx.filter = 'none';

mainCtx.globalCompositeOperation = 'lighter';
mainCtx.drawImage(bloomCanvas, 0, 0);
mainCtx.globalCompositeOperation = 'source-over';
```

### Color Grading

Use `globalCompositeOperation` blend modes for color grading:

- **`multiply`** -- Darken and tint (warm/cool color grade)
- **`screen`** -- Lighten and wash out (foggy/dreamy)
- **`overlay`** -- Increase contrast
- **`color`** -- Apply hue shift while preserving luminance

```javascript
// Warm color grade
ctx.globalCompositeOperation = 'multiply';
ctx.fillStyle = 'rgba(255, 240, 220, 0.1)'; // subtle warm tint
ctx.fillRect(0, 0, width, height);
ctx.globalCompositeOperation = 'source-over';
```

### Available `globalCompositeOperation` Modes

| Mode | Effect | Use Case |
|------|--------|----------|
| `source-over` | Normal drawing (default) | Regular rendering |
| `multiply` | Darkens (color * color) | Lightmap application, shadows |
| `screen` | Lightens (inverse multiply) | Fog, haze |
| `overlay` | Contrast (multiply + screen) | Color grading |
| `lighter` | Additive (color + color) | Light accumulation |
| `destination-out` | Erases destination | Cutting shadow masks |
| `destination-in` | Keeps only overlap | Masking effects |

---

## Techniques from Isometric Games

### Habbo Hotel

- **Shadow approach:** Pre-rendered shadow sprites for each piece of furniture, offset at a fixed isometric angle
- **Lighting:** No dynamic lighting. All lighting baked into room sprites
- **Takeaway:** Simple offset shadows at 45deg with 20% opacity are extremely effective for isometric furniture/objects

### Stardew Valley

- **Lighting:** Screen-space lightmap with colored point lights (lanterns, fireplaces)
- **Shadows:** No dynamic shadow casting. Uses sprite layering for depth
- **Day/night:** Fullscreen color overlay that transitions through warm dawn -> bright noon -> amber dusk -> blue night
- **Indoor lighting:** Warm radial gradients at light fixtures, cooler ambient
- **Takeaway:** Day/night cycle color overlay + point light gradients = compelling atmosphere without any shadow casting

### Terraria-style (tile-based)

- **Lighting:** Per-tile light propagation. Each tile has a light value that propagates to neighbors with falloff
- **Implementation in Canvas 2D:** Store light values in a 2D array matching tile grid. For each light source, flood-fill brightness values with distance falloff. Render as colored overlay per tile.
- **Takeaway:** Good for tile-based scenes but creates blocky lighting. Smooth with bilinear interpolation of corner values.

### Gish (2D platformer)

- **Pioneer** of 2D dynamic lighting with shadows
- **Technique:** Exactly the screen-space lightmap + shadow quad projection described in the Shadow Casting section
- **Takeaway:** The shadow projection quad technique from 2004 is still the gold standard for Canvas 2D hard shadows

### Modern Isometric Games (Godot-based approach)

From the Godot 4.4 isometric lighting research:
- **Two-layer light system:** One light affects ground (with shadows), a duplicate light affects obstacles (without shadows, using normal maps)
- **Light masks:** Different layers receive different lighting treatment
- **Normal maps:** Each isometric tile has a companion normal map that determines how it reacts to directional light
- **Takeaway:** For Canvas 2D, we can approximate this with separate lightmaps for floor vs. objects, applying different blending

---

## What NOT to Use

### Per-pixel `getImageData`/`putImageData`

**Avoid.** Iterating over every pixel in JavaScript is extremely slow. A 1920x1080 frame has over 2 million pixels. Even simple operations will drop framerate to single digits.

Use `globalCompositeOperation` and gradients instead -- these are GPU-accelerated.

### WebGL-dependent libraries for Canvas 2D project

Libraries like pixi-lights, Three.js 2D, or any shader-based approach. If the project is committed to Canvas 2D, introducing WebGL creates a dependency mismatch and architectural complexity.

### ray-marching / signed distance field approaches

These require shaders (GPU). Interesting technique but not viable in Canvas 2D.

### Full raycasting for every frame

Casting hundreds of rays per light per frame in JavaScript is expensive. If you need dynamic shadows, use the shadow projection quad method (project line segments into shadow quads) rather than raycasting. The quad method is O(segments) vs O(segments * rays) for raycasting.

### CSS `box-shadow` / `filter` on the canvas element

Applying CSS effects to the entire canvas element affects everything uniformly. You lose the ability to selectively light/shadow different parts of the scene. Only useful for overall vignette or very simple effects.

### Complex physics-based lighting

Ambient occlusion calculations, global illumination, radiosity -- these are all overkill for a 2D isometric office visualization and can't run in real-time on Canvas 2D.

---

## Quick Wins

Ranked by visual impact / implementation effort:

### 1. Lightmap Overlay (Impact: 10/10, Effort: 2/10)

Single offscreen canvas, fill with dark ambient color, composite with `multiply`. Instant mood.

```javascript
// Create once
const lightmapCanvas = document.createElement('canvas');
const lightmapCtx = lightmapCanvas.getContext('2d');

// Each frame
lightmapCtx.fillStyle = 'rgb(40, 45, 60)'; // dark blue ambient
lightmapCtx.fillRect(0, 0, width, height);

// Apply over scene
mainCtx.globalCompositeOperation = 'multiply';
mainCtx.drawImage(lightmapCanvas, 0, 0);
mainCtx.globalCompositeOperation = 'source-over';
```

### 2. Radial Light Sources (Impact: 9/10, Effort: 3/10)

Add colored radial gradients to the lightmap before applying it.

```javascript
// After filling ambient, before applying:
lightmapCtx.globalCompositeOperation = 'lighter';

// Desk lamp (warm)
const lampGrad = lightmapCtx.createRadialGradient(lampX, lampY, 0, lampX, lampY, 150);
lampGrad.addColorStop(0, 'rgba(255, 220, 150, 0.8)');
lampGrad.addColorStop(1, 'rgba(255, 220, 150, 0)');
lightmapCtx.fillStyle = lampGrad;
lightmapCtx.fillRect(lampX - 150, lampY - 150, 300, 300);

// Monitor glow (cool)
const monitorGrad = lightmapCtx.createRadialGradient(monX, monY, 0, monX, monY, 80);
monitorGrad.addColorStop(0, 'rgba(100, 160, 255, 0.5)');
monitorGrad.addColorStop(1, 'rgba(100, 160, 255, 0)');
lightmapCtx.fillStyle = monitorGrad;
lightmapCtx.fillRect(monX - 80, monY - 80, 160, 160);
```

### 3. Isometric Drop Shadows (Impact: 8/10, Effort: 3/10)

For each object, draw a flattened elliptical shadow below and to one side:

```javascript
function drawIsometricShadow(ctx, x, y, width, depth) {
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.fillStyle = '#000';
  // Offset shadow in isometric direction
  ctx.beginPath();
  ctx.ellipse(x + 5, y + depth/2 + 3, width * 0.5, depth * 0.25, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
```

### 4. Vignette (Impact: 6/10, Effort: 1/10)

One radial gradient, draw once per frame (or cache it).

### 5. Subtle Color Grading (Impact: 5/10, Effort: 1/10)

A single `multiply` pass with a warm tint gives the scene character.

---

## Recommended Architecture

```
Rendering Pipeline:
===================

1. Clear main canvas

2. Render scene layers (back to front, isometric order):
   - Floor/ground tiles
   - Wall bases
   - Objects (sorted by Y for painter's algorithm)
   - Characters/entities
   - Object tops (if separate)

3. Build lightmap (offscreen canvas):
   a. Fill with ambient color
   b. Set compositing to 'lighter'
   c. For each light source:
      - Draw radial gradient at light position
      - (Optional) Draw shadow masks with 'destination-out'
   d. Reset compositing

4. Apply lightmap:
   mainCtx.globalCompositeOperation = 'multiply'
   mainCtx.drawImage(lightmapCanvas, 0, 0)
   mainCtx.globalCompositeOperation = 'source-over'

5. Post-processing (on main canvas):
   a. Vignette overlay
   b. (Optional) Bloom pass with blur
   c. UI layer (unaffected by lighting)
```

### Performance Considerations

| Technique | Performance Cost | Notes |
|-----------|-----------------|-------|
| Lightmap at full res | Low | GPU-composited, ~2 draw calls |
| Lightmap at 1/2 res | Very low | 1/4 the pixels, barely visible quality loss |
| Lightmap at 1/4 res | Minimal | Great with soft shadows, noticeable on hard edges |
| Shadow projection quads | Low-Medium | O(segments * lights), GPU-drawn |
| Raycasting visibility | Medium-High | CPU-bound, use sparingly |
| `ctx.filter = 'blur()'` | Medium | GPU-accelerated when available |
| `getImageData` manipulation | Very High | Avoid for real-time |
| OffscreenCanvas in Worker | Low (async) | Good for pre-computing effects |

### Lightmap Resolution Scaling

A critical optimization: render the lightmap at reduced resolution and scale up:

```javascript
const LIGHTMAP_SCALE = 0.5; // Half resolution
const lightmapCanvas = document.createElement('canvas');
lightmapCanvas.width = viewWidth * LIGHTMAP_SCALE;
lightmapCanvas.height = viewHeight * LIGHTMAP_SCALE;

// When drawing lights, scale coordinates:
lightmapCtx.save();
lightmapCtx.scale(LIGHTMAP_SCALE, LIGHTMAP_SCALE);
// ... draw lights at world coordinates ...
lightmapCtx.restore();

// When applying, stretch to full size:
mainCtx.drawImage(lightmapCanvas, 0, 0, viewWidth, viewHeight);
```

The blur from upscaling actually helps create softer, more natural-looking light falloff.

---

## Code Snippets

### Complete Lightmap System (Minimal)

```javascript
class LightingSystem {
  constructor(width, height, scale = 0.5) {
    this.scale = scale;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width * scale;
    this.canvas.height = height * scale;
    this.ctx = this.canvas.getContext('2d');
    this.lights = [];
    this.ambientColor = { r: 40, g: 45, b: 60 };
  }

  addLight(x, y, radius, color, intensity = 1.0) {
    this.lights.push({ x, y, radius, color, intensity });
  }

  setAmbient(r, g, b) {
    this.ambientColor = { r, g, b };
  }

  render() {
    const { ctx, scale } = this;
    const { r, g, b } = this.ambientColor;

    // Fill ambient
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // Accumulate lights
    ctx.globalCompositeOperation = 'lighter';
    for (const light of this.lights) {
      const sx = light.x * scale;
      const sy = light.y * scale;
      const sr = light.radius * scale;

      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr);
      grad.addColorStop(0, light.color);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.globalAlpha = light.intensity;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1.0;
    ctx.globalCompositeOperation = 'source-over';
  }

  apply(targetCtx, targetWidth, targetHeight) {
    targetCtx.globalCompositeOperation = 'multiply';
    targetCtx.drawImage(this.canvas, 0, 0, targetWidth, targetHeight);
    targetCtx.globalCompositeOperation = 'source-over';
  }
}
```

### Shadow Projection for Isometric Objects

```javascript
function projectShadow(ctx, lightX, lightY, segmentA, segmentB, projectionLength = 500) {
  const dxA = segmentA.x - lightX;
  const dyA = segmentA.y - lightY;
  const dxB = segmentB.x - lightX;
  const dyB = segmentB.y - lightY;

  // Normalize and project
  const lenA = Math.sqrt(dxA * dxA + dyA * dyA);
  const lenB = Math.sqrt(dxB * dxB + dyB * dyB);

  const farA = {
    x: segmentA.x + (dxA / lenA) * projectionLength,
    y: segmentA.y + (dyA / lenA) * projectionLength,
  };
  const farB = {
    x: segmentB.x + (dxB / lenB) * projectionLength,
    y: segmentB.y + (dyB / lenB) * projectionLength,
  };

  ctx.beginPath();
  ctx.moveTo(segmentA.x, segmentA.y);
  ctx.lineTo(farA.x, farA.y);
  ctx.lineTo(farB.x, farB.y);
  ctx.lineTo(segmentB.x, segmentB.y);
  ctx.closePath();
  ctx.fill();
}

// Usage: Draw shadow mask on lightmap
function drawShadowMask(lightmapCtx, light, shadowCasters) {
  lightmapCtx.save();
  lightmapCtx.globalCompositeOperation = 'destination-out';
  lightmapCtx.fillStyle = 'rgba(0, 0, 0, 1)';

  for (const caster of shadowCasters) {
    for (let i = 0; i < caster.segments.length; i++) {
      const seg = caster.segments[i];
      projectShadow(lightmapCtx, light.x, light.y, seg.a, seg.b);
    }
  }

  lightmapCtx.restore();
}
```

### Vignette + Color Grade Post-Processing

```javascript
function applyPostProcessing(ctx, width, height) {
  // Vignette
  const cx = width / 2;
  const cy = height / 2;
  const innerR = Math.min(width, height) * 0.4;
  const outerR = Math.max(width, height) * 0.7;
  const vignette = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.4)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  // Warm color grade
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = 'rgba(255, 248, 235, 1.0)'; // very subtle warm tint
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
}
```

### Day/Night Cycle Ambient Color

```javascript
function getAmbientColor(timeNormalized) {
  // timeNormalized: 0.0 = midnight, 0.5 = noon
  const keyframes = [
    { t: 0.00, r: 15, g: 15, b: 45 },   // midnight
    { t: 0.20, r: 15, g: 15, b: 45 },   // pre-dawn
    { t: 0.30, r: 80, g: 60, b: 50 },   // sunrise
    { t: 0.40, r: 180, g: 175, b: 180 }, // morning
    { t: 0.50, r: 220, g: 220, b: 225 }, // noon
    { t: 0.65, r: 200, g: 190, b: 180 }, // afternoon
    { t: 0.75, r: 100, g: 60, b: 40 },  // sunset
    { t: 0.85, r: 30, g: 25, b: 55 },   // dusk
    { t: 1.00, r: 15, g: 15, b: 45 },   // midnight (wrap)
  ];

  // Find surrounding keyframes and interpolate
  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (timeNormalized >= a.t && timeNormalized <= b.t) {
      const progress = (timeNormalized - a.t) / (b.t - a.t);
      return {
        r: Math.round(a.r + (b.r - a.r) * progress),
        g: Math.round(a.g + (b.g - a.g) * progress),
        b: Math.round(a.b + (b.b - a.b) * progress),
      };
    }
  }
  return keyframes[0]; // fallback
}
```

---

## Key References

1. **Scott Lembcke's 2D Lighting Series** (3 parts, definitive resource)
   - https://www.slembcke.net/blog/2DLightingTechniques/
   - https://www.slembcke.net/blog/SuperFastHardShadows/

2. **Nicky Case's "Sight & Light"** (raycasting visibility polygons)
   - https://ncase.me/sight-and-light/

3. **Red Blob Games** (2D visibility, used in Coding Train tutorials)
   - https://www.redblobgames.com/articles/visibility/

4. **illuminated.js** (Canvas 2D reference implementation)
   - https://github.com/gre/illuminated.js

5. **MDN: globalCompositeOperation** (blend modes reference)
   - https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/globalCompositeOperation

6. **MDN: CanvasRenderingContext2D.filter** (blur, effects)
   - https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/filter

7. **GameDev Stack Exchange: Isometric Lighting** (practical Q&A)
   - https://gamedev.stackexchange.com/questions/156558/lighting-in-2d-isometric-games

8. **Godot 4.4 Isometric Lighting Tutorial** (two-layer technique)
   - https://www.connorwolf.com/post/realtime-2d-lighting-with-shadows-on-isometric-tiles-in-godot-4-4
