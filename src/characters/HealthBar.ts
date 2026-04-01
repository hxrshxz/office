/**
 * Renders token usage health bars above characters (below status bubbles).
 * Color gradient: green (0-50%) → yellow (50-80%) → red (80-100%).
 */

const BAR_WIDTH = 40;
const BAR_HEIGHT = 4;
const BAR_BG = 'rgba(0, 0, 0, 0.6)';
const BAR_BORDER = 'rgba(255, 255, 255, 0.2)';
const BAR_BORDER_WIDTH = 0.5;

/**
 * Interpolate between two colors based on a ratio (0..1).
 */
function lerpColor(
  r1: number, g1: number, b1: number,
  r2: number, g2: number, b2: number,
  t: number,
): string {
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Get fill color based on usage percentage.
 * Green (0-50%) → Yellow (50-80%) → Red (80-100%)
 */
function getBarColor(percentage: number): string {
  if (percentage <= 0.5) {
    // Green to Yellow: 0% → 50%
    const t = percentage / 0.5;
    return lerpColor(76, 175, 80, 255, 235, 59, t); // #4CAF50 → #FFEB3B
  } else if (percentage <= 0.8) {
    // Yellow to Orange: 50% → 80%
    const t = (percentage - 0.5) / 0.3;
    return lerpColor(255, 235, 59, 255, 152, 0, t); // #FFEB3B → #FF9800
  } else {
    // Orange to Red: 80% → 100%
    const t = (percentage - 0.8) / 0.2;
    return lerpColor(255, 152, 0, 244, 67, 54, t); // #FF9800 → #F44336
  }
}

/**
 * Draw a token usage health bar.
 *
 * @param ctx - Canvas 2D rendering context
 * @param used - Context tokens used
 * @param total - Total context window size
 * @param screenX - Center X screen position
 * @param screenY - Y position for the bar (top edge)
 */
export function drawHealthBar(
  ctx: CanvasRenderingContext2D,
  used: number,
  total: number,
  screenX: number,
  screenY: number,
): void {
  if (total <= 0) return;

  const percentage = Math.min(1, Math.max(0, used / total));
  const barX = screenX - BAR_WIDTH / 2;
  const barY = screenY;

  ctx.save();

  // Background
  ctx.fillStyle = BAR_BG;
  ctx.beginPath();
  ctx.roundRect(barX, barY, BAR_WIDTH, BAR_HEIGHT, 2);
  ctx.fill();

  // Fill
  const fillWidth = BAR_WIDTH * percentage;
  if (fillWidth > 0) {
    ctx.fillStyle = getBarColor(percentage);
    ctx.beginPath();
    ctx.roundRect(barX, barY, fillWidth, BAR_HEIGHT, 2);
    ctx.fill();
  }

  // Border
  ctx.strokeStyle = BAR_BORDER;
  ctx.lineWidth = BAR_BORDER_WIDTH;
  ctx.beginPath();
  ctx.roundRect(barX, barY, BAR_WIDTH, BAR_HEIGHT, 2);
  ctx.stroke();

  ctx.restore();
}
