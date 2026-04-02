# AI Art Generation for Isometric Office Assets

> Research completed April 2026. Covers tools, techniques, workflows, and legal considerations for generating consistent isometric office artwork using AI image generators.

## Table of Contents

1. [Tool Comparison](#tool-comparison)
2. [Best Prompt Templates](#best-prompt-templates-for-isometric-office-assets)
3. [Consistency Strategies](#consistency-strategies)
4. [Workflow for Complete Asset Set](#workflow-for-generating-a-complete-asset-set)
5. [Post-Processing Pipeline](#post-processing-pipeline)
6. [Sprite Sheet Generation](#sprite-sheet-generation)
7. [Legal & Licensing](#legal--licensing-considerations)
8. [Recommended Approach](#recommended-approach-for-this-project)

---

## Tool Comparison

### Overview Matrix

| Tool | Isometric Quality | Consistency | Transparent BG | Cost | Best For |
|------|------------------|-------------|----------------|------|---------|
| **Midjourney v7** | 9/10 | 8/10 (with `--sref`/`--cref`) | No native support | $10-120/mo | Highest quality isometric art, style references |
| **GPT-4o (native)** | 8/10 | 7/10 (conversation memory) | Limited | $20/mo (ChatGPT Plus) | Conversational iteration, text rendering |
| **DALL-E 3** | 7/10 | 6/10 | No native support | $20/mo via ChatGPT | Quick concepts, natural language prompts |
| **Gemini 3.1 (Nano Banana Pro)** | 8/10 | 7/10 | Limited | Free tier available | Rapid prototyping, isometric infographics |
| **Stable Diffusion + ControlNet** | 8/10 | 9.5/10 (with LoRA/embeddings) | Yes (via models) | Free (local) / $0.50-3/hr (cloud) | Maximum control, production pipelines |
| **Scenario.gg** | 9/10 | 9/10 (custom models) | Yes (canvas tools) | Subscription | Purpose-built game assets, isometric tiles |
| **Leonardo.ai** | 7/10 | 7/10 | Yes (background removal) | Freemium | Quick game assets, style presets |
| **SEELE** | 7/10 | 7/10 | Yes (PNG export) | Varies | Sprite sheet generation, game-ready exports |

### Detailed Tool Analysis

#### Midjourney v7

**Strengths:**
- Best overall quality for isometric art — handles the 30-degree projection angle well
- `--sref` (style reference) locks aesthetic across generations
- `--cref` (character reference) maintains character identity (85-92% facial consistency)
- `--v 7` specifically improved orthographic/isometric projection handling
- Rich community of isometric art examples and prompt libraries

**Weaknesses:**
- No native transparent background support (requires post-processing)
- Outputs are raster only (PNG/JPG) — need vectorization
- No API for batch automation (Discord bot interaction only)
- Cannot guarantee exact pixel-level consistency

**Key Parameters for Isometric:**
- `--v 7` — best isometric projection handling
- `--ar 1:1` or `--ar 7:4` — optimal for isometric scenes
- `--s 250-500` — preserves geometric precision without distortion
- `--sref [URL]` — critical for set consistency
- `--cref [URL]` — character consistency
- `--cw 80-100` — character weight for close-ups
- `--q 2` — maximum quality

**Cost:** $10/mo (Basic), $30/mo (Standard), $60/mo (Pro with Stealth Mode)

#### GPT-4o (Native Image Generation)

**Strengths:**
- Excellent prompt understanding — follows complex isometric descriptions well
- Conversation memory maintains character continuity within a session
- Can render text on objects accurately (signs, screens, labels)
- Iterative editing: "show them from a different angle" works naturally
- Integrated with ChatGPT — can describe, critique, and regenerate in one session

**Weaknesses:**
- Consistency drops when starting new conversations
- Less geometric precision than Midjourney for strict isometric angles
- Rate-limited on image generations
- No style/character reference system like Midjourney's `--sref`/`--cref`

**Best Use:** Rapid concept exploration and iterating on individual assets with natural language.

#### DALL-E 3

**Strengths:**
- Strong prompt adherence for described scenes
- Available via API for programmatic generation
- Good at specific compositions when described precisely

**Weaknesses:**
- Lower isometric fidelity than Midjourney — sometimes introduces perspective distortion
- No reference image system for consistency
- No transparent background support
- Being superseded by GPT-4o's native generation

**Cost:** Included with ChatGPT Plus ($20/mo) or API pricing per image.

#### Gemini 3.1 (Nano Banana Pro)

**Strengths:**
- Excellent at isometric infographics and cute illustrations
- Strong text rendering capabilities
- Free tier available for experimentation
- Available through Scenario.gg for game asset workflows
- Good at maintaining consistent style within a session

**Weaknesses:**
- Newer model — less community prompt engineering knowledge
- Can be unpredictable with strict geometric constraints
- Limited fine-tuning options compared to Stable Diffusion

**Best Use:** Quick isometric infographics, cute/stylized isometric scenes, prototyping through Scenario.gg.

#### Stable Diffusion + ControlNet (via ComfyUI)

**Strengths:**
- **Maximum consistency** — custom LoRA training on 8-20 reference images achieves 90-95% consistency
- **ControlNet** for precise pose/depth/edge control
- Transparent backgrounds via inpainting models or background removal nodes
- **Fully local** — no API costs, no rate limits, full privacy
- Deterministic seeds for exact reproduction
- ComfyUI node-based workflows are shareable and version-controllable
- Can train textual inversion embeddings for specific characters
- **Civitai has isometric-specific LoRAs** (e.g., "Mobile Game Isometric Furniture XL")

**Weaknesses:**
- Requires GPU (8GB VRAM minimum, 12GB+ recommended)
- Steep learning curve for ComfyUI setup
- Training custom LoRAs takes time (hours)
- Lower baseline quality than Midjourney without fine-tuning

**Key ControlNet Models for Isometric:**
- **OpenPose** — preserves character pose while changing context
- **Canny Edge** — maintains structural details like furniture outlines
- **Depth** — controls spatial composition and isometric depth

**Recommended Workflow:**
1. Generate hero reference in Midjourney
2. Train LoRA on reference images in SD
3. Use ControlNet + LoRA for production batch generation
4. Export with transparent backgrounds

**Cost:** Free (local GPU) or $0.50-3/hr on cloud GPU services.

#### Scenario.gg

**Strengths:**
- **Purpose-built for game asset generation** — isometric tile workflow is a first-class feature
- Train custom models on 8-20 reference images for perfect style consistency
- Canvas tool for building up isometric assets layer-by-layer
- Inpainting for targeted refinements (change roof color, add details)
- Supports Nano Banana Pro, Seedream 4, Flux Kontext, and GPT-Image models
- "Edit with Prompts" for batch style-consistent modifications
- API available for pipeline automation

**Weaknesses:**
- Subscription-based pricing
- Learning curve for the custom model training workflow
- Smaller community than Midjourney

**Isometric Tile Workflow (from official docs):**
1. Prepare 8-20 reference tiles with consistent perspective/lighting
2. Train custom model on references
3. Use trained model + descriptive prompts to generate new tiles
4. Inpaint for refinements — mask specific areas, adjust materials
5. Use "Edit with Prompts" for color/style variations across sets

**Best Use:** The most complete solution for isometric game asset production at scale.

#### Leonardo.ai

**Strengths:**
- Easy to use with preset styles for game assets
- Background removal built-in
- Community-shared fine-tuned models
- Reasonable free tier

**Weaknesses:**
- Can struggle with strict isometric angles — sometimes produces perspective views
- Less precise control than Scenario.gg or ComfyUI
- Consistency across large sets is moderate

**Best Use:** Quick prototyping and individual asset generation.

---

## Best Prompt Templates for Isometric Office Assets

### Core Isometric Prompt Structure

Every isometric prompt should include these elements to prevent perspective distortion:

```
VISUAL STYLE: [flat vector / low-poly 3D / voxel art / watercolor textured] isometric illustration
GENRE: [office environment / character design / furniture asset]
SUBJECT: [detailed description]
COLOR: [3-4 dominant colors with hex codes if possible]
COMPOSITION: 30-degree isometric angle, orthographic projection
LIGHTING: soft ambient overhead, no harsh shadows
CAMERA: orthographic projection, isometric fixed
NEGATIVE: no perspective distortion, no vanishing point, no wide-angle lens
```

### Office Furniture Assets

```
Isometric office desk with computer monitor, keyboard, and coffee mug,
flat vector illustration style, 30-degree isometric angle,
orthographic projection, clean white background,
muted teal and warm gray palette, soft ambient lighting,
game asset, minimal detail, sharp edges,
no perspective, no vanishing point --v 7 --ar 1:1 --s 300
```

### Office Character (Standing)

```
VISUAL STYLE: flat vector isometric illustration
GENRE: character design
SUBJECT: professional office worker standing at desk,
  wearing blue button-down shirt and dark pants,
  medium build, brown hair in neat style,
  holding tablet device
COLOR: muted teal (#5BA5A5), warm gray (#8C8C8C), navy (#2C3E6B)
COMPOSITION: 30-degree isometric angle centered on character
LIGHTING: soft ambient diffused overhead
CAMERA: orthographic projection, isometric fixed
FORMAT: 4K, clean white background, game-ready asset
--v 7 --q 2 --ar 1:1 --s 350
```

### Office Character (Sitting at Desk)

```
VISUAL STYLE: flat vector isometric illustration
GENRE: character design, office scene
SUBJECT: software developer sitting at desk with dual monitors,
  wearing casual polo shirt, headphones around neck,
  typing on keyboard, ergonomic chair
COLOR: muted teal and coral palette with soft grays
COMPOSITION: 30-degree isometric angle, orthographic projection
LIGHTING: soft ambient, diffused overhead
CAMERA: orthographic fixed
FORMAT: digital illustration, clean white background
TAGS: isometric avatar, flat design, office character
--v 7 --q 2 --ar 1:1
```

### Complete Office Room / Environment

```
Isometric 3D office scene from aerial ultra-wide view,
open floor plan with desks, meeting room with glass walls,
potted plants, whiteboard, printer area,
4-6 employees working at various stations,
flat vector art style, warm color palette,
soft ambient lighting, orthographic projection,
30-degree isometric angle, no perspective distortion,
detailed interior design, modern tech startup aesthetic
--v 7 --ar 16:9 --s 400 --q 2
```

### Meeting Room

```
Isometric meeting room diorama,
rectangular table with 6 chairs, large screen display on wall,
whiteboard with sticky notes, glass water pitcher,
modern minimalist office design,
flat vector isometric illustration,
30-degree isometric angle, orthographic projection,
clean white background, game asset style,
muted palette: slate blue, warm beige, white
--v 7 --ar 1:1 --s 300
```

### Individual Asset (Chair, Plant, etc.)

```
Single isometric office chair, ergonomic mesh back,
flat vector illustration, 30-degree isometric angle,
orthographic projection, clean white background,
minimal style, game sprite asset,
sharp clean edges, muted gray palette
--v 7 --ar 1:1 --s 250
```

### Style Spec Block (Reusable Across All Prompts)

Based on the "Style Spec + Anchor Image" methodology for cross-generator consistency:

```
STYLE SPEC (paste this block verbatim into every prompt)

Visual identity: flat vector isometric illustration for office/workspace game
Color palette: muted teal (#5BA5A5), warm coral (#E87461), slate gray (#6B7B8D),
  off-white (#F5F2EB), navy accent (#2C3E6B). No neon, no gradients.
Lighting: soft diffused overhead at 45-degree angle from camera-left,
  gentle fill, minimal shadows. No glow, no bloom.
Perspective: strict isometric 30-degree projection, orthographic camera,
  no vanishing points, no foreshortening.
Materials: flat color fills with subtle edge highlights, clean vector edges.
  No textures, no noise, no grain.
Scale: all assets proportioned to a consistent grid (1 tile = 1 desk width).
Hard exclusions: perspective distortion, lens effects, photorealism,
  painterly strokes, gradients, watermarks, text.
```

---

## Consistency Strategies

### The Two-Layer Approach

Based on extensive research, the most effective consistency system uses two layers:

**Layer 1: Style Spec (Text, Structured)**
- A reusable text block describing color palette, lighting, perspective, materials
- Generator-agnostic — works across Midjourney, SD, DALL-E, Gemini
- Acts as a "contract" pasted into every prompt
- Includes explicit "do not" clauses to prevent model defaults

**Layer 2: Style Anchors (Images, Consistent)**
- 3-8 reference images that encode the style (not content)
- Should be "boring" — great lighting, simple geometry, minimal subjects
- In Midjourney: used via `--sref [URL]`
- In Stable Diffusion: used as LoRA training data or img2img references

### Platform-Specific Consistency Techniques

| Technique | Platform | Consistency Rate | Notes |
|-----------|----------|-----------------|-------|
| `--sref` (Style Reference) | Midjourney | 85-90% | Best single technique for style locking |
| `--cref` (Character Reference) | Midjourney v6+ | 85-92% facial | Combines with `--sref` for both |
| Seed Locking (`--seed`) | Midjourney | 75-80% | Best for subtle scenario changes |
| Custom LoRA Training | Stable Diffusion | 90-95% | Train on 15-20 reference images |
| Textual Inversion | Stable Diffusion | 85-90% | Character embedding via trigger word |
| ControlNet (Pose/Edge/Depth) | Stable Diffusion | 90-95% structural | Locks structure, not style |
| Custom Model Training | Scenario.gg | 90%+ | Train on 8-20 references |
| Conversation Memory | GPT-4o | 70-80% | Drops with new sessions |
| Description Locking | All platforms | 60-70% | Baseline — always use alongside other methods |

### The Reference Sheet Method (Professional Standard)

Create a comprehensive character reference sheet as the foundation for all generations:

1. **Essential Views:** Front, side, 3/4 angle, back, expression variations
2. **Color Palette:** Hex codes for hair, skin, clothing, accessories
3. **Proportions:** Height references, body type specifications
4. **Signature Items:** Distinctive accessories, clothing details
5. **Format:** Compile in Figma/Photoshop with annotations

**Workflow:**
1. Generate best single "hero" character image (detailed prompt, many iterations)
2. Use `--cref` to generate turnaround views from the hero image
3. Create expression and pose variations
4. Compile into formatted reference sheet with annotations
5. Use reference sheet as basis for all future generations

### Character DNA Template

Lock vocabulary across all generations — never vary terminology:

```
CHARACTER: Priya (Developer)
AGE: 28
BUILD: Medium, athletic
HAIR: Black, shoulder-length, worn loose
EYES: Dark brown, almond-shaped
SKIN: Medium brown tone
EXPRESSION: Focused, slight smile
OUTFIT: Teal (#5BA5A5) hoodie, dark jeans, white sneakers
ACCESSORIES: Silver-frame glasses, small laptop sticker on sleeve
DISTINCTIVE: Always has coffee mug nearby, slouches slightly
```

### Acceptance Test for Consistency

> "If you shuffle outputs from different generation runs into one folder, can someone pick out which run made which image? If yes, your style spec is too vague or your anchors are too content-heavy."

---

## Workflow for Generating a Complete Asset Set

### Phase 1: Foundation (Day 1)

1. **Define Asset List** — enumerate every asset needed:
   - Characters (4-6 distinct office worker types)
   - Furniture (desks, chairs, tables, shelves, plants)
   - Equipment (monitors, keyboards, printers, phones)
   - Room elements (walls, floors, windows, doors)
   - Decorative (plants, whiteboards, coffee machines)

2. **Establish Style Guide:**
   - Create the Style Spec text block
   - Define color palette (3-5 colors with hex codes)
   - Set isometric angle (30-degree standard)
   - Define lighting direction (consistent across all assets)
   - Define scale grid (e.g., 1 tile = 64px = 1 desk width)

3. **Generate Hero Asset:**
   - Create ONE perfect desk-with-character scene in Midjourney
   - Iterate 20-30 times to get the ideal version
   - This becomes the anchor for all future generations

### Phase 2: Style Lock (Day 1-2)

4. **Lock Style via References:**
   - Save hero asset URL for `--sref` in Midjourney
   - Generate 5-8 Style Anchor images (simple compositions, same aesthetic)
   - For Stable Diffusion: begin LoRA training on these anchors
   - For Scenario.gg: train custom model on 8-20 reference images

5. **Generate Character Reference Sheets:**
   - For each character, create turnaround views
   - Generate expression variations
   - Lock character DNA in text templates
   - Create reference sheets in Figma

### Phase 3: Batch Production (Day 2-4)

6. **Generate Furniture & Equipment:**
   - Use locked style with simple prompts for each item
   - Generate 4-6 variations of each, select best
   - Maintain consistent scale and lighting

7. **Generate Characters in Poses:**
   - Use `--cref` + `--sref` for each character
   - Generate sitting, standing, walking, talking poses
   - Generate interaction poses (at whiteboard, in meeting, etc.)

8. **Generate Environments:**
   - Build room compositions using consistent asset style
   - Generate floor/wall/window tile patterns

### Phase 4: Post-Processing (Day 4-5)

9. **Process all assets:**
   - Remove backgrounds (see Post-Processing Pipeline below)
   - Standardize canvas sizes
   - Create sprite sheets
   - Vectorize if needed
   - Export in required formats

### Phase 5: Quality Control (Day 5)

10. **Validate consistency:**
    - Place all assets in a single canvas
    - Check: same lighting direction, same color palette, same proportions
    - Regenerate any outliers
    - Verify transparency and edges

---

## Post-Processing Pipeline

### Background Removal

**Tools (ranked by quality):**

| Tool | Quality | Speed | Cost | Batch Support |
|------|---------|-------|------|---------------|
| **remove.bg** | 9/10 | Fast | $0.20/image or subscription | Yes, API |
| **Photoshop AI (Select Subject)** | 9/10 | Fast | Creative Cloud | Yes |
| **Recraft Remove Background** | 8/10 | Fast | Included with Recraft | Yes |
| **rembg (open source)** | 7/10 | Fast | Free | Yes, CLI |
| **GIMP (manual)** | 10/10 | Slow | Free | No |

**Recommended Pipeline:**
```bash
# Using rembg (open source, local)
pip install rembg
rembg i input.png output.png

# Batch process
rembg p input_folder/ output_folder/
```

### Vectorization (Raster to SVG)

For Canvas 2D rendering, vectors may not be necessary (raster PNGs at 2x work well). But if needed:

**Tools:**
- **Vectorizer.AI** ($10/mo) — best all-rounder, API available, 70% node reduction
- **Adobe Firefly Vector Trace** ($60/mo) — best gradient handling
- **VectorMagic** ($295 one-time) — best for batch processing
- **SVG Genie Recreate** ($3/image) — best for low-quality sources
- **Inkscape Trace Bitmap** (free) — acceptable for simple logos/icons

**Post-vectorization cleanup:**
```bash
# Use SVGO to optimize SVG output
npx svgo input.svg -o output.svg --config='{
  "plugins": [
    "convertPathData",
    "mergePaths",
    "removeUselessStrokeAndFill",
    "cleanupNumericValues"
  ]
}'
```

### Canvas Size Standardization

For a Canvas 2D isometric game, standardize all assets to a consistent grid:

```
Small items (coffee mug, phone): 32x32 or 64x64 px
Furniture (desk, chair): 128x128 or 128x96 px
Characters: 64x128 px (standing) or 96x96 px (sitting)
Room tiles: 256x256 px
Full rooms: 512x512 px or larger
```

Export at 2x resolution for Retina/HiDPI displays.

---

## Sprite Sheet Generation

### AI-Native Sprite Sheet Tools

| Tool | Output Quality | Animation Support | Price |
|------|---------------|-------------------|-------|
| **SEELE** | Good | Yes (walk cycles, idles) | Varies |
| **Scenario.gg Canvas** | Excellent | Manual frame-by-frame | Subscription |
| **ComfyUI + AnimateDiff** | Good | Yes (AI interpolation) | Free (local) |

### Manual Sprite Sheet Assembly

For isometric office assets, animated sprite sheets may not be needed. Static poses organized into a texture atlas are more practical:

**Tools:**
- **TexturePacker** — industry standard, exports JSON atlas + PNG sheet
- **Free Texture Packer** — open source alternative
- **ShoeBox** — free, simple sprite sheet packing
- **Aseprite** — pixel art focused, great for manual sheets

**Atlas Format for Canvas 2D:**
```json
{
  "frames": {
    "desk_01": { "x": 0, "y": 0, "w": 128, "h": 96 },
    "chair_01": { "x": 128, "y": 0, "w": 64, "h": 64 },
    "character_standing_01": { "x": 0, "y": 96, "w": 64, "h": 128 }
  },
  "meta": {
    "image": "office_assets.png",
    "size": { "w": 1024, "h": 1024 },
    "scale": 1
  }
}
```

### Production Pipeline for Sprite Sheets

1. **Normalize** all assets to target canvas size with consistent padding
2. **Remove backgrounds** (rembg or remove.bg)
3. **Pack** into atlas using TexturePacker with JSON metadata
4. **Optimize** PNG output (pngquant, optipng)
5. **Validate** frame dimensions and transparency
6. **Export** atlas JSON + optimized PNG

```bash
# Optimize PNG sprite sheet
pngquant --quality=85-100 --strip sprite_sheet.png
optipng -o3 sprite_sheet-fs8.png
```

---

## Legal & Licensing Considerations

### Commercial Use Summary (as of March 2026)

| Platform | Commercial Use? | Requirements | Copyright? |
|----------|----------------|-------------|-----------|
| **Midjourney** | Yes (paid plans) | Paid subscription. Companies >$1M revenue need Pro/Mega plan | Owned by user "to fullest extent under applicable law" |
| **DALL-E 3 / GPT-4o** | Yes | OpenAI assigns all rights to user (API & ChatGPT Plus) | User owns outputs, but pure AI outputs may not be copyrightable |
| **Stable Diffusion** | Generally yes | Depends on specific model license (check each) | Varies by model license |
| **Gemini** | Yes (check current terms) | Google's terms apply | Check current Google AI terms |
| **Scenario.gg** | Yes | User owns generated outputs | Per platform terms |
| **Leonardo.ai** | Yes (paid plans) | Paid subscription required | Per platform terms |

### Key Legal Considerations

1. **Pure AI outputs are NOT copyrightable in the US** (Supreme Court declined Thaler, Feb 2026). You can USE them commercially per platform license, but you cannot STOP others from copying them.

2. **Add human creativity to strengthen copyright position:**
   - Substantial editing in Photoshop/Illustrator
   - Compositing multiple AI outputs
   - Adding original hand-drawn elements
   - Using AI output as reference, then redrawing
   - The more human creative input, the stronger the copyright claim

3. **No indemnification from Midjourney** — unlike some other AI platforms, Midjourney does not protect users from third-party copyright claims.

4. **Avoid trademarked content in prompts** — never reference specific copyrighted characters or trademarked designs.

5. **Disney/Universal v. Midjourney lawsuit** (filed June 2025, trial late 2026) could fundamentally change commercial use policies.

6. **For this project:** Since assets are for a web-based workspace product:
   - Use paid subscriptions for all generation
   - Substantially modify all AI outputs before shipping
   - Don't rely on copyright protection for the raw AI art
   - Consider the AI output as "starting material" that gets human polish
   - Document your creative process for each asset

### Practical Risk Mitigation

- Use paid tiers on all platforms
- Modify outputs substantially (recolor, composite, edit, vectorize)
- Maintain generation logs (seeds, prompts, dates) for provenance
- Don't copy specific real-world office furniture brands
- Consider supplementing AI art with some hand-drawn elements

---

## Recommended Approach for This Project

### Primary Recommendation: Hybrid Midjourney + Post-Processing Pipeline

Given the need for a consistent set of isometric office assets for a Canvas 2D workspace:

#### Tier 1: Style Establishment (Midjourney v7)

- Use Midjourney to establish the visual style and generate hero assets
- Create 3-5 anchor images for the style using careful prompting
- Generate character reference sheets with `--cref` and `--sref`
- **Why Midjourney:** Highest quality isometric output, best community knowledge, style reference system is excellent for set consistency

#### Tier 2: Production Generation (Scenario.gg OR Stable Diffusion)

**Option A — Scenario.gg (Recommended if budget allows):**
- Train custom model on Midjourney hero assets
- Use Canvas for building up complex scenes layer-by-layer
- Use inpainting for targeted refinements
- Use "Edit with Prompts" for batch variations
- Pros: Purpose-built for game assets, excellent workflow
- Cons: Subscription cost

**Option B — Stable Diffusion via ComfyUI (Recommended for maximum control):**
- Train LoRA on Midjourney hero assets (15-20 images)
- Use ControlNet for structural consistency
- Batch generate with deterministic seeds
- Pros: Free, maximum control, transparent background support
- Cons: GPU required, steep learning curve

#### Tier 3: Post-Processing

1. Background removal: `rembg` (free, local, batch)
2. Canvas standardization: custom script to normalize sizes
3. Sprite sheet packing: TexturePacker (JSON atlas + PNG)
4. PNG optimization: `pngquant` + `optipng`
5. Optional vectorization: Vectorizer.AI for specific assets

### Alternative: Fully Manual Approach

If AI consistency proves too difficult for the required quality:
- Commission a freelance isometric artist to create a base set
- Use AI to generate variations/expansions
- Hand-edit all AI outputs for consistency

### Cost Estimate

| Item | Tool | Cost |
|------|------|------|
| Style establishment | Midjourney Pro | $60/mo (1 month) |
| Production generation | Scenario.gg | ~$30-50/mo (1-2 months) |
| Background removal | rembg (open source) | Free |
| Sprite packing | TexturePacker | $40 one-time |
| PNG optimization | pngquant + optipng | Free |
| **Total** | | **~$130-200** |

Or with Stable Diffusion instead of Scenario.gg: **~$60-100** (just Midjourney + free tools), assuming you have a GPU.

### File Organization

```
assets/
  isometric/
    characters/
      developer_standing.png
      developer_sitting.png
      manager_standing.png
      ...
    furniture/
      desk_standard.png
      chair_ergonomic.png
      table_meeting.png
      ...
    equipment/
      monitor_single.png
      laptop_open.png
      printer.png
      ...
    rooms/
      office_open.png
      meeting_room.png
      break_room.png
      ...
    sprites/
      office_atlas.png
      office_atlas.json
    reference/
      style_spec.md
      color_palette.json
      character_sheets/
        developer_ref.png
        manager_ref.png
```

---

## Sources & Further Reading

- [Geniea Isometric Avatar Prompts (2026)](https://www.geniea.com/prompts/isometric-avatar)
- [Scenario.gg: Build Isometric Tiles with AI](https://help.scenario.com/en/articles/build-isometric-tiles/)
- [Consistent Style Across AI Image Generators (Rephrase, 2026)](https://rephrase-it.com/blog/consistent-style-across-ai-image-generators-the-style-spec-a)
- [Character Consistency in AI Art: 7 Methods (Promptyze)](https://promptyze.com/character-consistency-in-ai-art-how-to-generate-the-same-character-across-multiple-images/)
- [ComfyUI for Game Assets (Apatero, 2025)](https://apatero.com/blog/comfyui-for-game-assets-creation-guide-2025)
- [AI Image to Sprite Sheet Generator Tutorial (2026)](https://binarytheme.com/web-and-ai-trends/ai-image-to-sprite-sheet-generator-tutorial-2026)
- [Raster to Vector: AI Vectorization Workflows (SVG Genie, 2026)](https://www.svggenie.com/blog/raster-to-vector-ai-vectorization-2026)
- [Midjourney Commercial Use Rights (Terms.Law, 2026)](https://terms.law/2026/01/15/midjourney-commercial-use-rights-complete-2026-guide/)
- [DALL-E 3 Commercial Rights (Terms.Law, 2026)](https://terms.law/ai-output-rights/dall-e/)
- [Civitai: Mobile Game Isometric Furniture XL LoRA](https://civitai.com/models/1862673/mobile-game-isometric-furniture-xl)
- [Building Isometric Worlds with Midjourney (Medium, 2026)](https://medium.com/@ruby.tw/building-isometric-worlds-with-midjourney-ai-tools-123ccd562914)
- [Midlibrary: Isometric Projection Style](https://midlibrary.io/styles/isometric-projection)
