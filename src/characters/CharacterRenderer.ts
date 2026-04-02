import type { AgentState } from '../types';

/**
 * Canvas 2D illustrated character renderer.
 * Draws detailed people with bezier-curve bodies, gradient clothing,
 * hair styles, facial expressions, and state-specific poses.
 * Character height ~32px at scale 1.0.
 */

// ── Color palettes ──────────────────────────────────────────

/** Shirt color palette — professional office tones */
const SHIRT_COLORS = [
  '#4A7FC5', // steel blue
  '#5B8C5A', // forest green
  '#C0625E', // dusty rose
  '#7B68AE', // muted purple
  '#C28840', // warm amber
  '#4A9E9E', // teal
  '#8B6F4E', // coffee
  '#6B82A8', // slate blue
  '#A0785A', // terracotta
  '#5E7A5E', // olive
  '#9A6B8C', // mauve
  '#7A8F5E', // sage
];

/** Hair color palette */
const HAIR_COLORS = [
  '#2C1810', // dark brown
  '#4A3728', // medium brown
  '#1A1A1A', // black
  '#8B6914', // golden brown
  '#6B3A2A', // auburn
  '#3D2B1F', // espresso
  '#C4A35A', // light brown / dirty blonde
  '#7A4A3A', // chestnut
];

/** Pant color palette */
const PANT_COLORS = [
  '#3D3D4D', // charcoal
  '#2E3440', // dark navy
  '#4A4A4A', // dark gray
  '#35352E', // dark olive
  '#2E2E3A', // midnight
  '#3A3228', // dark brown
];

/** Hair style constants */
const HairStyle = {
  Short: 0,
  Medium: 1,
  Long: 2,
  Swept: 3,
} as const;
type HairStyle = (typeof HairStyle)[keyof typeof HairStyle];

const SKIN_TONE = '#F0CDA0';
const SKIN_SHADOW = '#D9B080';
const SHOE_COLOR = '#2A2A2A';
const OUTLINE_COLOR = 'rgba(30, 30, 40, 0.45)';

// ── Dimensions (scale 1.0) ─────────────────────────────────

const HEAD_RX = 4.5;  // head horizontal radius
const HEAD_RY = 5;    // head vertical radius
const NECK_H = 1;
const SHOULDER_W = 12;
const BODY_H = 9;
const WAIST_W = 9;
const ARM_LEN = 7;
const ARM_W = 2.2;
const HAND_R = 1.8;
const LEG_LEN = 7;
const LEG_W = 2.5;
const SHOE_W = 3.2;
const SHOE_H = 1.5;
const TOTAL_HEIGHT = HEAD_RY * 2 + NECK_H + BODY_H + LEG_LEN + SHOE_H; // ~30.5

// ── Deterministic hash helpers ──────────────────────────────

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

interface CharacterAppearance {
  shirtColor: string;
  shirtDark: string;
  pantColor: string;
  pantDark: string;
  hairColor: string;
  hairStyle: HairStyle;
}

function getAppearance(spriteId: string | number): CharacterAppearance {
  const h = typeof spriteId === 'number' ? spriteId : hashString(String(spriteId));
  const shirt = SHIRT_COLORS[h % SHIRT_COLORS.length];
  const pant = PANT_COLORS[(h >> 4) % PANT_COLORS.length];
  const hair = HAIR_COLORS[(h >> 8) % HAIR_COLORS.length];
  const hairStyle = ((h >> 12) % 4) as HairStyle;
  return {
    shirtColor: shirt,
    shirtDark: darkenHex(shirt, 0.22),
    pantColor: pant,
    pantDark: darkenHex(pant, 0.2),
    hairColor: hair,
    hairStyle,
  };
}

// ── Utility ─────────────────────────────────────────────────

function darkenHex(hex: string, factor: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const f = 1 - factor;
  return `rgb(${Math.round(r * f)},${Math.round(g * f)},${Math.round(b * f)})`;
}

function lightenHex(hex: string, factor: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgb(${Math.min(255, Math.round(r + (255 - r) * factor))},${Math.min(255, Math.round(g + (255 - g) * factor))},${Math.min(255, Math.round(b + (255 - b) * factor))})`;
}

function blendWithRed(hex: string, factor: number): string {
  let r: number, g: number, b: number;
  if (hex.startsWith('#')) {
    r = parseInt(hex.slice(1, 3), 16);
    g = parseInt(hex.slice(3, 5), 16);
    b = parseInt(hex.slice(5, 7), 16);
  } else {
    const m = hex.match(/\d+/g);
    if (!m) return hex;
    r = +m[0]; g = +m[1]; b = +m[2];
  }
  return `rgb(${Math.round(r + (255 - r) * factor)},${Math.round(g * (1 - factor))},${Math.round(b * (1 - factor))})`;
}

// Cache for appearances keyed by spriteId string
const appearanceCache = new Map<string, CharacterAppearance>();

function getCachedAppearance(spriteId: string | number): CharacterAppearance {
  const key = String(spriteId);
  let a = appearanceCache.get(key);
  if (!a) {
    a = getAppearance(spriteId);
    appearanceCache.set(key, a);
  }
  return a;
}

// ── Public API (signatures MUST match old file) ─────────────

/**
 * Get a deterministic color for a character based on sprite id or index.
 */
export function getCharacterColor(spriteIdOrIndex: string | number): string {
  if (typeof spriteIdOrIndex === 'number') {
    return SHIRT_COLORS[spriteIdOrIndex % SHIRT_COLORS.length];
  }
  const h = hashString(spriteIdOrIndex);
  return SHIRT_COLORS[h % SHIRT_COLORS.length];
}

/**
 * Get total character height at a given scale.
 */
export function getCharacterHeight(scale: number): number {
  return TOTAL_HEIGHT * scale;
}

/**
 * Draw a fully-illustrated character.
 *
 * @param ctx          Canvas 2D context
 * @param state        Current agent state
 * @param screenX      Screen X position (center of character feet)
 * @param screenY      Screen Y position (character feet / ground level)
 * @param bodyColor    Character body/shirt color (used as override hint; we use appearance palette)
 * @param scale        Render scale (1.0 normal, 0.8 subagent)
 * @param animTime     Continuous animation time in seconds
 * @param stateTime    Time spent in current state
 * @param spawnProgress 0..1 spawn animation (1 = fully visible)
 */
export function drawCharacter(
  ctx: CanvasRenderingContext2D,
  state: AgentState,
  screenX: number,
  screenY: number,
  bodyColor: string,
  scale: number,
  animTime: number,
  _stateTime: number,
  spawnProgress: number,
): void {
  ctx.save();

  // Spawn animation: fade + scale up
  if (spawnProgress < 1) {
    ctx.globalAlpha = spawnProgress;
    const ss = 0.3 + 0.7 * spawnProgress;
    ctx.translate(screenX, screenY);
    ctx.scale(scale * ss, scale * ss);
    ctx.translate(-screenX, -screenY);
  } else {
    ctx.translate(screenX, screenY);
    ctx.scale(scale, scale);
    ctx.translate(-screenX, -screenY);
  }

  // Resolve appearance from bodyColor (which is getCharacterColor(spriteId))
  // Find the matching index to get the full appearance
  const colorIdx = SHIRT_COLORS.indexOf(bodyColor);
  const appearance = colorIdx >= 0
    ? getCachedAppearance(colorIdx)
    : getCachedAppearance(bodyColor);

  // Ground shadow
  drawGroundShadow(ctx, screenX, screenY, state);

  // Dispatch to state-specific pose
  switch (state) {
    case 'idle':
      drawIdlePose(ctx, screenX, screenY, appearance, animTime);
      break;
    case 'walking':
      drawWalkingPose(ctx, screenX, screenY, appearance, animTime);
      break;
    case 'typing':
      drawTypingPose(ctx, screenX, screenY, appearance, animTime);
      break;
    case 'reading':
      drawReadingPose(ctx, screenX, screenY, appearance, animTime);
      break;
    case 'waiting':
      drawWaitingPose(ctx, screenX, screenY, appearance, animTime);
      break;
    case 'errored':
      drawErroredPose(ctx, screenX, screenY, appearance, animTime);
      break;
    case 'finished':
      drawFinishedPose(ctx, screenX, screenY, appearance, animTime);
      break;
  }

  ctx.restore();
}

// ── Ground shadow ───────────────────────────────────────────

function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  state: AgentState,
): void {
  ctx.save();
  const w = state === 'walking' ? 9 : 7;
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(x, y + 1, w, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ── Expression helper ───────────────────────────────────────

type Expression = 'neutral' | 'happy' | 'focused' | 'worried' | 'proud';

function expressionForState(state: AgentState): Expression {
  switch (state) {
    case 'idle': return 'happy';
    case 'typing': return 'focused';
    case 'reading': return 'focused';
    case 'waiting': return 'neutral';
    case 'errored': return 'worried';
    case 'finished': return 'proud';
    case 'walking': return 'neutral';
    default: return 'neutral';
  }
}

// ── Head drawing ────────────────────────────────────────────

function drawDetailedHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  appearance: CharacterAppearance,
  expression: Expression,
  tilt: number, // -1..1 head tilt
): void {
  ctx.save();
  if (tilt !== 0) {
    ctx.translate(x, y);
    ctx.rotate(tilt * 0.08);
    ctx.translate(-x, -y);
  }

  // Hair behind head (for long/medium styles)
  if (appearance.hairStyle === HairStyle.Long || appearance.hairStyle === HairStyle.Medium) {
    drawHairBack(ctx, x, y, appearance);
  }

  // Head shape — slightly egg-shaped using bezier
  ctx.fillStyle = SKIN_TONE;
  ctx.strokeStyle = OUTLINE_COLOR;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(x, y - HEAD_RY);
  ctx.bezierCurveTo(x + HEAD_RX + 1, y - HEAD_RY, x + HEAD_RX, y + HEAD_RY * 0.5, x, y + HEAD_RY * 0.8);
  ctx.bezierCurveTo(x - HEAD_RX, y + HEAD_RY * 0.5, x - HEAD_RX - 1, y - HEAD_RY, x, y - HEAD_RY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Face shadow — subtle jaw shadow
  ctx.fillStyle = SKIN_SHADOW;
  ctx.beginPath();
  ctx.ellipse(x, y + HEAD_RY * 0.3, HEAD_RX * 0.7, HEAD_RY * 0.35, 0, 0, Math.PI);
  ctx.fill();

  // Eyes
  const eyeY = y - 0.5;
  const eyeSpacing = 2.2;
  ctx.fillStyle = '#2A2A2A';

  if (expression === 'worried') {
    // Worried: wider eyes
    ctx.beginPath();
    ctx.ellipse(x - eyeSpacing, eyeY, 1.0, 1.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + eyeSpacing, eyeY, 1.0, 1.2, 0, 0, Math.PI * 2);
    ctx.fill();
    // Worried eyebrows (angled up-inward)
    ctx.strokeStyle = appearance.hairColor;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(x - eyeSpacing - 1.5, eyeY - 2.0);
    ctx.lineTo(x - eyeSpacing + 1, eyeY - 2.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + eyeSpacing + 1.5, eyeY - 2.0);
    ctx.lineTo(x + eyeSpacing - 1, eyeY - 2.8);
    ctx.stroke();
  } else if (expression === 'focused') {
    // Focused: slightly narrowed
    ctx.beginPath();
    ctx.ellipse(x - eyeSpacing, eyeY, 0.9, 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + eyeSpacing, eyeY, 0.9, 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Flat eyebrows
    ctx.strokeStyle = appearance.hairColor;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(x - eyeSpacing - 1.2, eyeY - 2.2);
    ctx.lineTo(x - eyeSpacing + 1.2, eyeY - 2.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + eyeSpacing - 1.2, eyeY - 2.2);
    ctx.lineTo(x + eyeSpacing + 1.2, eyeY - 2.2);
    ctx.stroke();
  } else {
    // Neutral / happy / proud: normal dot eyes
    ctx.beginPath();
    ctx.arc(x - eyeSpacing, eyeY, 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + eyeSpacing, eyeY, 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mouth
  const mouthY = y + 2.2;
  ctx.strokeStyle = '#8B5E3C';
  ctx.lineWidth = 0.6;
  ctx.lineCap = 'round';
  if (expression === 'happy' || expression === 'proud') {
    // Smile
    ctx.beginPath();
    ctx.arc(x, mouthY - 0.5, 1.5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else if (expression === 'worried') {
    // Frown
    ctx.beginPath();
    ctx.arc(x, mouthY + 1.5, 1.5, 1.15 * Math.PI, 1.85 * Math.PI);
    ctx.stroke();
  } else {
    // Neutral line
    ctx.beginPath();
    ctx.moveTo(x - 1.2, mouthY);
    ctx.lineTo(x + 1.2, mouthY);
    ctx.stroke();
  }

  // Hair on top
  drawHairTop(ctx, x, y, appearance);

  ctx.restore();
}

// ── Hair drawing ────────────────────────────────────────────

function drawHairTop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  appearance: CharacterAppearance,
): void {
  ctx.fillStyle = appearance.hairColor;
  ctx.strokeStyle = OUTLINE_COLOR;
  ctx.lineWidth = 0.4;

  const topY = y - HEAD_RY;

  switch (appearance.hairStyle) {
    case HairStyle.Short: {
      // Short cropped — cap on top
      ctx.beginPath();
      ctx.moveTo(x - HEAD_RX - 0.5, y - HEAD_RY * 0.3);
      ctx.quadraticCurveTo(x - HEAD_RX - 1.2, topY - 2, x, topY - 2.5);
      ctx.quadraticCurveTo(x + HEAD_RX + 1.2, topY - 2, x + HEAD_RX + 0.5, y - HEAD_RY * 0.3);
      ctx.lineTo(x + HEAD_RX * 0.8, y - HEAD_RY * 0.5);
      ctx.quadraticCurveTo(x, topY + 0.5, x - HEAD_RX * 0.8, y - HEAD_RY * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case HairStyle.Medium: {
      // Medium — covers ears, slight volume
      ctx.beginPath();
      ctx.moveTo(x - HEAD_RX - 1, y);
      ctx.quadraticCurveTo(x - HEAD_RX - 2, topY - 1, x, topY - 3);
      ctx.quadraticCurveTo(x + HEAD_RX + 2, topY - 1, x + HEAD_RX + 1, y);
      ctx.lineTo(x + HEAD_RX * 0.6, y - HEAD_RY * 0.2);
      ctx.quadraticCurveTo(x, topY + 1, x - HEAD_RX * 0.6, y - HEAD_RY * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case HairStyle.Long: {
      // Long — flows past ears, volume on top
      ctx.beginPath();
      ctx.moveTo(x - HEAD_RX - 1.5, y + 3);
      ctx.quadraticCurveTo(x - HEAD_RX - 2.5, topY, x, topY - 3.5);
      ctx.quadraticCurveTo(x + HEAD_RX + 2.5, topY, x + HEAD_RX + 1.5, y + 3);
      ctx.lineTo(x + HEAD_RX * 0.5, y - HEAD_RY * 0.1);
      ctx.quadraticCurveTo(x, topY + 1.5, x - HEAD_RX * 0.5, y - HEAD_RY * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case HairStyle.Swept: {
      // Side-swept — asymmetric, parted
      ctx.beginPath();
      ctx.moveTo(x - HEAD_RX - 0.5, y - HEAD_RY * 0.2);
      ctx.quadraticCurveTo(x - HEAD_RX - 1, topY - 1, x - 1, topY - 2.8);
      ctx.quadraticCurveTo(x + HEAD_RX + 2, topY - 2.5, x + HEAD_RX + 1.5, y - HEAD_RY * 0.1);
      ctx.lineTo(x + HEAD_RX * 0.6, y - HEAD_RY * 0.3);
      ctx.quadraticCurveTo(x - 1, topY + 0.5, x - HEAD_RX * 0.7, y - HEAD_RY * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
  }
}

function drawHairBack(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  appearance: CharacterAppearance,
): void {
  ctx.fillStyle = appearance.hairColor;
  if (appearance.hairStyle === HairStyle.Long) {
    // Long hair falls behind shoulders
    ctx.beginPath();
    ctx.moveTo(x - HEAD_RX - 1, y);
    ctx.quadraticCurveTo(x - HEAD_RX - 2, y + 6, x - HEAD_RX + 1, y + 10);
    ctx.lineTo(x + HEAD_RX - 1, y + 10);
    ctx.quadraticCurveTo(x + HEAD_RX + 2, y + 6, x + HEAD_RX + 1, y);
    ctx.closePath();
    ctx.fill();
  } else if (appearance.hairStyle === HairStyle.Medium) {
    // Medium hair, slight back
    ctx.beginPath();
    ctx.moveTo(x - HEAD_RX, y - 1);
    ctx.quadraticCurveTo(x - HEAD_RX - 1, y + 3, x - HEAD_RX + 1, y + 5);
    ctx.lineTo(x + HEAD_RX - 1, y + 5);
    ctx.quadraticCurveTo(x + HEAD_RX + 1, y + 3, x + HEAD_RX, y - 1);
    ctx.closePath();
    ctx.fill();
  }
}

// ── Torso drawing (with gradient) ───────────────────────────

function drawTorso(
  ctx: CanvasRenderingContext2D,
  x: number,
  topY: number,
  appearance: CharacterAppearance,
  leanX: number, // horizontal lean offset
): void {
  const halfShoulder = SHOULDER_W / 2;
  const halfWaist = WAIST_W / 2;
  const bottomY = topY + BODY_H;

  // Shirt gradient
  const grad = ctx.createLinearGradient(x, topY, x, bottomY);
  grad.addColorStop(0, lightenHex(appearance.shirtColor, 0.12));
  grad.addColorStop(0.5, appearance.shirtColor);
  grad.addColorStop(1, appearance.shirtDark);

  // Body shape — trapezoid with curved sides
  ctx.fillStyle = grad;
  ctx.strokeStyle = OUTLINE_COLOR;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(x + leanX - halfShoulder + 1, topY);
  ctx.quadraticCurveTo(x + leanX - halfShoulder - 0.5, topY + BODY_H * 0.5, x + leanX - halfWaist, bottomY);
  ctx.lineTo(x + leanX + halfWaist, bottomY);
  ctx.quadraticCurveTo(x + leanX + halfShoulder + 0.5, topY + BODY_H * 0.5, x + leanX + halfShoulder - 1, topY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Collar — small V shape at neckline
  ctx.strokeStyle = appearance.shirtDark;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(x + leanX - 2.5, topY + 0.5);
  ctx.lineTo(x + leanX, topY + 3);
  ctx.lineTo(x + leanX + 2.5, topY + 0.5);
  ctx.stroke();
}

// ── Neck ────────────────────────────────────────────────────

function drawNeck(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  h: number,
): void {
  ctx.fillStyle = SKIN_TONE;
  ctx.strokeStyle = OUTLINE_COLOR;
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.rect(x - 1.8, y, 3.6, h);
  ctx.fill();
  ctx.stroke();
}

// ── Arm drawing (thick with hand) ───────────────────────────

function drawDetailedArm(
  ctx: CanvasRenderingContext2D,
  shoulderX: number,
  shoulderY: number,
  elbowAngle: number,     // angle from shoulder to elbow
  forearmAngle: number,    // angle from elbow to hand
  upperLen: number,
  lowerLen: number,
  color: string,
  colorDark: string,
  behindBody: boolean,
): void {
  const elbowX = shoulderX + Math.sin(elbowAngle) * upperLen;
  const elbowY = shoulderY + Math.cos(elbowAngle) * upperLen;
  const handX = elbowX + Math.sin(forearmAngle) * lowerLen;
  const handY = elbowY + Math.cos(forearmAngle) * lowerLen;

  ctx.save();
  if (behindBody) ctx.globalAlpha = 0.85;

  // Upper arm
  ctx.strokeStyle = color;
  ctx.lineWidth = ARM_W;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.lineTo(elbowX, elbowY);
  ctx.stroke();

  // Forearm (slightly darker)
  ctx.strokeStyle = colorDark;
  ctx.beginPath();
  ctx.moveTo(elbowX, elbowY);
  ctx.lineTo(handX, handY);
  ctx.stroke();

  // Hand
  ctx.fillStyle = SKIN_TONE;
  ctx.strokeStyle = OUTLINE_COLOR;
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.arc(handX, handY, HAND_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

// ── Leg drawing ─────────────────────────────────────────────

function drawDetailedLeg(
  ctx: CanvasRenderingContext2D,
  hipX: number,
  hipY: number,
  kneeAngle: number,
  shinAngle: number,
  upperLen: number,
  lowerLen: number,
  pantColor: string,
  pantDark: string,
): void {
  const kneeX = hipX + Math.sin(kneeAngle) * upperLen;
  const kneeY = hipY + Math.cos(kneeAngle) * upperLen;
  const footX = kneeX + Math.sin(shinAngle) * lowerLen;
  const footY = kneeY + Math.cos(shinAngle) * lowerLen;

  // Thigh
  ctx.strokeStyle = pantColor;
  ctx.lineWidth = LEG_W;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(kneeX, kneeY);
  ctx.stroke();

  // Shin
  ctx.strokeStyle = pantDark;
  ctx.beginPath();
  ctx.moveTo(kneeX, kneeY);
  ctx.lineTo(footX, footY);
  ctx.stroke();

  // Shoe
  ctx.fillStyle = SHOE_COLOR;
  ctx.strokeStyle = OUTLINE_COLOR;
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.ellipse(footX + 0.5, footY + 0.3, SHOE_W, SHOE_H, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

// ── Standing legs pair ──────────────────────────────────────

function drawStandingLegs(
  ctx: CanvasRenderingContext2D,
  x: number,
  hipY: number,
  feetY: number,
  appearance: CharacterAppearance,
): void {
  const legLen = feetY - hipY;
  const halfUpper = legLen * 0.55;
  const halfLower = legLen * 0.45;

  // Left leg
  drawDetailedLeg(ctx, x - 2.5, hipY, -0.02, 0.02, halfUpper, halfLower,
    appearance.pantColor, appearance.pantDark);
  // Right leg
  drawDetailedLeg(ctx, x + 2.5, hipY, 0.02, -0.02, halfUpper, halfLower,
    appearance.pantColor, appearance.pantDark);
}

// ── Seated legs ─────────────────────────────────────────────

function drawSeatedLegs(
  ctx: CanvasRenderingContext2D,
  x: number,
  hipY: number,
  appearance: CharacterAppearance,
): void {
  // Legs bent forward — thighs horizontal, shins hanging down
  const thighLen = 4.5;
  const shinLen = 4;

  // Left leg — thigh going forward-left
  drawDetailedLeg(ctx, x - 2.5, hipY, -0.3, 0.8, thighLen, shinLen,
    appearance.pantColor, appearance.pantDark);
  // Right leg — thigh going forward-right
  drawDetailedLeg(ctx, x + 2.5, hipY, 0.3, 0.8, thighLen, shinLen,
    appearance.pantColor, appearance.pantDark);
}

// ── Pose drawing functions ──────────────────────────────────

function drawIdlePose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  appearance: CharacterAppearance,
  animTime: number,
): void {
  // Breathing: subtle body bob
  const breath = Math.sin(animTime * 2.0) * 0.6;

  const feetY = y;
  const hipY = feetY - LEG_LEN - SHOE_H;
  const bodyTopY = hipY - BODY_H + breath;
  const neckY = bodyTopY - NECK_H;
  const headY = neckY - HEAD_RY;

  // Legs — standing
  drawStandingLegs(ctx, x, hipY + breath, feetY, appearance);

  // Body
  drawTorso(ctx, x, bodyTopY, appearance, 0);

  // Neck
  drawNeck(ctx, x, neckY, NECK_H + 1);

  // Arms at sides
  const armShoulderY = bodyTopY + 2;
  drawDetailedArm(ctx, x - SHOULDER_W / 2, armShoulderY, -0.15, -0.1, ARM_LEN * 0.5, ARM_LEN * 0.5,
    appearance.shirtColor, appearance.shirtDark, false);
  drawDetailedArm(ctx, x + SHOULDER_W / 2, armShoulderY, 0.15, 0.1, ARM_LEN * 0.5, ARM_LEN * 0.5,
    appearance.shirtColor, appearance.shirtDark, false);

  // Head
  drawDetailedHead(ctx, x, headY, appearance, expressionForState('idle'), 0);
}

function drawWalkingPose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  appearance: CharacterAppearance,
  animTime: number,
): void {
  // Walk cycle
  const cycle = animTime * 5;
  const legSwing = Math.sin(cycle) * 0.45;
  const armSwing = Math.sin(cycle) * 0.5;
  const bob = Math.abs(Math.sin(cycle)) * 1.5;

  const feetY = y;
  const hipY = feetY - LEG_LEN - SHOE_H - bob;
  const bodyTopY = hipY - BODY_H;
  const neckY = bodyTopY - NECK_H;
  const headY = neckY - HEAD_RY;

  const upperLeg = LEG_LEN * 0.55;
  const lowerLeg = LEG_LEN * 0.45;

  // Left leg
  drawDetailedLeg(ctx, x - 2.5, hipY, legSwing, legSwing * 0.3, upperLeg, lowerLeg,
    appearance.pantColor, appearance.pantDark);
  // Right leg
  drawDetailedLeg(ctx, x + 2.5, hipY, -legSwing, -legSwing * 0.3, upperLeg, lowerLeg,
    appearance.pantColor, appearance.pantDark);

  // Body (slight lean into walk)
  const lean = Math.sin(cycle * 0.5) * 0.5;
  drawTorso(ctx, x, bodyTopY, appearance, lean);

  // Neck
  drawNeck(ctx, x + lean * 0.3, neckY, NECK_H + 1);

  // Arms swinging (opposite to legs)
  const armSY = bodyTopY + 2;
  drawDetailedArm(ctx, x - SHOULDER_W / 2 + lean, armSY, -0.2 + armSwing, armSwing * 0.4,
    ARM_LEN * 0.5, ARM_LEN * 0.5, appearance.shirtColor, appearance.shirtDark, false);
  drawDetailedArm(ctx, x + SHOULDER_W / 2 + lean, armSY, 0.2 - armSwing, -armSwing * 0.4,
    ARM_LEN * 0.5, ARM_LEN * 0.5, appearance.shirtColor, appearance.shirtDark, false);

  // Head (slight bob)
  drawDetailedHead(ctx, x + lean * 0.5, headY, appearance, 'neutral', lean * 0.2);
}

function drawTypingPose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  appearance: CharacterAppearance,
  animTime: number,
): void {
  // Seated — body is lower, legs are bent
  const seatDrop = 3; // how much lower the body sits
  const feetY = y;
  const hipY = feetY - LEG_LEN - SHOE_H + seatDrop;
  const bodyTopY = hipY - BODY_H;
  const neckY = bodyTopY - NECK_H;
  const headY = neckY - HEAD_RY;

  // Typing hand jitter
  const leftJitter = Math.sin(animTime * 10) * 0.3;
  const rightJitter = Math.cos(animTime * 10 + 1.2) * 0.3;

  // Seated legs
  drawSeatedLegs(ctx, x, hipY, appearance);

  // Body (slight forward lean)
  drawTorso(ctx, x, bodyTopY, appearance, 1);

  // Neck
  drawNeck(ctx, x + 0.5, neckY, NECK_H + 1);

  // Arms forward on keyboard
  const armSY = bodyTopY + 2.5;
  // Left arm — reaching forward-down to keyboard
  drawDetailedArm(ctx, x - SHOULDER_W / 2 + 1, armSY,
    -0.6 + leftJitter, -0.8, ARM_LEN * 0.45, ARM_LEN * 0.4,
    appearance.shirtColor, appearance.shirtDark, false);
  // Right arm
  drawDetailedArm(ctx, x + SHOULDER_W / 2 + 1, armSY,
    0.6 + rightJitter, 0.8, ARM_LEN * 0.45, ARM_LEN * 0.4,
    appearance.shirtColor, appearance.shirtDark, false);

  // Screen glow on face
  const glowAlpha = 0.08 + Math.sin(animTime * 2.5) * 0.03;
  ctx.fillStyle = `rgba(130,200,255,${glowAlpha})`;
  ctx.beginPath();
  ctx.ellipse(x + 1, bodyTopY - 2, 8, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head (leaning forward slightly)
  drawDetailedHead(ctx, x + 1, headY + 1, appearance, 'focused', 0.3);
}

function drawReadingPose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  appearance: CharacterAppearance,
  animTime: number,
): void {
  // Seated and holding a document
  const seatDrop = 3;
  const feetY = y;
  const hipY = feetY - LEG_LEN - SHOE_H + seatDrop;
  const bodyTopY = hipY - BODY_H;
  const neckY = bodyTopY - NECK_H;
  const headY = neckY - HEAD_RY;

  // Subtle reading head bob
  const headBob = Math.sin(animTime * 1.2) * 0.4;

  // Seated legs
  drawSeatedLegs(ctx, x, hipY, appearance);

  // Body
  drawTorso(ctx, x, bodyTopY, appearance, 0);

  // Neck
  drawNeck(ctx, x, neckY, NECK_H + 1);

  // Arms holding document upward in front
  const armSY = bodyTopY + 2;
  drawDetailedArm(ctx, x - SHOULDER_W / 2, armSY,
    -0.35, -0.9, ARM_LEN * 0.45, ARM_LEN * 0.35,
    appearance.shirtColor, appearance.shirtDark, false);
  drawDetailedArm(ctx, x + SHOULDER_W / 2, armSY,
    0.35, 0.9, ARM_LEN * 0.45, ARM_LEN * 0.35,
    appearance.shirtColor, appearance.shirtDark, false);

  // Document / paper
  const docX = x - 4;
  const docY = bodyTopY + BODY_H * 0.35;
  ctx.save();
  ctx.fillStyle = '#F5F0E0';
  ctx.strokeStyle = '#C8C0A8';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  // Slightly angled paper
  ctx.moveTo(docX, docY);
  ctx.lineTo(docX + 9, docY - 0.5);
  ctx.lineTo(docX + 9, docY + 6.5);
  ctx.lineTo(docX, docY + 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Text lines on doc
  ctx.strokeStyle = '#B0A890';
  ctx.lineWidth = 0.4;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(docX + 1.5, docY + 1.3 + i * 1.4);
    ctx.lineTo(docX + 7.5, docY + 1.1 + i * 1.4);
    ctx.stroke();
  }
  ctx.restore();

  // Head
  drawDetailedHead(ctx, x, headY + headBob, appearance, 'focused', headBob * 0.15);
}

function drawWaitingPose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  appearance: CharacterAppearance,
  animTime: number,
): void {
  // Standing, slow body sway, hand on chin
  const sway = Math.sin(animTime * 1.5) * 1.0;
  const chinHand = Math.sin(animTime * 0.8); // oscillate between crossed and chin

  const feetY = y;
  const hipY = feetY - LEG_LEN - SHOE_H;
  const bodyTopY = hipY - BODY_H;
  const neckY = bodyTopY - NECK_H;
  const headY = neckY - HEAD_RY;

  // Standing legs (slight sway)
  drawStandingLegs(ctx, x + sway * 0.3, hipY, feetY, appearance);

  // Body
  drawTorso(ctx, x + sway * 0.3, bodyTopY, appearance, sway * 0.2);

  // Neck
  drawNeck(ctx, x + sway * 0.3, neckY, NECK_H + 1);

  // Arms — one crossed, other to chin
  const armSY = bodyTopY + 2;
  if (chinHand > 0) {
    // Left arm crossed over body
    drawDetailedArm(ctx, x - SHOULDER_W / 2 + sway * 0.3, armSY,
      0.5, 0.8, ARM_LEN * 0.45, ARM_LEN * 0.4,
      appearance.shirtColor, appearance.shirtDark, false);
    // Right arm up to chin
    drawDetailedArm(ctx, x + SHOULDER_W / 2 + sway * 0.3, armSY,
      -0.1, -1.2, ARM_LEN * 0.45, ARM_LEN * 0.45,
      appearance.shirtColor, appearance.shirtDark, false);
  } else {
    // Both arms crossed
    drawDetailedArm(ctx, x - SHOULDER_W / 2 + sway * 0.3, armSY,
      0.4, 0.7, ARM_LEN * 0.45, ARM_LEN * 0.4,
      appearance.shirtColor, appearance.shirtDark, true);
    drawDetailedArm(ctx, x + SHOULDER_W / 2 + sway * 0.3, armSY,
      -0.4, -0.7, ARM_LEN * 0.45, ARM_LEN * 0.4,
      appearance.shirtColor, appearance.shirtDark, false);
  }

  // Waiting pulse glow
  const pulseAlpha = 0.06 + Math.sin(animTime * 2.5) * 0.04;
  const pulseR = 14 + Math.sin(animTime * 2.5) * 2;
  ctx.fillStyle = `rgba(255,200,80,${pulseAlpha})`;
  ctx.beginPath();
  ctx.arc(x + sway * 0.3, headY - 5, pulseR, 0, Math.PI * 2);
  ctx.fill();

  // Head
  drawDetailedHead(ctx, x + sway * 0.5, headY, appearance, 'neutral', sway * 0.06);
}

function drawErroredPose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  appearance: CharacterAppearance,
  animTime: number,
): void {
  // Hunched, red tint
  const hunch = 2;
  const tremble = Math.sin(animTime * 12) * 0.3;

  const feetY = y;
  const hipY = feetY - LEG_LEN - SHOE_H;
  const bodyTopY = hipY - BODY_H + hunch;
  const neckY = bodyTopY - NECK_H;
  const headY = neckY - HEAD_RY + 1;

  // Create a red-tinted appearance
  const tintedAppearance: CharacterAppearance = {
    ...appearance,
    shirtColor: blendWithRed(appearance.shirtColor, 0.3),
    shirtDark: blendWithRed(appearance.shirtDark, 0.3),
  };

  // Standing legs (tense)
  drawStandingLegs(ctx, x + tremble, hipY + hunch, feetY, appearance);

  // Body — hunched forward
  drawTorso(ctx, x + tremble, bodyTopY, tintedAppearance, 1.5 + tremble);

  // Neck
  drawNeck(ctx, x + 1 + tremble, neckY, NECK_H + 1);

  // Arms — raised in distress
  const armSY = bodyTopY + 2;
  drawDetailedArm(ctx, x - SHOULDER_W / 2 + 1 + tremble, armSY,
    -0.5 + tremble * 0.5, -0.3, ARM_LEN * 0.45, ARM_LEN * 0.4,
    tintedAppearance.shirtColor, tintedAppearance.shirtDark, false);
  drawDetailedArm(ctx, x + SHOULDER_W / 2 + 1 + tremble, armSY,
    0.5 + tremble * 0.5, 0.3, ARM_LEN * 0.45, ARM_LEN * 0.4,
    tintedAppearance.shirtColor, tintedAppearance.shirtDark, false);

  // Red tint overlay
  ctx.fillStyle = `rgba(255,40,40,0.06)`;
  ctx.beginPath();
  ctx.ellipse(x, bodyTopY + BODY_H / 2, 15, 18, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head — looking down
  drawDetailedHead(ctx, x + 1 + tremble, headY, appearance, 'worried', 0.4);

  // Exclamation mark
  const bangY = headY - HEAD_RY - 7;
  const bangAlpha = 0.8 + Math.sin(animTime * 5) * 0.2;
  ctx.fillStyle = `rgba(255,50,50,${bangAlpha})`;
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', x + 1 + tremble, bangY);
}

function drawFinishedPose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  appearance: CharacterAppearance,
  animTime: number,
): void {
  // Upright, slight lean back, proud
  const leanBack = -0.5;
  const breath = Math.sin(animTime * 1.5) * 0.3;

  const feetY = y;
  const hipY = feetY - LEG_LEN - SHOE_H;
  const bodyTopY = hipY - BODY_H + breath;
  const neckY = bodyTopY - NECK_H;
  const headY = neckY - HEAD_RY;

  // Green glow behind character
  const glowAlpha = 0.08 + Math.sin(animTime * 2) * 0.04;
  const glowR = 16 + Math.sin(animTime * 2) * 2;
  ctx.fillStyle = `rgba(76,175,80,${glowAlpha})`;
  ctx.beginPath();
  ctx.arc(x, bodyTopY + BODY_H / 2, glowR, 0, Math.PI * 2);
  ctx.fill();

  // Standing legs
  drawStandingLegs(ctx, x, hipY + breath, feetY, appearance);

  // Body — leaned back slightly
  drawTorso(ctx, x, bodyTopY, appearance, leanBack);

  // Neck
  drawNeck(ctx, x + leanBack * 0.2, neckY, NECK_H + 1);

  // Arms — relaxed, slightly out
  const armSY = bodyTopY + 2;
  drawDetailedArm(ctx, x - SHOULDER_W / 2 + leanBack, armSY,
    -0.3, -0.15, ARM_LEN * 0.5, ARM_LEN * 0.5,
    appearance.shirtColor, appearance.shirtDark, false);
  drawDetailedArm(ctx, x + SHOULDER_W / 2 + leanBack, armSY,
    0.3, 0.15, ARM_LEN * 0.5, ARM_LEN * 0.5,
    appearance.shirtColor, appearance.shirtDark, false);

  // Head — looking up proudly
  drawDetailedHead(ctx, x + leanBack * 0.3, headY, appearance, 'proud', leanBack * 0.1);

  // Green checkmark above head
  const checkY = headY - HEAD_RY - 6;
  ctx.strokeStyle = '#4CAF50';
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 3.5, checkY);
  ctx.lineTo(x - 0.5, checkY + 3);
  ctx.lineTo(x + 4.5, checkY - 3);
  ctx.stroke();
}
