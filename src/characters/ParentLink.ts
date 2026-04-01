/**
 * Renders dotted lines connecting sub-agents to their parent agents.
 */

const LINK_COLOR = 'rgba(150, 180, 255, 0.4)';
const LINK_DASH = [4, 4];
const LINK_WIDTH = 1.5;
const ENDPOINT_RADIUS = 2.5;
const ENDPOINT_COLOR = 'rgba(150, 180, 255, 0.6)';

/**
 * Draw a dotted line connecting a parent agent to a child sub-agent.
 *
 * @param ctx - Canvas 2D rendering context
 * @param parentX - Parent screen X position
 * @param parentY - Parent screen Y position (feet/base)
 * @param childX - Child screen X position
 * @param childY - Child screen Y position (feet/base)
 */
export function drawLink(
  ctx: CanvasRenderingContext2D,
  parentX: number,
  parentY: number,
  childX: number,
  childY: number,
): void {
  ctx.save();

  // Dotted line
  ctx.strokeStyle = LINK_COLOR;
  ctx.lineWidth = LINK_WIDTH;
  ctx.setLineDash(LINK_DASH);
  ctx.beginPath();
  ctx.moveTo(parentX, parentY);
  ctx.lineTo(childX, childY);
  ctx.stroke();

  // Reset dash
  ctx.setLineDash([]);

  // Small circles at endpoints
  ctx.fillStyle = ENDPOINT_COLOR;

  ctx.beginPath();
  ctx.arc(parentX, parentY, ENDPOINT_RADIUS, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(childX, childY, ENDPOINT_RADIUS, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
