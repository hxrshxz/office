import type { AgentState } from '../types';

/**
 * Canvas 2D vector-drawn character renderer.
 * Draws simple illustrated people (head, body, limbs) with state-specific poses.
 * Character height ~24px at scale 1.0.
 */

// ── Color palette for agents ────────────────────────────────

const CHARACTER_COLORS = [
  '#4A90D9', // blue
  '#E06C75', // red
  '#98C379', // green
  '#D19A66', // orange
  '#C678DD', // purple
  '#56B6C2', // cyan
  '#E5C07B', // yellow
  '#BE5046', // rust
  '#61AFEF', // light blue
  '#E06C75', // coral
  '#ABB2BF', // silver
  '#D19A66', // amber
];

const SKIN_TONE = '#F5D0A9';
const SKIN_TONE_SHADOW = '#E0B88A';

/**
 * Get a deterministic color for a character based on an index or id hash.
 */
export function getCharacterColor(spriteIdOrIndex: string | number): string {
  if (typeof spriteIdOrIndex === 'number') {
    return CHARACTER_COLORS[spriteIdOrIndex % CHARACTER_COLORS.length];
  }
  // Hash the string to get a stable index
  let hash = 0;
  for (let i = 0; i < spriteIdOrIndex.length; i++) {
    hash = ((hash << 5) - hash + spriteIdOrIndex.charCodeAt(i)) | 0;
  }
  return CHARACTER_COLORS[Math.abs(hash) % CHARACTER_COLORS.length];
}

/**
 * Darken a hex color by a factor (0..1).
 */
function darkenColor(hex: string, factor: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const f = 1 - factor;
  return `rgb(${Math.round(r * f)}, ${Math.round(g * f)}, ${Math.round(b * f)})`;
}

// ── Character dimensions (at scale 1.0) ─────────────────────

const HEAD_RADIUS = 4;
const BODY_WIDTH = 8;
const BODY_HEIGHT = 8;
const LEG_LENGTH = 5;
const ARM_LENGTH = 6;
const TOTAL_HEIGHT = HEAD_RADIUS * 2 + BODY_HEIGHT + LEG_LENGTH; // ~21px + some padding

/**
 * Draw a character on the canvas.
 *
 * @param ctx - Canvas 2D context
 * @param state - Current agent state
 * @param screenX - Screen X position (center of character feet)
 * @param screenY - Screen Y position (character feet/ground level)
 * @param bodyColor - Character body/shirt color
 * @param scale - Render scale (1.0 = normal, 0.8 = subagent)
 * @param animTime - Animation time in seconds (continuous)
 * @param stateTime - Time spent in current state
 * @param spawnProgress - 0..1 for spawn animation (1 = fully visible)
 */
export function drawCharacter(
  ctx: CanvasRenderingContext2D,
  state: AgentState,
  screenX: number,
  screenY: number,
  bodyColor: string,
  scale: number,
  animTime: number,
  stateTime: number,
  spawnProgress: number,
): void {
  ctx.save();

  // Apply spawn animation (fade in + scale up)
  if (spawnProgress < 1) {
    ctx.globalAlpha = spawnProgress;
    const spawnScale = 0.3 + 0.7 * spawnProgress;
    ctx.translate(screenX, screenY);
    ctx.scale(scale * spawnScale, scale * spawnScale);
    ctx.translate(-screenX, -screenY);
  } else {
    ctx.translate(screenX, screenY);
    ctx.scale(scale, scale);
    ctx.translate(-screenX, -screenY);
  }

  // Character origin is at feet (screenX, screenY)
  // All body parts are drawn upward from this point

  switch (state) {
    case 'idle':
      drawIdlePose(ctx, screenX, screenY, bodyColor, animTime);
      break;
    case 'walking':
      drawWalkingPose(ctx, screenX, screenY, bodyColor, animTime);
      break;
    case 'typing':
      drawTypingPose(ctx, screenX, screenY, bodyColor, animTime);
      break;
    case 'reading':
      drawReadingPose(ctx, screenX, screenY, bodyColor, animTime);
      break;
    case 'waiting':
      drawWaitingPose(ctx, screenX, screenY, bodyColor, animTime);
      break;
    case 'errored':
      drawErroredPose(ctx, screenX, screenY, bodyColor, animTime);
      break;
    case 'finished':
      drawFinishedPose(ctx, screenX, screenY, bodyColor, animTime);
      break;
  }

  ctx.restore();
}

/**
 * Get the total height of a character at a given scale (for positioning overlays).
 */
export function getCharacterHeight(scale: number): number {
  return TOTAL_HEIGHT * scale;
}

// ── Pose Drawing Functions ──────────────────────────────────

function drawIdlePose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  animTime: number,
): void {
  // Subtle breathing — slight vertical bob
  const breathOffset = Math.sin(animTime * 2) * 0.5;

  const headY = y - LEG_LENGTH - BODY_HEIGHT - HEAD_RADIUS + breathOffset;
  const bodyTopY = y - LEG_LENGTH - BODY_HEIGHT + breathOffset;
  const bodyBottomY = y - LEG_LENGTH + breathOffset;

  // Legs (standing straight)
  drawLegs(ctx, x, y, 0, color);

  // Body
  drawBody(ctx, x, bodyTopY, BODY_WIDTH, BODY_HEIGHT, color);

  // Arms hanging at sides
  drawArm(ctx, x - BODY_WIDTH / 2, bodyTopY + 2, -0.2, ARM_LENGTH, color);
  drawArm(ctx, x + BODY_WIDTH / 2, bodyTopY + 2, 0.2, ARM_LENGTH, color);

  // Head
  drawHead(ctx, x, headY, HEAD_RADIUS);
}

function drawWalkingPose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  animTime: number,
): void {
  // Bobbing motion
  const bobOffset = Math.abs(Math.sin(animTime * 6)) * 2;
  const legSwing = Math.sin(animTime * 6) * 0.5;

  const headY = y - LEG_LENGTH - BODY_HEIGHT - HEAD_RADIUS - bobOffset;
  const bodyTopY = y - LEG_LENGTH - BODY_HEIGHT - bobOffset;

  // Legs (walking swing)
  ctx.save();
  ctx.strokeStyle = darkenColor(color, 0.3);
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';

  // Left leg
  const leftLegAngle = legSwing;
  ctx.beginPath();
  ctx.moveTo(x - 2, y - LEG_LENGTH - bobOffset);
  ctx.lineTo(
    x - 2 + Math.sin(leftLegAngle) * LEG_LENGTH,
    y,
  );
  ctx.stroke();

  // Right leg
  const rightLegAngle = -legSwing;
  ctx.beginPath();
  ctx.moveTo(x + 2, y - LEG_LENGTH - bobOffset);
  ctx.lineTo(
    x + 2 + Math.sin(rightLegAngle) * LEG_LENGTH,
    y,
  );
  ctx.stroke();
  ctx.restore();

  // Body
  drawBody(ctx, x, bodyTopY, BODY_WIDTH, BODY_HEIGHT, color);

  // Arms swinging (opposite to legs)
  const armSwing = Math.sin(animTime * 6) * 0.6;
  drawArm(ctx, x - BODY_WIDTH / 2, bodyTopY + 2, -0.3 - armSwing, ARM_LENGTH, color);
  drawArm(ctx, x + BODY_WIDTH / 2, bodyTopY + 2, 0.3 + armSwing, ARM_LENGTH, color);

  // Head
  drawHead(ctx, x, headY, HEAD_RADIUS);
}

function drawTypingPose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  animTime: number,
): void {
  const headY = y - LEG_LENGTH - BODY_HEIGHT - HEAD_RADIUS;
  const bodyTopY = y - LEG_LENGTH - BODY_HEIGHT;

  // Legs sitting
  drawLegs(ctx, x, y, 0, color);

  // Body
  drawBody(ctx, x, bodyTopY, BODY_WIDTH, BODY_HEIGHT, color);

  // Arms typing — alternating forward reach
  const leftArmAngle = -0.8 + Math.sin(animTime * 8) * 0.15;
  const rightArmAngle = 0.8 + Math.cos(animTime * 8 + 1) * 0.15;
  drawArm(ctx, x - BODY_WIDTH / 2, bodyTopY + 2, leftArmAngle, ARM_LENGTH * 0.7, color);
  drawArm(ctx, x + BODY_WIDTH / 2, bodyTopY + 2, rightArmAngle, ARM_LENGTH * 0.7, color);

  // Small screen glow effect
  const glowAlpha = 0.15 + Math.sin(animTime * 3) * 0.05;
  ctx.fillStyle = `rgba(100, 200, 255, ${glowAlpha})`;
  ctx.beginPath();
  ctx.arc(x, bodyTopY + BODY_HEIGHT / 2 - 2, 12, 0, Math.PI * 2);
  ctx.fill();

  // Head (slight forward lean)
  drawHead(ctx, x + 1, headY + 1, HEAD_RADIUS);
}

function drawReadingPose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  animTime: number,
): void {
  // Slight head movement (reading)
  const headBob = Math.sin(animTime * 1.5) * 0.5;

  const headY = y - LEG_LENGTH - BODY_HEIGHT - HEAD_RADIUS + headBob;
  const bodyTopY = y - LEG_LENGTH - BODY_HEIGHT;

  drawLegs(ctx, x, y, 0, color);
  drawBody(ctx, x, bodyTopY, BODY_WIDTH, BODY_HEIGHT, color);

  // Arms holding document
  drawArm(ctx, x - BODY_WIDTH / 2, bodyTopY + 2, -0.5, ARM_LENGTH * 0.65, color);
  drawArm(ctx, x + BODY_WIDTH / 2, bodyTopY + 2, 0.5, ARM_LENGTH * 0.65, color);

  // Document/paper rectangle
  ctx.fillStyle = '#f0ead6';
  ctx.strokeStyle = '#ccc';
  ctx.lineWidth = 0.5;
  const docX = x - 4;
  const docY = bodyTopY + BODY_HEIGHT / 2 - 1;
  ctx.fillRect(docX, docY, 8, 6);
  ctx.strokeRect(docX, docY, 8, 6);

  // Text lines on document
  ctx.strokeStyle = '#aaa';
  ctx.lineWidth = 0.5;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(docX + 1.5, docY + 1.5 + i * 1.5);
    ctx.lineTo(docX + 6.5, docY + 1.5 + i * 1.5);
    ctx.stroke();
  }

  drawHead(ctx, x, headY, HEAD_RADIUS);
}

function drawWaitingPose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  animTime: number,
): void {
  const headY = y - LEG_LENGTH - BODY_HEIGHT - HEAD_RADIUS;
  const bodyTopY = y - LEG_LENGTH - BODY_HEIGHT;

  drawLegs(ctx, x, y, 0, color);
  drawBody(ctx, x, bodyTopY, BODY_WIDTH, BODY_HEIGHT, color);

  // Arms crossed / at sides
  drawArm(ctx, x - BODY_WIDTH / 2, bodyTopY + 2, -0.1, ARM_LENGTH, color);
  drawArm(ctx, x + BODY_WIDTH / 2, bodyTopY + 2, 0.1, ARM_LENGTH, color);

  drawHead(ctx, x, headY, HEAD_RADIUS);

  // Pulsing glow around character
  const pulseAlpha = 0.1 + Math.sin(animTime * 3) * 0.08;
  const pulseRadius = 14 + Math.sin(animTime * 3) * 3;
  ctx.fillStyle = `rgba(255, 200, 50, ${pulseAlpha})`;
  ctx.beginPath();
  ctx.arc(x, headY - 3, pulseRadius, 0, Math.PI * 2);
  ctx.fill();
}

function drawErroredPose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  animTime: number,
): void {
  const headY = y - LEG_LENGTH - BODY_HEIGHT - HEAD_RADIUS;
  const bodyTopY = y - LEG_LENGTH - BODY_HEIGHT;

  // Red tint overlay on color
  const tintedColor = blendWithRed(color, 0.35);

  drawLegs(ctx, x, y, 0, tintedColor);
  drawBody(ctx, x, bodyTopY, BODY_WIDTH, BODY_HEIGHT, tintedColor);

  // Arms slightly raised in distress
  drawArm(ctx, x - BODY_WIDTH / 2, bodyTopY + 2, -0.5, ARM_LENGTH * 0.8, tintedColor);
  drawArm(ctx, x + BODY_WIDTH / 2, bodyTopY + 2, 0.5, ARM_LENGTH * 0.8, tintedColor);

  drawHead(ctx, x, headY, HEAD_RADIUS);

  // Exclamation mark above head
  const bangY = headY - HEAD_RADIUS - 8;
  const bangAlpha = 0.7 + Math.sin(animTime * 5) * 0.3;
  ctx.fillStyle = `rgba(255, 60, 60, ${bangAlpha})`;
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', x, bangY);
}

function drawFinishedPose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  animTime: number,
): void {
  const headY = y - LEG_LENGTH - BODY_HEIGHT - HEAD_RADIUS;
  const bodyTopY = y - LEG_LENGTH - BODY_HEIGHT;

  drawLegs(ctx, x, y, 0, color);
  drawBody(ctx, x, bodyTopY, BODY_WIDTH, BODY_HEIGHT, color);

  // Arms relaxed / slightly out
  drawArm(ctx, x - BODY_WIDTH / 2, bodyTopY + 2, -0.35, ARM_LENGTH, color);
  drawArm(ctx, x + BODY_WIDTH / 2, bodyTopY + 2, 0.35, ARM_LENGTH, color);

  drawHead(ctx, x, headY, HEAD_RADIUS);

  // Green checkmark above head
  const checkY = headY - HEAD_RADIUS - 8;
  ctx.strokeStyle = '#4CAF50';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 4, checkY);
  ctx.lineTo(x - 1, checkY + 3);
  ctx.lineTo(x + 5, checkY - 3);
  ctx.stroke();
}

// ── Shared Body Part Drawers ────────────────────────────────

function drawHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
): void {
  // Head circle
  ctx.fillStyle = SKIN_TONE;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();

  // Subtle shadow on lower half
  ctx.fillStyle = SKIN_TONE_SHADOW;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0.1 * Math.PI, 0.9 * Math.PI);
  ctx.fill();

  // Eyes (two small dots)
  ctx.fillStyle = '#333';
  ctx.beginPath();
  ctx.arc(x - 1.5, y - 0.5, 0.7, 0, Math.PI * 2);
  ctx.arc(x + 1.5, y - 0.5, 0.7, 0, Math.PI * 2);
  ctx.fill();
}

function drawBody(
  ctx: CanvasRenderingContext2D,
  x: number,
  topY: number,
  width: number,
  height: number,
  color: string,
): void {
  const halfW = width / 2;

  // Shirt/body — trapezoid shape
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - halfW + 1, topY);
  ctx.lineTo(x + halfW - 1, topY);
  ctx.lineTo(x + halfW, topY + height);
  ctx.lineTo(x - halfW, topY + height);
  ctx.closePath();
  ctx.fill();

  // Darker bottom edge
  ctx.fillStyle = darkenColor(color, 0.15);
  ctx.fillRect(x - halfW, topY + height - 2, width, 2);
}

function drawLegs(
  ctx: CanvasRenderingContext2D,
  x: number,
  feetY: number,
  spreadAngle: number,
  color: string,
): void {
  const hipY = feetY - LEG_LENGTH;
  ctx.strokeStyle = darkenColor(color, 0.3);
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';

  // Left leg
  ctx.beginPath();
  ctx.moveTo(x - 2, hipY);
  ctx.lineTo(x - 2 - Math.sin(spreadAngle) * LEG_LENGTH, feetY);
  ctx.stroke();

  // Right leg
  ctx.beginPath();
  ctx.moveTo(x + 2, hipY);
  ctx.lineTo(x + 2 + Math.sin(spreadAngle) * LEG_LENGTH, feetY);
  ctx.stroke();

  // Shoes
  ctx.fillStyle = '#444';
  ctx.beginPath();
  ctx.ellipse(x - 2 - Math.sin(spreadAngle) * LEG_LENGTH, feetY, 2.5, 1.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x + 2 + Math.sin(spreadAngle) * LEG_LENGTH, feetY, 2.5, 1.2, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawArm(
  ctx: CanvasRenderingContext2D,
  shoulderX: number,
  shoulderY: number,
  angle: number,
  length: number,
  color: string,
): void {
  const endX = shoulderX + Math.sin(angle) * length;
  const endY = shoulderY + Math.cos(angle) * length;

  ctx.strokeStyle = darkenColor(color, 0.1);
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  // Hand
  ctx.fillStyle = SKIN_TONE;
  ctx.beginPath();
  ctx.arc(endX, endY, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

/** Blend a hex color toward red by a given factor (0..1) */
function blendWithRed(hex: string, factor: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const nr = Math.round(r + (255 - r) * factor);
  const ng = Math.round(g * (1 - factor));
  const nb = Math.round(b * (1 - factor));
  return `rgb(${nr}, ${ng}, ${nb})`;
}
