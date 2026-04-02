import type { OfficeLayout } from '../types';
import { tileToScreen } from './isoMath';
import { useAgentStore } from '../stores';

// ── Particle data ──────────────────────────────────────────

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  opacity: number;
  type: ParticleType;
}

type ParticleType = 'dust' | 'steam' | 'sparkle';

// ── Config per type ────────────────────────────────────────

const DUST_CONFIG = {
  count: 15,
  minLife: 4,
  maxLife: 8,
  minSize: 1,
  maxSize: 2.5,
  speed: 6,
  colors: [
    'rgba(255, 250, 220, ALPHA)',
    'rgba(255, 245, 200, ALPHA)',
    'rgba(255, 255, 240, ALPHA)',
  ],
} as const;

const STEAM_CONFIG = {
  minLife: 1.5,
  maxLife: 3,
  minSize: 1.5,
  maxSize: 3,
  riseSpeed: 12,
  driftSpeed: 3,
  color: 'rgba(200, 200, 210, ALPHA)',
} as const;

const SPARKLE_CONFIG = {
  life: 0.3,
  minSize: 1,
  maxSize: 2.5,
  color: 'rgba(255, 255, 200, ALPHA)',
} as const;

// ── Helpers ────────────────────────────────────────────────

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

// ── ParticleSystem ─────────────────────────────────────────

/**
 * Lightweight particle system for ambient office effects.
 *
 * Three particle types:
 *  - dust: warm floating motes drifting across the scene
 *  - steam: rising wisps near the vending machine / break room
 *  - sparkle: brief flashes near typing agents
 *
 * Hard-capped at MAX_PARTICLES for performance.
 */
export class ParticleSystem {
  private static readonly MAX_PARTICLES = 100;

  private particles: Particle[] = [];
  private layout: OfficeLayout | null = null;

  // Pre-computed world-space positions
  private vendingScreenPositions: { x: number; y: number }[] = [];

  // Timers
  private dustTimer = 0;
  private steamTimer = 0;
  private sparkleTimer = 0;

  // ── Setup ──────────────────────────────────────────────

  setLayout(layout: OfficeLayout): void {
    this.layout = layout;
    this.cacheInterestPoints();
  }

  /**
   * Walk all rooms and cache screen-space centers for vending machines
   * so we don't re-scan every frame.
   */
  private cacheInterestPoints(): void {
    this.vendingScreenPositions = [];

    if (!this.layout) return;

    for (const room of this.layout.rooms) {
      for (const item of room.furniture) {
        if (item.type === 'vending_machine') {
          const worldCol = room.offsetCol + item.position.col;
          const worldRow = room.offsetRow + item.position.row;
          const s = tileToScreen(worldCol, worldRow);
          this.vendingScreenPositions.push({ x: s.x, y: s.y });
        }
      }
    }
  }

  // ── Update ─────────────────────────────────────────────

  update(dt: number): void {
    // Age and move existing particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        // Swap-remove for perf
        this.particles[i] = this.particles[this.particles.length - 1];
        this.particles.pop();
        continue;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Fade in during first 20% of life, fade out during last 30%
      const lifeRatio = p.life / p.maxLife;
      if (lifeRatio > 0.8) {
        p.opacity = (1 - lifeRatio) / 0.2; // 0→1 over first 20%
      } else if (lifeRatio < 0.3) {
        p.opacity = lifeRatio / 0.3; // 1→0 over last 30%
      } else {
        p.opacity = 1;
      }

      // Type-specific behaviour
      if (p.type === 'steam') {
        // Shrink as it rises
        p.size *= 1 - 0.3 * dt;
        // Gentle horizontal drift
        p.vx += rand(-2, 2) * dt;
      } else if (p.type === 'sparkle') {
        // Grow then shrink over short life
        const sparkleRatio = 1 - p.life / p.maxLife; // 0→1
        p.size =
          sparkleRatio < 0.4
            ? SPARKLE_CONFIG.maxSize * (sparkleRatio / 0.4)
            : SPARKLE_CONFIG.maxSize * ((1 - sparkleRatio) / 0.6);
      }
    }

    // Emit new particles on timers
    this.dustTimer += dt;
    this.steamTimer += dt;
    this.sparkleTimer += dt;

    this.emitDust();
    this.emitSteam();
    this.emitSparkles();
  }

  // ── Emitters ───────────────────────────────────────────

  private canEmit(): boolean {
    return this.particles.length < ParticleSystem.MAX_PARTICLES;
  }

  /**
   * Spawn dust motes across the scene.
   * Targets ~DUST_CONFIG.count visible at any time.
   * Spawns 1 every 0.4-0.6s to maintain the target density.
   */
  private emitDust(): void {
    if (this.dustTimer < 0.5) return;
    this.dustTimer = 0;

    // Count living dust particles
    const dustCount = this.particles.filter((p) => p.type === 'dust').length;
    if (dustCount >= DUST_CONFIG.count || !this.canEmit()) return;

    // Spawn in a wide area around the scene origin
    const spread = 300;
    this.spawn('dust', rand(-spread, spread), rand(-100, 200));
  }

  /**
   * Spawn steam particles near vending machines.
   */
  private emitSteam(): void {
    if (this.steamTimer < 0.35) return;
    this.steamTimer = 0;

    if (this.vendingScreenPositions.length === 0 || !this.canEmit()) return;

    // Count living steam particles
    const steamCount = this.particles.filter((p) => p.type === 'steam').length;
    if (steamCount >= 5) return;

    const pos = pickRandom(this.vendingScreenPositions);
    // Offset up from the machine top
    this.spawn('steam', pos.x + rand(-4, 4), pos.y - 30);
  }

  /**
   * Spawn sparkles near typing agents.
   * Reads agent state from the store.
   */
  private emitSparkles(): void {
    if (this.sparkleTimer < 0.15) return;
    this.sparkleTimer = 0;

    if (!this.canEmit()) return;

    const agents = useAgentStore.getState().agents;
    for (const agent of Object.values(agents)) {
      if (agent.state !== 'typing') continue;

      // Only emit with 40% probability per tick to avoid overload
      if (Math.random() > 0.4) continue;

      const screen = tileToScreen(agent.position.col, agent.position.row);
      this.spawn(
        'sparkle',
        screen.x + rand(-8, 8),
        screen.y + rand(-12, -4),
      );
    }
  }

  // ── Spawn helper ───────────────────────────────────────

  private spawn(type: ParticleType, x: number, y: number): void {
    if (!this.canEmit()) return;

    let p: Particle;

    switch (type) {
      case 'dust': {
        const life = rand(DUST_CONFIG.minLife, DUST_CONFIG.maxLife);
        p = {
          x,
          y,
          vx: rand(-DUST_CONFIG.speed, DUST_CONFIG.speed),
          vy: rand(-DUST_CONFIG.speed * 0.3, DUST_CONFIG.speed * 0.5),
          life,
          maxLife: life,
          size: rand(DUST_CONFIG.minSize, DUST_CONFIG.maxSize),
          color: pickRandom(DUST_CONFIG.colors),
          opacity: 0,
          type: 'dust',
        };
        break;
      }
      case 'steam': {
        const life = rand(STEAM_CONFIG.minLife, STEAM_CONFIG.maxLife);
        p = {
          x,
          y,
          vx: rand(-STEAM_CONFIG.driftSpeed, STEAM_CONFIG.driftSpeed),
          vy: -STEAM_CONFIG.riseSpeed,
          life,
          maxLife: life,
          size: rand(STEAM_CONFIG.minSize, STEAM_CONFIG.maxSize),
          color: STEAM_CONFIG.color,
          opacity: 0,
          type: 'steam',
        };
        break;
      }
      case 'sparkle': {
        const life = SPARKLE_CONFIG.life;
        p = {
          x,
          y,
          vx: rand(-15, 15),
          vy: rand(-20, -5),
          life,
          maxLife: life,
          size: SPARKLE_CONFIG.minSize,
          color: SPARKLE_CONFIG.color,
          opacity: 1,
          type: 'sparkle',
        };
        break;
      }
    }

    this.particles.push(p);
  }

  // ── Public emit (for external triggers) ────────────────

  emit(type: ParticleType, x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.spawn(type, x + rand(-5, 5), y + rand(-5, 5));
    }
  }

  // ── Draw ───────────────────────────────────────────────

  /**
   * Render all living particles.
   * Called AFTER furniture + characters so particles float on top of the scene.
   *
   * @param ctx      Canvas context (already has camera transform applied)
   * @param offsetX  World-center X offset
   * @param offsetY  World-center Y offset
   */
  draw(
    ctx: CanvasRenderingContext2D,
    offsetX: number,
    offsetY: number,
  ): void {
    if (this.particles.length === 0) return;

    ctx.save();

    for (const p of this.particles) {
      if (p.opacity <= 0 || p.size <= 0) continue;

      const sx = p.x + offsetX;
      const sy = p.y + offsetY;

      // Resolve color template → inject actual alpha
      const alpha = Math.min(1, p.opacity * 0.7); // keep subtle
      const resolvedColor = p.color.replace('ALPHA', alpha.toFixed(2));

      ctx.globalAlpha = 1; // alpha is baked into the color
      ctx.beginPath();
      ctx.arc(sx, sy, p.size, 0, Math.PI * 2);
      ctx.fillStyle = resolvedColor;
      ctx.fill();
    }

    ctx.restore();
  }
}
