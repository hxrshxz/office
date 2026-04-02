/**
 * sprites.ts — Procedural sprite generation for the isometric office engine.
 *
 * Generates richly detailed pre-rendered sprites on OffscreenCanvas elements
 * for every furniture type. These are drawn once and then blitted from cache
 * on each frame, giving us both visual quality AND performance.
 *
 * Each sprite is rendered at a fixed pixel size appropriate for isometric
 * display. The anchor point for drawing is bottom-center of each sprite.
 */

import type { FurnitureType } from '../types';

// ── Sprite Dimensions ────────────────────────────────────────
// Each sprite has a fixed canvas size. Anchor is bottom-center.
export const SPRITE_SIZES: Record<string, { w: number; h: number }> = {
  desk:            { w: 128, h: 96 },
  chair:           { w: 48,  h: 56 },
  plant:           { w: 56,  h: 72 },
  whiteboard:      { w: 96,  h: 80 },
  screen:          { w: 48,  h: 56 },
  bookshelf:       { w: 72,  h: 80 },
  vending_machine: { w: 56,  h: 88 },
  couch:           { w: 112, h: 72 },
  table:           { w: 128, h: 80 },
  lamp:            { w: 40,  h: 72 },
};

// ── Helper Utilities ─────────────────────────────────────────

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return [c, ctx];
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const n = parseInt(hex.replace('#', ''), 16);
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff };
}

function lighten(hex: string, amt: number): string {
  const { r, g, b } = hexToRgb(hex);
  const lr = Math.min(255, r + amt);
  const lg = Math.min(255, g + amt);
  const lb = Math.min(255, b + amt);
  return `rgb(${lr},${lg},${lb})`;
}

function darken(hex: string, amt: number): string {
  const { r, g, b } = hexToRgb(hex);
  const dr = Math.max(0, r - amt);
  const dg = Math.max(0, g - amt);
  const db = Math.max(0, b - amt);
  return `rgb(${dr},${dg},${db})`;
}

// ── Individual Sprite Generators ─────────────────────────────

function drawDeskSprite(): HTMLCanvasElement {
  const { w, h } = SPRITE_SIZES.desk;
  const [c, ctx] = makeCanvas(w, h);
  const cx = w / 2;
  const baseY = h - 8;

  // Drop shadow ellipse
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 2, 52, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Desk legs (4 thin rectangles)
  const legColor = '#6b4f33';
  ctx.fillStyle = legColor;
  ctx.fillRect(cx - 44, baseY - 28, 4, 28);
  ctx.fillRect(cx + 40, baseY - 28, 4, 28);
  ctx.fillRect(cx - 10, baseY - 26, 3, 26);
  ctx.fillRect(cx + 8, baseY - 26, 3, 26);

  // Desk surface — isometric parallelogram shape
  const surfH = 12;
  const surfY = baseY - 28;

  // Top surface with wood grain gradient
  const topGrad = ctx.createLinearGradient(cx - 54, surfY, cx + 54, surfY + surfH);
  topGrad.addColorStop(0, '#d4a873');
  topGrad.addColorStop(0.3, '#c4956a');
  topGrad.addColorStop(0.5, '#d0a06a');
  topGrad.addColorStop(0.7, '#c4956a');
  topGrad.addColorStop(1, '#b8895e');

  // Iso top face
  ctx.beginPath();
  ctx.moveTo(cx, surfY - 14);          // top
  ctx.lineTo(cx + 54, surfY);          // right
  ctx.lineTo(cx, surfY + 14);          // bottom
  ctx.lineTo(cx - 54, surfY);          // left
  ctx.closePath();
  ctx.fillStyle = topGrad;
  ctx.fill();
  ctx.strokeStyle = '#8b6b47';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Wood grain lines on surface
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.strokeStyle = '#5a3e26';
  ctx.lineWidth = 0.5;
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(cx - 40 + i * 8, surfY - 8 + Math.abs(i));
    ctx.lineTo(cx + 40 + i * 4, surfY + 8 - Math.abs(i));
    ctx.stroke();
  }
  ctx.restore();

  // Front face
  const frontGrad = ctx.createLinearGradient(cx, surfY, cx, surfY + surfH + 2);
  frontGrad.addColorStop(0, '#a87d56');
  frontGrad.addColorStop(1, '#8b6b47');
  ctx.beginPath();
  ctx.moveTo(cx, surfY + 14);
  ctx.lineTo(cx + 54, surfY);
  ctx.lineTo(cx + 54, surfY + surfH);
  ctx.lineTo(cx, surfY + 14 + surfH);
  ctx.closePath();
  ctx.fillStyle = frontGrad;
  ctx.fill();
  ctx.strokeStyle = '#7a5c3a';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Left face
  ctx.beginPath();
  ctx.moveTo(cx - 54, surfY);
  ctx.lineTo(cx, surfY + 14);
  ctx.lineTo(cx, surfY + 14 + surfH);
  ctx.lineTo(cx - 54, surfY + surfH);
  ctx.closePath();
  ctx.fillStyle = '#96704c';
  ctx.fill();
  ctx.strokeStyle = '#7a5c3a';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Keyboard (small flat rectangle on desk surface)
  ctx.save();
  ctx.globalAlpha = 0.7;
  const kbGrad = ctx.createLinearGradient(cx + 8, surfY - 2, cx + 24, surfY + 4);
  kbGrad.addColorStop(0, '#d0d0d0');
  kbGrad.addColorStop(1, '#b0b0b0');
  ctx.beginPath();
  ctx.moveTo(cx + 6, surfY - 1);
  ctx.lineTo(cx + 22, surfY - 6);
  ctx.lineTo(cx + 28, surfY - 3);
  ctx.lineTo(cx + 12, surfY + 2);
  ctx.closePath();
  ctx.fillStyle = kbGrad;
  ctx.fill();
  ctx.strokeStyle = '#888';
  ctx.lineWidth = 0.4;
  ctx.stroke();
  ctx.restore();

  // Monitor on desk
  const monX = cx - 8;
  const monY = surfY - 14;

  // Monitor stand
  ctx.fillStyle = '#555';
  ctx.fillRect(monX - 1, monY + 16, 5, 8);
  // Stand base
  ctx.fillStyle = '#444';
  ctx.beginPath();
  ctx.ellipse(monX + 1.5, monY + 24, 7, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Monitor bezel
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.3)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  const bezelGrad = ctx.createLinearGradient(monX - 14, monY - 2, monX + 14, monY + 16);
  bezelGrad.addColorStop(0, '#2a2a2a');
  bezelGrad.addColorStop(1, '#1a1a1a');
  ctx.beginPath();
  ctx.roundRect(monX - 14, monY - 2, 28, 18, 2);
  ctx.fillStyle = bezelGrad;
  ctx.fill();
  ctx.restore();

  // Screen surface with glow
  const screenGrad = ctx.createLinearGradient(monX - 11, monY + 1, monX + 11, monY + 13);
  screenGrad.addColorStop(0, '#1a2a4a');
  screenGrad.addColorStop(0.3, '#2a4a7a');
  screenGrad.addColorStop(0.7, '#3a5a8a');
  screenGrad.addColorStop(1, '#1a2a4a');
  ctx.beginPath();
  ctx.roundRect(monX - 11, monY + 1, 22, 12, 1.5);
  ctx.fillStyle = screenGrad;
  ctx.fill();

  // Screen content lines (code-like)
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = '#8af';
  ctx.lineWidth = 0.6;
  for (let i = 0; i < 4; i++) {
    const lineY = monY + 3.5 + i * 2.5;
    const lineLen = 6 + Math.random() * 10;
    ctx.beginPath();
    ctx.moveTo(monX - 8, lineY);
    ctx.lineTo(monX - 8 + lineLen, lineY);
    ctx.stroke();
  }
  ctx.restore();

  // Screen glow halo
  ctx.save();
  const glowGrad = ctx.createRadialGradient(monX, monY + 6, 2, monX, monY + 6, 20);
  glowGrad.addColorStop(0, 'rgba(100,160,255,0.12)');
  glowGrad.addColorStop(1, 'rgba(100,160,255,0)');
  ctx.fillStyle = glowGrad;
  ctx.fillRect(monX - 22, monY - 8, 44, 30);
  ctx.restore();

  return c;
}

function drawChairSprite(): HTMLCanvasElement {
  const { w, h } = SPRITE_SIZES.chair;
  const [c, ctx] = makeCanvas(w, h);
  const cx = w / 2;
  const baseY = h - 6;

  // Drop shadow
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(cx, baseY, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Chair wheels (5 small circles in star pattern)
  const wheelR = 2;
  const wheelDist = 10;
  ctx.fillStyle = '#333';
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 - Math.PI / 2;
    const wx = cx + Math.cos(angle) * wheelDist;
    const wy = baseY - 2 + Math.sin(angle) * (wheelDist * 0.4);
    ctx.beginPath();
    ctx.arc(wx, wy, wheelR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Chair post
  ctx.fillStyle = '#555';
  ctx.fillRect(cx - 2, baseY - 22, 4, 20);

  // Gas cylinder detail
  const cylGrad = ctx.createLinearGradient(cx - 3, baseY - 12, cx + 3, baseY - 12);
  cylGrad.addColorStop(0, '#777');
  cylGrad.addColorStop(0.5, '#999');
  cylGrad.addColorStop(1, '#666');
  ctx.fillStyle = cylGrad;
  ctx.fillRect(cx - 3, baseY - 14, 6, 6);

  // Seat cushion
  const seatY = baseY - 24;
  const seatGrad = ctx.createRadialGradient(cx, seatY, 0, cx, seatY, 16);
  seatGrad.addColorStop(0, '#505050');
  seatGrad.addColorStop(0.7, '#3a3a3a');
  seatGrad.addColorStop(1, '#2a2a2a');
  ctx.beginPath();
  ctx.ellipse(cx, seatY, 16, 8, 0, 0, Math.PI * 2);
  ctx.fillStyle = seatGrad;
  ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Seat padding lines
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.moveTo(cx - 8, seatY);
  ctx.lineTo(cx + 8, seatY);
  ctx.stroke();
  ctx.restore();

  // Backrest
  const backY = seatY - 16;
  const backGrad = ctx.createLinearGradient(cx, backY, cx, seatY - 4);
  backGrad.addColorStop(0, '#484848');
  backGrad.addColorStop(1, '#353535');
  ctx.beginPath();
  ctx.roundRect(cx - 12, backY, 24, 14, 4);
  ctx.fillStyle = backGrad;
  ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Backrest lumbar detail
  ctx.save();
  ctx.globalAlpha = 0.1;
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.moveTo(cx - 8, backY + 5);
  ctx.quadraticCurveTo(cx, backY + 3, cx + 8, backY + 5);
  ctx.stroke();
  ctx.moveTo(cx - 8, backY + 9);
  ctx.quadraticCurveTo(cx, backY + 7, cx + 8, backY + 9);
  ctx.stroke();
  ctx.restore();

  return c;
}

function drawPlantSprite(): HTMLCanvasElement {
  const { w, h } = SPRITE_SIZES.plant;
  const [c, ctx] = makeCanvas(w, h);
  const cx = w / 2;
  const baseY = h - 6;

  // Drop shadow
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(cx, baseY, 12, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Pot body with terracotta gradient
  const potTop = baseY - 22;
  const potGrad = ctx.createLinearGradient(cx - 10, potTop, cx + 10, baseY);
  potGrad.addColorStop(0, '#d47a3b');
  potGrad.addColorStop(0.4, '#c4713b');
  potGrad.addColorStop(1, '#a85a2a');
  ctx.beginPath();
  ctx.moveTo(cx - 11, potTop);
  ctx.lineTo(cx + 11, potTop);
  ctx.lineTo(cx + 9, baseY - 2);
  ctx.lineTo(cx - 9, baseY - 2);
  ctx.closePath();
  ctx.fillStyle = potGrad;
  ctx.fill();
  ctx.strokeStyle = '#8a4a20';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Pot rim
  ctx.beginPath();
  ctx.ellipse(cx, potTop, 12, 4, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#d98a50';
  ctx.fill();
  ctx.strokeStyle = '#a85a2a';
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Soil visible in pot
  ctx.beginPath();
  ctx.ellipse(cx, potTop, 10, 3, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#4a3520';
  ctx.fill();

  // Stem
  ctx.strokeStyle = '#3a7a3a';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx, potTop - 2);
  ctx.quadraticCurveTo(cx - 2, potTop - 14, cx, potTop - 22);
  ctx.stroke();

  // Secondary stems
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, potTop - 10);
  ctx.quadraticCurveTo(cx - 10, potTop - 18, cx - 14, potTop - 22);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, potTop - 8);
  ctx.quadraticCurveTo(cx + 8, potTop - 16, cx + 12, potTop - 20);
  ctx.stroke();

  // Foliage leaves — layered ellipses with gradients
  const leaves: Array<{ dx: number; dy: number; rx: number; ry: number; rot: number; color: string }> = [
    { dx: 0, dy: -36, rx: 14, ry: 10, rot: 0, color: '#3aa55d' },
    { dx: -10, dy: -30, rx: 11, ry: 8, rot: -0.3, color: '#2d8a4e' },
    { dx: 10, dy: -32, rx: 11, ry: 8, rot: 0.3, color: '#35994f' },
    { dx: -6, dy: -24, rx: 9, ry: 7, rot: -0.2, color: '#4cc06c' },
    { dx: 6, dy: -26, rx: 9, ry: 7, rot: 0.15, color: '#3ba55d' },
    { dx: 0, dy: -42, rx: 10, ry: 7, rot: 0, color: '#45b862' },
    { dx: -14, dy: -36, rx: 8, ry: 6, rot: -0.5, color: '#2d8a4e' },
    { dx: 14, dy: -38, rx: 8, ry: 6, rot: 0.5, color: '#35994f' },
  ];

  for (const leaf of leaves) {
    ctx.save();
    ctx.translate(cx + leaf.dx, baseY + leaf.dy);
    ctx.rotate(leaf.rot);
    const leafGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, leaf.rx);
    leafGrad.addColorStop(0, lighten(leaf.color, 20));
    leafGrad.addColorStop(0.6, leaf.color);
    leafGrad.addColorStop(1, darken(leaf.color, 25));
    ctx.beginPath();
    ctx.ellipse(0, 0, leaf.rx, leaf.ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = leafGrad;
    ctx.fill();
    ctx.restore();
  }

  // Leaf vein details
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.strokeStyle = '#1a5a2a';
  ctx.lineWidth = 0.4;
  for (const leaf of leaves.slice(0, 4)) {
    ctx.beginPath();
    ctx.moveTo(cx + leaf.dx - leaf.rx * 0.5, baseY + leaf.dy);
    ctx.lineTo(cx + leaf.dx + leaf.rx * 0.5, baseY + leaf.dy);
    ctx.stroke();
  }
  ctx.restore();

  return c;
}

function drawWhiteboardSprite(): HTMLCanvasElement {
  const { w, h } = SPRITE_SIZES.whiteboard;
  const [c, ctx] = makeCanvas(w, h);
  const cx = w / 2;
  const baseY = h - 8;

  // Drop shadow
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(cx, baseY, 20, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Stand legs (A-frame style)
  ctx.strokeStyle = '#aaa';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 24, baseY);
  ctx.lineTo(cx - 16, baseY - 50);
  ctx.moveTo(cx + 24, baseY);
  ctx.lineTo(cx + 16, baseY - 50);
  ctx.stroke();

  // Cross brace
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 20, baseY - 20);
  ctx.lineTo(cx + 20, baseY - 20);
  ctx.stroke();

  // Board frame (metallic look)
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.2)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 3;
  const frameGrad = ctx.createLinearGradient(cx - 38, 0, cx + 38, 0);
  frameGrad.addColorStop(0, '#888');
  frameGrad.addColorStop(0.5, '#aaa');
  frameGrad.addColorStop(1, '#888');
  ctx.beginPath();
  ctx.roundRect(cx - 38, baseY - 56, 76, 42, 2);
  ctx.fillStyle = frameGrad;
  ctx.fill();
  ctx.restore();

  // White surface
  const boardGrad = ctx.createLinearGradient(cx, baseY - 54, cx, baseY - 16);
  boardGrad.addColorStop(0, '#ffffff');
  boardGrad.addColorStop(0.5, '#f8f8fa');
  boardGrad.addColorStop(1, '#f0f0f2');
  ctx.beginPath();
  ctx.roundRect(cx - 35, baseY - 54, 70, 38, 1);
  ctx.fillStyle = boardGrad;
  ctx.fill();
  ctx.strokeStyle = '#ccc';
  ctx.lineWidth = 0.5;
  ctx.stroke();

  // Whiteboard content — diagram-like scribbles
  ctx.save();
  ctx.globalAlpha = 0.3;

  // Blue text lines
  ctx.strokeStyle = '#3355cc';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 26, baseY - 46);
  ctx.lineTo(cx + 10, baseY - 46);
  ctx.moveTo(cx - 26, baseY - 42);
  ctx.lineTo(cx + 4, baseY - 42);
  ctx.moveTo(cx - 26, baseY - 38);
  ctx.lineTo(cx - 6, baseY - 38);
  ctx.stroke();

  // Red circle (diagram)
  ctx.strokeStyle = '#cc3333';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx + 20, baseY - 42, 6, 0, Math.PI * 2);
  ctx.stroke();

  // Green checkmark
  ctx.strokeStyle = '#33aa55';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 20, baseY - 28);
  ctx.lineTo(cx - 16, baseY - 24);
  ctx.lineTo(cx - 8, baseY - 32);
  ctx.stroke();

  // Arrow
  ctx.strokeStyle = '#3355cc';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, baseY - 28);
  ctx.lineTo(cx + 20, baseY - 28);
  ctx.lineTo(cx + 17, baseY - 31);
  ctx.moveTo(cx + 20, baseY - 28);
  ctx.lineTo(cx + 17, baseY - 25);
  ctx.stroke();

  ctx.restore();

  // Marker tray at bottom
  ctx.fillStyle = '#bbb';
  ctx.fillRect(cx - 30, baseY - 16, 60, 3);

  // Markers on tray
  const markerColors = ['#cc3333', '#3355cc', '#33aa55', '#333'];
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = markerColors[i];
    ctx.fillRect(cx - 22 + i * 12, baseY - 18, 8, 2);
  }

  return c;
}

function drawScreenSprite(): HTMLCanvasElement {
  const { w, h } = SPRITE_SIZES.screen;
  const [c, ctx] = makeCanvas(w, h);
  const cx = w / 2;
  const baseY = h - 6;

  // Drop shadow
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(cx, baseY, 12, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Stand base
  ctx.fillStyle = '#444';
  ctx.beginPath();
  ctx.ellipse(cx, baseY - 2, 10, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Stand post
  const postGrad = ctx.createLinearGradient(cx - 3, 0, cx + 3, 0);
  postGrad.addColorStop(0, '#666');
  postGrad.addColorStop(0.5, '#888');
  postGrad.addColorStop(1, '#555');
  ctx.fillStyle = postGrad;
  ctx.fillRect(cx - 3, baseY - 14, 6, 12);

  // Monitor bezel
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  const bezelGrad = ctx.createLinearGradient(cx - 18, baseY - 42, cx + 18, baseY - 14);
  bezelGrad.addColorStop(0, '#2a2a2a');
  bezelGrad.addColorStop(1, '#1a1a1a');
  ctx.beginPath();
  ctx.roundRect(cx - 18, baseY - 42, 36, 28, 2.5);
  ctx.fillStyle = bezelGrad;
  ctx.fill();
  ctx.restore();

  // Screen
  const scrGrad = ctx.createLinearGradient(cx - 15, baseY - 39, cx + 15, baseY - 17);
  scrGrad.addColorStop(0, '#1a2a4a');
  scrGrad.addColorStop(0.4, '#2a4a7a');
  scrGrad.addColorStop(0.8, '#3a5a8a');
  scrGrad.addColorStop(1, '#1a2a4a');
  ctx.beginPath();
  ctx.roundRect(cx - 15, baseY - 39, 30, 22, 1.5);
  ctx.fillStyle = scrGrad;
  ctx.fill();

  // Screen content (code lines)
  ctx.save();
  ctx.globalAlpha = 0.4;
  const lineColors = ['#8af', '#afa', '#ffa', '#f8a'];
  for (let i = 0; i < 6; i++) {
    const lineY = baseY - 37 + i * 3.2;
    const lineLen = 8 + Math.random() * 14;
    ctx.strokeStyle = lineColors[i % lineColors.length];
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(cx - 12, lineY);
    ctx.lineTo(cx - 12 + lineLen, lineY);
    ctx.stroke();
  }
  ctx.restore();

  // Screen glow
  ctx.save();
  const glowGrad = ctx.createRadialGradient(cx, baseY - 28, 3, cx, baseY - 28, 24);
  glowGrad.addColorStop(0, 'rgba(100,160,255,0.1)');
  glowGrad.addColorStop(1, 'rgba(100,160,255,0)');
  ctx.fillStyle = glowGrad;
  ctx.fillRect(cx - 26, baseY - 46, 52, 38);
  ctx.restore();

  // Power LED
  ctx.fillStyle = '#4f8';
  ctx.beginPath();
  ctx.arc(cx, baseY - 15, 1, 0, Math.PI * 2);
  ctx.fill();

  return c;
}

function drawBookshelfSprite(): HTMLCanvasElement {
  const { w, h } = SPRITE_SIZES.bookshelf;
  const [c, ctx] = makeCanvas(w, h);
  const cx = w / 2;
  const baseY = h - 6;

  // Drop shadow
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(cx, baseY, 24, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Main body with wood gradient
  const bodyGrad = ctx.createLinearGradient(cx - 28, baseY - 66, cx + 28, baseY);
  bodyGrad.addColorStop(0, '#9a7b57');
  bodyGrad.addColorStop(0.5, '#8b6b47');
  bodyGrad.addColorStop(1, '#6b4f33');
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.2)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 3;
  ctx.beginPath();
  ctx.roundRect(cx - 28, baseY - 66, 56, 66, 2);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = '#5a3e26';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // Shelf dividers
  const shelves = 4;
  const shelfInner = 62;
  ctx.strokeStyle = '#5a3e26';
  ctx.lineWidth = 1.2;
  for (let i = 1; i <= shelves; i++) {
    const sy = baseY - 66 + i * (shelfInner / (shelves + 1));
    ctx.beginPath();
    ctx.moveTo(cx - 26, sy);
    ctx.lineTo(cx + 26, sy);
    ctx.stroke();

    // Shelf depth highlight
    ctx.save();
    ctx.globalAlpha = 0.15;
    ctx.fillStyle = '#000';
    ctx.fillRect(cx - 26, sy, 52, 2);
    ctx.restore();
  }

  // Books on each shelf — randomized heights, widths, and colors
  const bookColors = [
    '#c04040', '#4060b0', '#40a050', '#d0a030',
    '#8050a0', '#d06030', '#308090', '#a04080',
    '#606060', '#b0703a',
  ];
  // Use a seeded-ish approach for consistent look
  let colorIdx = 0;
  for (let shelf = 0; shelf <= shelves; shelf++) {
    const shelfTop = baseY - 66 + shelf * (shelfInner / (shelves + 1)) + 2;
    const shelfBot = baseY - 66 + (shelf + 1) * (shelfInner / (shelves + 1)) - 1;
    const maxBookH = shelfBot - shelfTop;

    let bx = cx - 24;
    while (bx < cx + 22) {
      const bw = 3 + (colorIdx * 7 + shelf * 3) % 4;
      const bh = maxBookH - (colorIdx % 3);
      const by = shelfBot - bh;

      const bookColor = bookColors[colorIdx % bookColors.length];

      // Book body
      const bookGrad = ctx.createLinearGradient(bx, by, bx + bw, by);
      bookGrad.addColorStop(0, lighten(bookColor, 15));
      bookGrad.addColorStop(1, darken(bookColor, 10));
      ctx.fillStyle = bookGrad;
      ctx.fillRect(bx, by, bw, bh);

      // Book spine highlight
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#fff';
      ctx.fillRect(bx, by, 1, bh);
      ctx.restore();

      // Book spine line
      ctx.save();
      ctx.globalAlpha = 0.2;
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      ctx.moveTo(bx + bw, by);
      ctx.lineTo(bx + bw, by + bh);
      ctx.stroke();
      ctx.restore();

      bx += bw + 1.2;
      colorIdx++;
    }
  }

  // Top decorative edge
  ctx.fillStyle = '#7a5c3a';
  ctx.fillRect(cx - 28, baseY - 66, 56, 2);

  return c;
}

function drawVendingMachineSprite(): HTMLCanvasElement {
  const { w, h } = SPRITE_SIZES.vending_machine;
  const [c, ctx] = makeCanvas(w, h);
  const cx = w / 2;
  const baseY = h - 6;

  // Drop shadow
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(cx, baseY, 18, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Main body
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 3;
  const bodyGrad = ctx.createLinearGradient(cx - 20, baseY - 74, cx + 20, baseY);
  bodyGrad.addColorStop(0, '#e8e8ec');
  bodyGrad.addColorStop(0.5, '#dcdce0');
  bodyGrad.addColorStop(1, '#c8c8cc');
  ctx.beginPath();
  ctx.roundRect(cx - 20, baseY - 74, 40, 74, 3);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = '#aaa';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // Display window (top half — lit up)
  const winGrad = ctx.createLinearGradient(cx, baseY - 70, cx, baseY - 34);
  winGrad.addColorStop(0, '#1a3a5c');
  winGrad.addColorStop(0.5, '#2a5a8c');
  winGrad.addColorStop(1, '#1a4060');
  ctx.beginPath();
  ctx.roundRect(cx - 16, baseY - 70, 32, 36, 2);
  ctx.fillStyle = winGrad;
  ctx.fill();

  // Interior glow
  ctx.save();
  const intGlow = ctx.createRadialGradient(cx, baseY - 52, 2, cx, baseY - 52, 18);
  intGlow.addColorStop(0, 'rgba(180,220,255,0.15)');
  intGlow.addColorStop(1, 'rgba(180,220,255,0)');
  ctx.fillStyle = intGlow;
  ctx.fillRect(cx - 16, baseY - 70, 32, 36);
  ctx.restore();

  // Product rows (cans/bottles)
  const productColors = ['#ff4444', '#44cc44', '#4488ff', '#ffaa00', '#ff66aa', '#44dddd'];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) {
      const px = cx - 10 + col * 9;
      const py = baseY - 66 + row * 8;
      const pColor = productColors[(row * 3 + col) % productColors.length];

      // Small can shape
      ctx.fillStyle = pColor;
      ctx.beginPath();
      ctx.roundRect(px - 2.5, py, 5, 6, 1);
      ctx.fill();

      // Can highlight
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#fff';
      ctx.fillRect(px - 2, py + 1, 1.5, 4);
      ctx.restore();
    }
  }

  // Shelf lines
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 0.5;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(cx - 14, baseY - 66 + i * 8);
    ctx.lineTo(cx + 14, baseY - 66 + i * 8);
    ctx.stroke();
  }

  // Control panel (lower section)
  const panelGrad = ctx.createLinearGradient(cx, baseY - 30, cx, baseY - 8);
  panelGrad.addColorStop(0, '#bbbbc0');
  panelGrad.addColorStop(1, '#a0a0a5');
  ctx.fillStyle = panelGrad;
  ctx.beginPath();
  ctx.roundRect(cx - 14, baseY - 30, 28, 22, 1.5);
  ctx.fill();
  ctx.strokeStyle = '#999';
  ctx.lineWidth = 0.5;
  ctx.stroke();

  // Buttons (3x2 grid)
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      ctx.fillStyle = '#777';
      ctx.beginPath();
      ctx.roundRect(cx - 10 + col * 8, baseY - 27 + row * 8, 5, 5, 1);
      ctx.fill();
      ctx.strokeStyle = '#666';
      ctx.lineWidth = 0.3;
      ctx.stroke();
    }
  }

  // Coin slot
  ctx.fillStyle = '#555';
  ctx.beginPath();
  ctx.roundRect(cx + 12, baseY - 26, 3, 8, 1);
  ctx.fill();

  // Dispenser slot
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.roundRect(cx - 12, baseY - 6, 24, 4, 1);
  ctx.fill();

  // Brand label (simple colored rectangle at top)
  ctx.save();
  ctx.globalAlpha = 0.5;
  const labelGrad = ctx.createLinearGradient(cx - 10, baseY - 74, cx + 10, baseY - 74);
  labelGrad.addColorStop(0, '#cc3333');
  labelGrad.addColorStop(1, '#aa2222');
  ctx.fillStyle = labelGrad;
  ctx.fillRect(cx - 10, baseY - 74, 20, 3);
  ctx.restore();

  return c;
}

function drawCouchSprite(): HTMLCanvasElement {
  const { w, h } = SPRITE_SIZES.couch;
  const [c, ctx] = makeCanvas(w, h);
  const cx = w / 2;
  const baseY = h - 8;

  // Drop shadow
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(cx, baseY, 44, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Short legs
  ctx.fillStyle = '#3a3a3a';
  for (const lx of [cx - 38, cx - 12, cx + 12, cx + 38]) {
    ctx.fillRect(lx - 2, baseY - 6, 4, 6);
  }

  const couchW = 88;
  const couchH = 28;
  const couchTop = baseY - 6 - couchH;

  // Back rest
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.15)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  const backGrad = ctx.createLinearGradient(cx, couchTop - 14, cx, couchTop + 8);
  backGrad.addColorStop(0, '#5a6a8a');
  backGrad.addColorStop(1, '#4a5a7a');
  ctx.beginPath();
  ctx.roundRect(cx - couchW / 2 + 4, couchTop - 14, couchW - 8, couchH - 6, 5);
  ctx.fillStyle = backGrad;
  ctx.fill();
  ctx.strokeStyle = '#3a4a6a';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();

  // Back cushion quilting
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.strokeStyle = '#1a2a4a';
  ctx.lineWidth = 0.5;
  for (let i = 1; i < 3; i++) {
    const dx = (couchW / 3) * i - couchW / 2;
    ctx.beginPath();
    ctx.moveTo(cx + dx, couchTop - 12);
    ctx.lineTo(cx + dx, couchTop + 8);
    ctx.stroke();
  }
  ctx.restore();

  // Seat cushions
  const seatGrad = ctx.createLinearGradient(cx, couchTop + 4, cx, baseY - 6);
  seatGrad.addColorStop(0, '#6a7a9a');
  seatGrad.addColorStop(1, '#5a6a8a');

  // Draw 3 separate cushions
  const cushionW = (couchW - 12) / 3;
  for (let i = 0; i < 3; i++) {
    const cushX = cx - couchW / 2 + 6 + i * (cushionW + 1);
    ctx.beginPath();
    ctx.roundRect(cushX, couchTop + 6, cushionW - 1, couchH / 2 + 2, 3);
    ctx.fillStyle = seatGrad;
    ctx.fill();
    ctx.strokeStyle = '#4a5a7a';
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  // Armrests
  for (const side of [-1, 1]) {
    const armX = cx + side * (couchW / 2) - (side > 0 ? 6 : 0);
    const armGrad = ctx.createLinearGradient(armX, couchTop - 8, armX, baseY - 6);
    armGrad.addColorStop(0, '#4a5a7a');
    armGrad.addColorStop(1, '#3a4a6a');
    ctx.beginPath();
    ctx.roundRect(armX, couchTop - 8, 6, couchH + 8, 3);
    ctx.fillStyle = armGrad;
    ctx.fill();
    ctx.strokeStyle = '#3a4a6a';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  // Cushion crease highlights
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 3; i++) {
    const cushX = cx - couchW / 2 + 8 + i * (cushionW + 1);
    ctx.beginPath();
    ctx.ellipse(cushX + cushionW / 2 - 1, couchTop + 10, cushionW / 3, 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  return c;
}

function drawTableSprite(): HTMLCanvasElement {
  const { w, h } = SPRITE_SIZES.table;
  const [c, ctx] = makeCanvas(w, h);
  const cx = w / 2;
  const baseY = h - 8;

  // Drop shadow
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 2, 50, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Table legs
  ctx.fillStyle = '#a09070';
  ctx.fillRect(cx - 46, baseY - 20, 4, 22);
  ctx.fillRect(cx + 42, baseY - 20, 4, 22);
  ctx.fillRect(cx - 8, baseY - 18, 3, 20);
  ctx.fillRect(cx + 6, baseY - 18, 3, 20);

  // Leg highlights
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.fillStyle = '#fff';
  ctx.fillRect(cx - 46, baseY - 20, 1.5, 22);
  ctx.fillRect(cx + 42, baseY - 20, 1.5, 22);
  ctx.restore();

  // Tabletop — isometric parallelogram
  const surfY = baseY - 22;

  // Top face
  const topGrad = ctx.createLinearGradient(cx - 52, surfY - 12, cx + 52, surfY + 12);
  topGrad.addColorStop(0, '#e0d0b4');
  topGrad.addColorStop(0.3, '#d4c4a8');
  topGrad.addColorStop(0.6, '#daceaf');
  topGrad.addColorStop(1, '#c8b898');
  ctx.beginPath();
  ctx.moveTo(cx, surfY - 12);
  ctx.lineTo(cx + 52, surfY);
  ctx.lineTo(cx, surfY + 12);
  ctx.lineTo(cx - 52, surfY);
  ctx.closePath();
  ctx.fillStyle = topGrad;
  ctx.fill();
  ctx.strokeStyle = '#a09070';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Wood grain on surface
  ctx.save();
  ctx.globalAlpha = 0.06;
  ctx.strokeStyle = '#6a5030';
  ctx.lineWidth = 0.4;
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(cx - 38 + i * 7, surfY - 8 + Math.abs(i) * 0.5);
    ctx.lineTo(cx + 38 + i * 3, surfY + 8 - Math.abs(i) * 0.5);
    ctx.stroke();
  }
  ctx.restore();

  // Front face
  const frontGrad = ctx.createLinearGradient(cx, surfY, cx, surfY + 10);
  frontGrad.addColorStop(0, '#c0b090');
  frontGrad.addColorStop(1, '#a89878');
  ctx.beginPath();
  ctx.moveTo(cx, surfY + 12);
  ctx.lineTo(cx + 52, surfY);
  ctx.lineTo(cx + 52, surfY + 8);
  ctx.lineTo(cx, surfY + 20);
  ctx.closePath();
  ctx.fillStyle = frontGrad;
  ctx.fill();
  ctx.strokeStyle = '#a09070';
  ctx.lineWidth = 0.5;
  ctx.stroke();

  // Left face
  ctx.beginPath();
  ctx.moveTo(cx - 52, surfY);
  ctx.lineTo(cx, surfY + 12);
  ctx.lineTo(cx, surfY + 20);
  ctx.lineTo(cx - 52, surfY + 8);
  ctx.closePath();
  ctx.fillStyle = '#b0a088';
  ctx.fill();
  ctx.strokeStyle = '#a09070';
  ctx.lineWidth = 0.5;
  ctx.stroke();

  return c;
}

function drawLampSprite(): HTMLCanvasElement {
  const { w, h } = SPRITE_SIZES.lamp;
  const [c, ctx] = makeCanvas(w, h);
  const cx = w / 2;
  const baseY = h - 6;

  // Drop shadow
  ctx.save();
  ctx.globalAlpha = 0.1;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(cx, baseY, 8, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Base
  ctx.fillStyle = '#555';
  ctx.beginPath();
  ctx.ellipse(cx, baseY - 2, 8, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#444';
  ctx.lineWidth = 0.5;
  ctx.stroke();

  // Base top highlight
  ctx.save();
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = '#999';
  ctx.beginPath();
  ctx.ellipse(cx, baseY - 3, 6, 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Pole
  const poleGrad = ctx.createLinearGradient(cx - 2, 0, cx + 2, 0);
  poleGrad.addColorStop(0, '#777');
  poleGrad.addColorStop(0.5, '#999');
  poleGrad.addColorStop(1, '#666');
  ctx.fillStyle = poleGrad;
  ctx.fillRect(cx - 1.5, baseY - 48, 3, 46);

  // Light glow (behind shade)
  ctx.save();
  const glowGrad = ctx.createRadialGradient(cx, baseY - 42, 2, cx, baseY - 38, 18);
  glowGrad.addColorStop(0, 'rgba(255,248,200,0.25)');
  glowGrad.addColorStop(0.5, 'rgba(255,248,200,0.08)');
  glowGrad.addColorStop(1, 'rgba(255,248,200,0)');
  ctx.fillStyle = glowGrad;
  ctx.beginPath();
  ctx.arc(cx, baseY - 38, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Lamp shade
  const shadeGrad = ctx.createLinearGradient(cx, baseY - 56, cx, baseY - 42);
  shadeGrad.addColorStop(0, '#fff8e0');
  shadeGrad.addColorStop(0.5, '#f0e8c8');
  shadeGrad.addColorStop(1, '#e0d8a8');
  ctx.beginPath();
  ctx.moveTo(cx - 12, baseY - 42);
  ctx.lineTo(cx + 12, baseY - 42);
  ctx.lineTo(cx + 8, baseY - 56);
  ctx.lineTo(cx - 8, baseY - 56);
  ctx.closePath();
  ctx.fillStyle = shadeGrad;
  ctx.fill();
  ctx.strokeStyle = '#c8b888';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Shade rim detail
  ctx.save();
  ctx.globalAlpha = 0.1;
  ctx.strokeStyle = '#a08060';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.moveTo(cx - 10, baseY - 44);
  ctx.lineTo(cx + 10, baseY - 44);
  ctx.stroke();
  ctx.restore();

  // Shade vertical ribs
  ctx.save();
  ctx.globalAlpha = 0.06;
  ctx.strokeStyle = '#a08060';
  ctx.lineWidth = 0.4;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(cx + i * 3.5, baseY - 56);
    ctx.lineTo(cx + i * 4.5, baseY - 42);
    ctx.stroke();
  }
  ctx.restore();

  // Downward light cone
  ctx.save();
  const coneGrad = ctx.createLinearGradient(cx, baseY - 42, cx, baseY - 20);
  coneGrad.addColorStop(0, 'rgba(255,248,200,0.15)');
  coneGrad.addColorStop(1, 'rgba(255,248,200,0)');
  ctx.beginPath();
  ctx.moveTo(cx - 10, baseY - 42);
  ctx.lineTo(cx - 18, baseY - 20);
  ctx.lineTo(cx + 18, baseY - 20);
  ctx.lineTo(cx + 10, baseY - 42);
  ctx.closePath();
  ctx.fillStyle = coneGrad;
  ctx.fill();
  ctx.restore();

  return c;
}

// ── Main Generator ───────────────────────────────────────────

/** Map of furniture type → sprite generator function */
const SPRITE_GENERATORS: Partial<Record<FurnitureType, () => HTMLCanvasElement>> = {
  desk: drawDeskSprite,
  chair: drawChairSprite,
  plant: drawPlantSprite,
  whiteboard: drawWhiteboardSprite,
  screen: drawScreenSprite,
  bookshelf: drawBookshelfSprite,
  vending_machine: drawVendingMachineSprite,
  couch: drawCouchSprite,
  table: drawTableSprite,
  lamp: drawLampSprite,
};

/**
 * Generate all placeholder sprites as pre-rendered canvas elements.
 * Returns a map of sprite key → HTMLCanvasElement ready for blitting.
 *
 * Call this once at startup, then feed the result to SpriteLoader.preloadCanvasSprites().
 */
export function generatePlaceholderSprites(): Record<string, HTMLCanvasElement> {
  const sprites: Record<string, HTMLCanvasElement> = {};

  for (const [type, generator] of Object.entries(SPRITE_GENERATORS)) {
    sprites[type] = generator();
  }

  return sprites;
}

/**
 * Get the intended anchor offset for a sprite.
 * Anchor is bottom-center: draw at (x - w/2, y - h).
 */
export function getSpriteAnchor(key: string): { w: number; h: number } {
  return SPRITE_SIZES[key] ?? { w: 64, h: 64 };
}
