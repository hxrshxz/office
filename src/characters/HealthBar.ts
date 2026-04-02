/**
 * Renders token usage health bars above characters (below status bubbles).
 * Rounded pill shape with inner glow, smooth fill animation, and token count text.
 * Color gradient: green (0-50%) -> yellow (50-80%) -> red (80-100%).
 */

const BAR_WIDTH = 40;
const BAR_HEIGHT = 5;
const BAR_RADIUS = BAR_HEIGHT / 2;
const BAR_BG = 'rgba(0, 0, 0, 0.55)';
const BAR_BORDER = 'rgba(255, 255, 255, 0.18)';
const BAR_BORDER_WIDTH = 0.6;
const TOKEN_FONT = '7px "Inter", "SF Pro", system-ui, sans-serif';
const TOKEN_COLOR = 'rgba(200, 200, 210, 0.7)';

// Smooth animation: store previous fill ratios keyed by position hash
const prevFills = new Map<string, number>();
const FILL_LERP_SPEED = 0.08; // 0..1, lower = smoother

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
 * Green (0-50%) -> Yellow (50-80%) -> Red (80-100%)
 */
function getBarColor(percentage: number): string {
  if (percentage <= 0.5) {
    const t = percentage / 0.5;
    return lerpColor(76, 175, 80, 255, 235, 59, t);
  } else if (percentage <= 0.8) {
    const t = (percentage - 0.5) / 0.3;
    return lerpColor(255, 235, 59, 255, 152, 0, t);
  } else {
    const t = (percentage - 0.8) / 0.2;
    return lerpColor(255, 152, 0, 244, 67, 54, t);
  }
}

/**
 * Get a lighter version of the bar color for the inner glow.
 */
function getBarGlowColor(percentage: number): string {
  if (percentage <= 0.5) {
    const t = percentage / 0.5;
    return lerpColor(140, 220, 140, 255, 255, 140, t);
  } else if (percentage <= 0.8) {
    const t = (percentage - 0.5) / 0.3;
    return lerpColor(255, 255, 140, 255, 200, 100, t);
  } else {
    const t = (percentage - 0.8) / 0.2;
    return lerpColor(255, 200, 100, 255, 140, 130, t);
  }
}

/** Format token count: e.g., 12345 -> "12k", 128000 -> "128k" */
function formatTokens(n: number): string {
  if (n >= 1000) return Math.round(n / 1000) + 'k';
  return String(n);
}

/**
 * Draw a token usage health bar.
 *
 * @param ctx     Canvas 2D rendering context
 * @param used    Context tokens used
 * @param total   Total context window size
 * @param screenX Center X screen position
 * @param screenY Y position for the bar (top edge)
 */
export function drawHealthBar(
  ctx: CanvasRenderingContext2D,
  used: number,
  total: number,
  screenX: number,
  screenY: number,
): void {
  if (total <= 0) return;

  const targetPercentage = Math.min(1, Math.max(0, used / total));

  // Smooth fill animation via lerp
  const posKey = `${Math.round(screenX)}_${Math.round(screenY)}`;
  const prev = prevFills.get(posKey) ?? targetPercentage;
  const smoothed = prev + (targetPercentage - prev) * FILL_LERP_SPEED;
  prevFills.set(posKey, smoothed);

  const barX = screenX - BAR_WIDTH / 2;
  const barY = screenY;

  ctx.save();

  // Background pill
  ctx.fillStyle = BAR_BG;
  ctx.beginPath();
  ctx.roundRect(barX, barY, BAR_WIDTH, BAR_HEIGHT, BAR_RADIUS);
  ctx.fill();

  // Fill pill
  const fillWidth = BAR_WIDTH * smoothed;
  if (fillWidth > 1) {
    const fillColor = getBarColor(smoothed);
    const glowColor = getBarGlowColor(smoothed);

    // Main fill
    ctx.fillStyle = fillColor;
    ctx.beginPath();
    // Clip fill to pill shape
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(barX, barY, BAR_WIDTH, BAR_HEIGHT, BAR_RADIUS);
    ctx.clip();

    // Fill rectangle (clipped to pill)
    ctx.fillStyle = fillColor;
    ctx.fillRect(barX, barY, fillWidth, BAR_HEIGHT);

    // Inner glow — bright gradient at top of fill
    const glowGrad = ctx.createLinearGradient(barX, barY, barX, barY + BAR_HEIGHT);
    glowGrad.addColorStop(0, glowColor);
    glowGrad.addColorStop(0.35, 'rgba(255,255,255,0.0)');
    glowGrad.addColorStop(1, 'rgba(0,0,0,0.15)');
    ctx.fillStyle = glowGrad;
    ctx.globalAlpha = 0.45;
    ctx.fillRect(barX, barY, fillWidth, BAR_HEIGHT);
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  // Border pill
  ctx.strokeStyle = BAR_BORDER;
  ctx.lineWidth = BAR_BORDER_WIDTH;
  ctx.beginPath();
  ctx.roundRect(barX, barY, BAR_WIDTH, BAR_HEIGHT, BAR_RADIUS);
  ctx.stroke();

  // Token count text below bar
  const tokenText = `${formatTokens(used)}/${formatTokens(total)}`;
  ctx.font = TOKEN_FONT;
  ctx.fillStyle = TOKEN_COLOR;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(tokenText, screenX, barY + BAR_HEIGHT + 1.5);

  ctx.restore();
}
