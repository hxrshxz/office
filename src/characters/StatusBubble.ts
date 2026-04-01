/**
 * Renders floating status bubbles above characters.
 * Shows tool usage, thinking state, or agent status.
 */

const BUBBLE_PADDING_X = 8;
const BUBBLE_PADDING_Y = 5;
const BUBBLE_RADIUS = 6;
const BUBBLE_TAIL_SIZE = 5;
const BUBBLE_BG = 'rgba(20, 20, 30, 0.82)';
const BUBBLE_TEXT_COLOR = '#ffffff';
const BUBBLE_FONT = 'bold 10px "Inter", "SF Pro", system-ui, sans-serif';
const MAX_TEXT_LENGTH = 22;

/** Truncate text to max length with ellipsis */
function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen - 1) + '…';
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
      return 'Thinking…';
    case 'reading':
      if (toolInUse) return truncateText(toolInUse, MAX_TEXT_LENGTH);
      return 'Reading…';
    case 'waiting':
      return '?';
    case 'errored':
      return '!';
    case 'walking':
      return null; // no bubble while walking
    case 'finished':
      return null; // checkmark is drawn by renderer
    case 'idle':
      if (currentTask) return truncateText(currentTask, MAX_TEXT_LENGTH);
      return null;
    default:
      return null;
  }
}

/**
 * Draw a status bubble above a character.
 *
 * @param ctx - Canvas 2D rendering context
 * @param text - Text to display in the bubble
 * @param screenX - Center X screen position (character center)
 * @param screenY - Top of character screen position
 */
export function drawBubble(
  ctx: CanvasRenderingContext2D,
  text: string,
  screenX: number,
  screenY: number,
): void {
  ctx.save();

  ctx.font = BUBBLE_FONT;
  const metrics = ctx.measureText(text);
  const textWidth = metrics.width;
  const textHeight = 10; // approximate font height

  const bubbleW = textWidth + BUBBLE_PADDING_X * 2;
  const bubbleH = textHeight + BUBBLE_PADDING_Y * 2;
  const bubbleX = screenX - bubbleW / 2;
  const bubbleY = screenY - bubbleH - BUBBLE_TAIL_SIZE;

  // Draw rounded rectangle background
  ctx.fillStyle = BUBBLE_BG;
  ctx.beginPath();
  ctx.moveTo(bubbleX + BUBBLE_RADIUS, bubbleY);
  ctx.lineTo(bubbleX + bubbleW - BUBBLE_RADIUS, bubbleY);
  ctx.quadraticCurveTo(bubbleX + bubbleW, bubbleY, bubbleX + bubbleW, bubbleY + BUBBLE_RADIUS);
  ctx.lineTo(bubbleX + bubbleW, bubbleY + bubbleH - BUBBLE_RADIUS);
  ctx.quadraticCurveTo(bubbleX + bubbleW, bubbleY + bubbleH, bubbleX + bubbleW - BUBBLE_RADIUS, bubbleY + bubbleH);
  // Tail pointing down from center
  ctx.lineTo(screenX + BUBBLE_TAIL_SIZE, bubbleY + bubbleH);
  ctx.lineTo(screenX, bubbleY + bubbleH + BUBBLE_TAIL_SIZE);
  ctx.lineTo(screenX - BUBBLE_TAIL_SIZE, bubbleY + bubbleH);
  ctx.lineTo(bubbleX + BUBBLE_RADIUS, bubbleY + bubbleH);
  ctx.quadraticCurveTo(bubbleX, bubbleY + bubbleH, bubbleX, bubbleY + bubbleH - BUBBLE_RADIUS);
  ctx.lineTo(bubbleX, bubbleY + BUBBLE_RADIUS);
  ctx.quadraticCurveTo(bubbleX, bubbleY, bubbleX + BUBBLE_RADIUS, bubbleY);
  ctx.closePath();
  ctx.fill();

  // Draw text
  ctx.fillStyle = BUBBLE_TEXT_COLOR;
  ctx.font = BUBBLE_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, screenX, bubbleY + bubbleH / 2);

  ctx.restore();
}
