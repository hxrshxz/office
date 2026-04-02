/**
 * Renders floating status bubbles above characters.
 * Frosted-glass style with state icons, smooth tails, and fade animation.
 */

const BUBBLE_PADDING_X = 10;
const BUBBLE_PADDING_Y = 5;
const BUBBLE_RADIUS = 8;
const BUBBLE_TAIL_SIZE = 5;
const BUBBLE_BG = 'rgba(15, 15, 25, 0.78)';
const BUBBLE_BG_FROST = 'rgba(40, 42, 58, 0.35)';
const BUBBLE_BORDER = 'rgba(255, 255, 255, 0.12)';
const BUBBLE_TEXT_COLOR = '#E8E8EC';
const BUBBLE_FONT = '500 9px "Inter", "SF Pro", system-ui, sans-serif';
const ICON_FONT = '10px "Inter", "SF Pro", system-ui, sans-serif';
const MAX_TEXT_LENGTH = 22;

/** Icons for each state category */
const STATE_ICONS: Record<string, { icon: string; color: string }> = {
  tool: { icon: '\u2699', color: '#8BB4E0' },     // gear ⚙
  thinking: { icon: '\u2022', color: '#C8A2F0' },  // bullet as brain dot ●
  waiting: { icon: '?', color: '#F0D080' },
  error: { icon: '!', color: '#F08080' },
  reading: { icon: '\u25A0', color: '#80C8A0' },   // small square as doc ■
};

/** Truncate text to max length with ellipsis */
function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen - 1) + '\u2026';
}

/**
 * Determine what text to show in the bubble based on agent state.
 */
export function getBubbleText(
  state: string,
  toolInUse: string | null,
  currentTask: string | null,
): string | null {
  switch (state) {
    case 'typing':
      if (toolInUse) return truncateText(toolInUse, MAX_TEXT_LENGTH);
      return 'Thinking\u2026';
    case 'reading':
      if (toolInUse) return truncateText(toolInUse, MAX_TEXT_LENGTH);
      return 'Reading\u2026';
    case 'waiting':
      return '?';
    case 'errored':
      return '!';
    case 'walking':
      return null;
    case 'finished':
      return null;
    case 'idle':
      if (currentTask) return truncateText(currentTask, MAX_TEXT_LENGTH);
      return null;
    default:
      return null;
  }
}

/**
 * Draw a frosted-glass status bubble above a character.
 *
 * @param ctx     Canvas 2D rendering context
 * @param text    Text to display in the bubble
 * @param screenX Center X screen position (character center)
 * @param screenY Top of character screen position
 */
export function drawBubble(
  ctx: CanvasRenderingContext2D,
  text: string,
  screenX: number,
  screenY: number,
): void {
  ctx.save();

  // Determine icon
  const iconCat = inferIconFromText(text);
  const iconInfo = iconCat ? STATE_ICONS[iconCat] : null;
  const iconWidth = iconInfo ? 12 : 0;

  ctx.font = BUBBLE_FONT;
  const metrics = ctx.measureText(text);
  const textWidth = metrics.width;
  const textHeight = 10;

  const bubbleW = textWidth + iconWidth + BUBBLE_PADDING_X * 2;
  const bubbleH = textHeight + BUBBLE_PADDING_Y * 2;
  const bubbleX = screenX - bubbleW / 2;
  const bubbleY = screenY - bubbleH - BUBBLE_TAIL_SIZE - 2;

  // Draw frosted-glass background with smooth rounded rect + tail
  // Outer frost layer (lighter, slightly larger for glow feel)
  ctx.fillStyle = BUBBLE_BG_FROST;
  drawBubblePath(ctx, bubbleX - 0.5, bubbleY - 0.5, bubbleW + 1, bubbleH + 1, screenX);
  ctx.fill();

  // Main dark background
  ctx.fillStyle = BUBBLE_BG;
  drawBubblePath(ctx, bubbleX, bubbleY, bubbleW, bubbleH, screenX);
  ctx.fill();

  // Subtle border
  ctx.strokeStyle = BUBBLE_BORDER;
  ctx.lineWidth = 0.6;
  drawBubblePath(ctx, bubbleX, bubbleY, bubbleW, bubbleH, screenX);
  ctx.stroke();

  // Inner highlight line on top edge
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(bubbleX + BUBBLE_RADIUS + 2, bubbleY + 1);
  ctx.lineTo(bubbleX + bubbleW - BUBBLE_RADIUS - 2, bubbleY + 1);
  ctx.stroke();

  // Draw icon if present
  let textStartX = screenX - (textWidth + iconWidth) / 2;
  if (iconInfo) {
    ctx.font = ICON_FONT;
    ctx.fillStyle = iconInfo.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(iconInfo.icon, textStartX, bubbleY + bubbleH / 2);
    textStartX += iconWidth;
  }

  // Draw text
  ctx.fillStyle = BUBBLE_TEXT_COLOR;
  ctx.font = BUBBLE_FONT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, textStartX, bubbleY + bubbleH / 2);

  ctx.restore();
}

/** Infer icon category from bubble text content */
function inferIconFromText(text: string): string | null {
  if (text === '!') return 'error';
  if (text === '?') return 'waiting';
  if (text.includes('Reading')) return 'reading';
  if (text.includes('Thinking')) return 'thinking';
  // Tool names typically contain dots, slashes, or are capitalized tool names
  if (text.includes('.') || text.includes('/') || text.includes('_')) return 'tool';
  // If it's a short task description, no icon
  return null;
}

/**
 * Draw the bubble rounded-rect path with a smooth curved tail.
 */
function drawBubblePath(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  centerX: number,
): void {
  const r = BUBBLE_RADIUS;
  const tailW = BUBBLE_TAIL_SIZE;
  const tailH = BUBBLE_TAIL_SIZE;
  const bottom = by + bh;

  ctx.beginPath();
  // Top-left corner
  ctx.moveTo(bx + r, by);
  // Top edge
  ctx.lineTo(bx + bw - r, by);
  // Top-right corner
  ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
  // Right edge
  ctx.lineTo(bx + bw, bottom - r);
  // Bottom-right corner
  ctx.quadraticCurveTo(bx + bw, bottom, bx + bw - r, bottom);
  // Bottom edge right of tail — smooth curve into tail
  ctx.lineTo(centerX + tailW, bottom);
  // Tail: curved with a quadratic going to the point and back
  ctx.quadraticCurveTo(centerX + tailW * 0.3, bottom, centerX, bottom + tailH);
  ctx.quadraticCurveTo(centerX - tailW * 0.3, bottom, centerX - tailW, bottom);
  // Bottom edge left of tail
  ctx.lineTo(bx + r, bottom);
  // Bottom-left corner
  ctx.quadraticCurveTo(bx, bottom, bx, bottom - r);
  // Left edge
  ctx.lineTo(bx, by + r);
  // Top-left corner
  ctx.quadraticCurveTo(bx, by, bx + r, by);
  ctx.closePath();
}
