# Isometric Web Projects: Visual Inspiration & Technique Extraction

> Research conducted April 2026. Focus: finding the best-looking isometric web projects and extracting techniques applicable to a Canvas 2D isometric office workspace.

---

## Top 10 Most Visually Impressive Isometric Web Projects

### 1. Pixel Agents (pablodelucca/pixel-agents)
- **URL**: https://github.com/pablodelucca/pixel-agents
- **Stars**: 5,869 | **Tech**: TypeScript, React 19, Canvas 2D, Vite
- **What it is**: VS Code extension that visualizes AI agents as pixel art characters in an isometric office. Each agent walks, sits at desks, types, and reads based on real-time activity from Claude Code sessions.

**Why it looks good:**
- Pixel-perfect rendering at integer zoom levels (no sub-pixel blur)
- BFS pathfinding creates natural-looking character movement
- Character state machine (idle -> walk -> type/read) with smooth transitions
- Modular asset system: each furniture item has its own `manifest.json` declaring sprites, rotation groups, state groups (on/off), and animation frames
- Speech bubbles and visual indicators for agent states
- Sub-agent visualization with linked parent-child characters
- Characters from JIK-A-4 Metro City sprite set (6 diverse characters)
- Lightweight game loop with Canvas 2D rendering

**Techniques to steal:**
- Manifest-based asset system for furniture (JSON per item with sprites + metadata)
- Character state machine architecture (idle/walk/type/read/wait)
- BFS pathfinding for desk assignment
- Integer-zoom-only rendering for pixel perfection
- JSONL file watching for live activity tracking
- Persistent layout saving/sharing

---

### 2. IsoCity (amilich/isometric-city)
- **URL**: https://github.com/amilich/isometric-city | https://iso-city.com
- **Stars**: 2,074 | **Tech**: Next.js, TypeScript, HTML5 Canvas
- **What it is**: Open-source isometric city building simulation with trains, planes, cars, pedestrians, economy, and zoning. Made with Cursor.

**Why it looks good:**
- Custom `CanvasIsometricGrid` rendering engine handling complex depth sorting
- Layer management system separating ground, objects, and vehicles
- Both image sprites and procedurally drawn sprites
- Dynamic vehicle simulation (cars, trains, planes, seaplanes, buses, barges)
- Pedestrian pathfinding and crowd simulation
- Smooth animations with proper depth-sorted rendering
- Mobile-friendly touch controls

**Techniques to steal:**
- Layer-based rendering architecture (ground layer, object layer, vehicle/character layer)
- Complex depth sorting algorithm for overlapping objects
- Mixed rendering: image sprites for static objects + canvas-drawn for dynamic elements
- Save/Load state management for multiple layouts
- Responsive design with touch support

---

### 3. Obelisk.js (nosir/obelisk.js)
- **URL**: https://github.com/nosir/obelisk.js
- **Stars**: 2,321 | **Tech**: JavaScript, Canvas 2D (pure pixel manipulation)
- **What it is**: Library for building isometric pixel objects. Renders bricks, cubes, pyramids, and slopes with pixel-perfect 1:2 dot arrangement (22.6-degree angle).

**Why it looks good:**
- Pixel-neat pattern: strict 1:2 pixel dot arrangement for perfect isometric lines
- NO canvas graphics API used internally - all rendering is pixel-level manipulation
- Perfect pixel alignment with no anti-aliasing artifacts
- Clean color system with automatic face shading (horizontal color generates all 3 face colors)
- Support for primitives: Cube, Brick, Pyramid, SlopeNorth/East/South/West, SideX/SideY, LineX/Y/Z

**Techniques to steal:**
- Pixel-level rendering (bypassing canvas drawImage for crisper results)
- 1:2 pixel ratio for isometric lines (2 pixels horizontal : 1 pixel vertical)
- Auto-generated face colors from a single base color (darker sides, lighter top)
- Primitive-based building blocks approach
- The GitHub Contribution Chart Isometric View Chrome Extension (inspiration for data viz)

---

### 4. IsoCity Classic (victorqribeiro/isocity)
- **URL**: https://github.com/victorqribeiro/isocity | https://victorribeiro.com/isocity
- **Stars**: 3,234 | **Tech**: JavaScript, HTML5 Canvas
- **What it is**: Simple, elegant isometric city builder. No simulation, no budget, no goals - just build. URL-encoded state means every city has a shareable link.

**Why it looks good:**
- Clean, minimal UI that doesn't compete with the isometric scene
- Kenney.nl tile assets (proven professional quality)
- URL-encoded state creates instant shareability
- Simple grid placement with immediate visual feedback
- Consistent art style with matched tile edges

**Techniques to steal:**
- URL-encoded state for shareable layouts
- Using Kenney.nl isometric tiles (free, professional, consistent style)
- Minimal UI philosophy - let the isometric scene be the star
- Simple tile placement with visual feedback

---

### 5. Bobba Client (Habbo HTML5 Clone)
- **URL**: https://github.com/Josedn/bobba_client
- **Stars**: 97 | **Tech**: TypeScript, PixiJS, React
- **What it is**: Habbo Hotel HTML5 remake with avatar imager, furniture imager, walking/sitting/waving animations, chat bubbles, and full room rendering.

**Why it looks good:**
- Built-in avatar imager with full animation states (walking, sitting, waving, blinking, speaking)
- Built-in furniture imager with particle system for depth
- "The farther elements are drawn first" - proper painter's algorithm
- Chat bubbles handled by the game engine (integrated, not overlaid)
- Furniture animations and state changes (double-click interaction)
- Full catalogue/inventory system

**Techniques to steal:**
- Avatar imager approach: generate character sprites from composable parts
- Furniture particle system for depth sorting
- In-engine chat bubbles (not DOM overlay)
- Double-click furniture interaction pattern
- Catalogue/inventory UI for office furniture

---

### 6. Scuti Renderer (Habbo Modern Engine)
- **URL**: https://github.com/mathishouis/scuti-renderer | https://scuti.netlify.app/
- **Stars**: 41 | **Tech**: TypeScript, PixiJS
- **What it is**: Modern Habbo rendering engine reproducing the room engine, furnitures, and avatars with tiles, stairs, walls, materials, and landscapes.

**Why it looks good:**
- Room camera system for panning/zooming
- Tile system with stairs support
- Wall materials and landscapes (customizable room themes)
- Floor furniture with particle effects
- Wall furniture support
- Visualization system with multiple rendering modes
- NPM-installable package with CDN support

**Techniques to steal:**
- Room camera abstraction (separate from world coordinates)
- Wall + landscape material system (themed rooms)
- Stair tiles for elevation changes
- Furniture visualization system with particles
- Modular architecture (renderer as separate npm package)

---

### 7. Eidolon (Browser-Based Isometric RPG)
- **URL**: https://dev.to/mendolatech/how-i-built-a-browser-based-isometric-rpg-with-threejs-1j82
- **Tech**: JavaScript, Three.js (vanilla, no game engine)
- **What it is**: Browser-based isometric action RPG with real dynamic lighting, shadows, and ambient occlusion.

**Why it looks good:**
- Real dynamic shadows and ambient occlusion (Three.js)
- Camera flexibility: zoom, rotation, cinematic effects
- Entity Component System (ECS) architecture for clean separation of concerns
- Aggressive frustum culling for 60fps on mobile
- Instanced meshes for repeated objects (trees, rocks)
- Object pooling for particles/effects (zero allocation during gameplay)
- GLTF asset pipeline with compression

**Techniques to steal (adapted for Canvas 2D):**
- ECS architecture for game entities (agents, furniture, tiles)
- Frustum/viewport culling: only render what the camera can see
- Object pooling for animations and particles
- Fake ambient occlusion: darker pixels where objects meet the floor
- Smooth camera transitions between areas

---

### 8. Isomer.js (Isometric Graphics Library)
- **URL**: https://jdan.github.io/isomer/
- **Stars**: ~3,500 | **Tech**: JavaScript, Canvas 2D
- **What it is**: Clean, minimal library for building 3D-looking isometric scenes with shapes, colors, and transformations. Beautiful documentation page IS the demo.

**Why it looks good:**
- Clean geometric shapes with smooth color fills
- Support for Prism, Pyramid, and custom Path shapes
- Color system with per-shape coloring
- Transform API: translate, scale, rotateZ
- Extrude paths to create 3D shapes from 2D outlines
- The documentation page itself is a masterclass in presenting isometric content

**Techniques to steal:**
- Shape extrusion (turn 2D paths into 3D isometric objects)
- Transform chaining API (translate -> scale -> rotate)
- Color per-shape system for visual variety
- Clean grid rendering with axis indicators

---

### 9. Pogicity Demo
- **URL**: https://github.com/twofactor/pogicity-demo | https://pogicity-demo.vercel.app
- **Stars**: 428 | **Tech**: TypeScript
- **What it is**: Modern isometric city simulation demo deployed on Vercel.

**Why it looks good:**
- Clean TypeScript codebase with modern tooling
- Deployed as a Vercel web app (instant access)
- Smooth animations and responsive design

---

### 10. JointJS Isometric Diagram
- **URL**: https://www.jointjs.com/demos/isometric-diagram
- **Tech**: JointJS (commercial library)
- **What it is**: Professional isometric diagram editor for creating server room, network, and infrastructure visualizations.

**Why it looks good:**
- Professional-grade isometric diagram capabilities
- Drag-and-drop interface for placing isometric elements
- Connection routing between isometric objects
- Pan/zoom with smooth interactions
- Used for actual business applications (server rooms, data centers)

**Techniques to steal:**
- Connection routing between isometric objects
- Professional drag-and-drop UX patterns
- Business-appropriate isometric visual language

---

## Technique Categories for Canvas 2D Isometric Office

### A. Rendering Techniques

| Technique | Source | Description | Difficulty |
|-----------|--------|-------------|------------|
| Pixel-level rendering | Obelisk.js | Bypass canvas drawImage, manipulate pixels directly for crispness | High |
| 1:2 pixel ratio | Obelisk.js | 2px horizontal : 1px vertical for perfect isometric lines | Low |
| Integer zoom only | Pixel Agents | Only allow zoom levels that are whole numbers to avoid blur | Low |
| Layer separation | IsoCity | Separate ground, objects, characters, UI into distinct render layers | Medium |
| Painter's algorithm depth sort | Bobba, IsoCity | Sort by (x + y) for correct overlap rendering | Medium |
| Face color auto-generation | Obelisk.js | Derive 3 face colors from 1 base color (top=light, left=mid, right=dark) | Low |
| Viewport culling | Eidolon, BSWEN | Only render tiles/objects visible on screen | Medium |
| Offscreen canvas caching | BSWEN tutorial | Cache static elements (ground tiles) on offscreen canvas, only redraw dynamic | Medium |
| Side face shading | BSWEN tutorial | Shift RGB values -20% for side faces to create depth | Low |

### B. Animation Techniques

| Technique | Source | Description | Difficulty |
|-----------|--------|-------------|------------|
| Character state machine | Pixel Agents | idle -> walk -> type -> read -> wait with smooth transitions | Medium |
| BFS pathfinding | Pixel Agents | Grid-based pathfinding for character movement | Medium |
| Eased height animations | BSWEN tutorial | easeOutCubic for tiles rising/lowering smoothly | Low |
| Frame-based sprite animation | Pixel Agents | Manifest declares animation frames per furniture state | Low |
| Object pooling | Eidolon | Pre-allocate animation/particle objects, reuse instead of allocate | Medium |
| Walking diagonal shuffle | Toxigon guide | 8-direction movement with proper isometric diagonal frames | High |

### C. Visual Polish Techniques

| Technique | Source | Description | Difficulty |
|-----------|--------|-------------|------------|
| Fake ambient occlusion | Eidolon, Toxigon | Darker pixels where objects touch the ground | Low |
| Drop shadows | Toxigon guide | Small shadow under characters at "contact" frame for grounding | Low |
| Intentional imperfection | Toxigon guide | Slightly offset objects, varied tile textures for "lived-in" feel | Low |
| Decal layers | Toxigon guide | Separate overlay for cracks/moss/details instead of unique tile variants | Medium |
| 1px neutral outline | Toxigon guide | Thin outline where similar-colored objects meet to separate them | Low |
| Exaggerated contrast | Toxigon guide | Oversaturate shadows/highlights; they look correct at small sizes | Low |
| Flip test | Toxigon guide | Flip canvas to spot inconsistencies | Low |
| Speech bubbles | Pixel Agents | In-canvas speech/status bubbles for agent communication | Medium |

### D. Architecture Patterns

| Pattern | Source | Description |
|---------|--------|-------------|
| Manifest-based assets | Pixel Agents | JSON manifest per furniture item (sprites, rotations, states, frames) |
| ECS architecture | Eidolon | Entity Component System for clean game logic separation |
| URL-encoded state | IsoCity Classic | Encode entire layout in URL for instant sharing |
| Room camera abstraction | Scuti Renderer | Camera object separate from world coordinates |
| Composable characters | Bobba Client | Generate characters from interchangeable parts (hair, body, clothes) |
| External asset directories | Pixel Agents | Load third-party asset packs from any folder |
| Adapter pattern | Pixel Agents | Agent-agnostic adapters for different AI agent sources |

---

## Open-Source Projects Worth Deep Study

### Tier 1: Must Study (directly applicable)
1. **pablodelucca/pixel-agents** - Closest to our use case. Study the game loop, canvas rendering, state machine, and asset system.
2. **nosir/obelisk.js** - Study pixel-level rendering technique and color system.
3. **amilich/isometric-city** - Study the `CanvasIsometricGrid` class for depth sorting and layer management.

### Tier 2: Valuable Reference
4. **victorqribeiro/isocity** - Study minimal implementation of isometric grid + Kenney tile integration.
5. **Josedn/bobba_client** - Study avatar imager and furniture depth system (PixiJS-based but concepts transfer).
6. **mathishouis/scuti-renderer** - Study room camera, wall/floor material system (PixiJS-based).

### Tier 3: Inspiration
7. **jdan/isomer** - Study shape API and documentation presentation style.
8. **twofactor/pogicity-demo** - Study modern TypeScript isometric codebase.
9. **MorganCaron/IsometricSass** - Study CSS-only isometric for possible UI elements.

---

## Visual Style References for "Modern Illustrated Isometric"

### Target Aesthetic
The "modern illustrated isometric" style sits between:
- **Pixel art** (Habbo, Pixel Agents) - too retro
- **3D rendered** (Eidolon, Three.js) - too heavy
- **Vector illustration** (Isomer, JointJS) - too cold

The sweet spot is:
- **Clean flat colors** with subtle gradients for depth
- **Soft shadows** (not harsh pixel shadows, not realistic blur shadows)
- **Rounded/warm shapes** rather than sharp geometric
- **Pastel or warm color palette** (think Notion, Linear design language)
- **Consistent line weight** (1-2px at standard zoom)
- **Subtle texture** on surfaces (very light noise, not flat solid fills)

### Style Inspiration Sources
1. **Kenney Isometric Assets** (https://kenney.nl/assets/tag:isometric) - Professional, clean, consistent
2. **Three.js Journey Isometric Room Challenge** winners - Creative, polished, warm
3. **Webflow "Isometric 3D Office"** (webflow.com/made-in-webflow/website/isometric-3d-office) - CSS transforms with 3D interactions
4. **Behance "Isometric Office" search results** - High-quality illustration reference
5. **Sketchfab Low-Poly Isometric Offices** - 3D reference for shapes/proportions

---

## Key Isometric Rendering Libraries & Tools

| Library | Type | Best For | License |
|---------|------|----------|---------|
| **obelisk.js** | Canvas 2D pixel | Pixel-perfect isometric primitives | MIT |
| **Isomer.js** | Canvas 2D vector | Clean geometric isometric shapes | MIT |
| **PixiJS** | WebGL/Canvas | High-performance 2D with GPU acceleration | MIT |
| **JSIso** | Canvas 2D | Tile-based isometric engine (AMD/RequireJS) | MIT |
| **IsometricSass** | CSS/SASS | CSS-only isometric without JS | MIT |
| **Three.js** | WebGL 3D | Full 3D isometric with real lighting | MIT |
| **JointJS** | SVG/Canvas | Professional diagramming with isometric views | Commercial |

---

## Concrete Techniques for Our Canvas 2D Office

### Must-Have (Phase 1)
1. **Tile-to-screen projection** with proper 2:1 ratio
2. **Depth sorting** using painter's algorithm (sort by x+y, then by z)
3. **Layer separation**: ground -> walls -> furniture -> characters -> UI
4. **Integer zoom** to avoid sub-pixel rendering artifacts
5. **Viewport culling** to only render visible tiles

### Should-Have (Phase 2)
6. **Offscreen canvas caching** for static ground tiles
7. **Character state machine** with sprite-based animation
8. **Fake ambient occlusion** (darkened pixels at object-floor boundaries)
9. **Drop shadows** under characters for grounding
10. **Smooth camera panning** with eased transitions

### Nice-to-Have (Phase 3)
11. **Manifest-based asset loading** (JSON per furniture piece)
12. **URL-encoded state** for shareable office layouts
13. **Decal/overlay system** for surface variety
14. **Particle effects** for active workstations (floating code, typing indicators)
15. **Day/night cycle** with color temperature shifts

---

## Isometric Math Quick Reference

```
// Tile to Screen (standard 2:1 isometric)
screenX = (tileX - tileY) * (tileWidth / 2) + offsetX
screenY = (tileX + tileY) * (tileHeight / 2) - (height * heightScale) + offsetY

// Screen to Tile (inverse)
tileX = (screenX / (tileWidth/2) + screenY / (tileHeight/2)) / 2
tileY = (screenY / (tileHeight/2) - screenX / (tileWidth/2)) / 2

// Depth Sort Order
depthOrder = tileX + tileY  // higher = closer to camera = rendered later

// Face Color Generation (from base color)
topFace    = baseColor                    // brightest
leftFace   = darken(baseColor, 15-20%)    // medium
rightFace  = darken(baseColor, 30-40%)    // darkest

// Isometric Angle
angle = atan(0.5) ≈ 26.565°  // true isometric is 30°, but 2:1 pixel ratio gives 26.565°
```

---

## Summary

The most impactful project to study is **Pixel Agents** - it's the closest to our use case (isometric office with animated characters) and is open source with well-documented architecture. For rendering techniques specifically, **obelisk.js** provides the gold standard for pixel-perfect Canvas 2D isometric rendering. For architecture and scale, **IsoCity** demonstrates how to handle complex depth sorting and multiple entity types in a Canvas 2D isometric world.

The visual style should aim for a middle ground between pixel art warmth and vector illustration cleanliness - using Kenney-style assets as a baseline and adding subtle shadows, ambient occlusion, and surface texture for depth.
