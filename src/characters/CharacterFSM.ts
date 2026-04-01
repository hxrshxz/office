import type { AgentState, TileCoord } from '../types';

/**
 * Finite State Machine for character animation.
 * Manages state transitions, animation timing, and movement interpolation.
 */

export interface MovementData {
  path: TileCoord[];
  currentSegment: number;
  segmentProgress: number; // 0..1 within current segment
}

export interface FSMState {
  state: AgentState;
  animTime: number;         // cumulative time in seconds for animation cycles
  stateTime: number;        // time spent in current state
  movement: MovementData | null;
  spawnProgress: number;    // 0..1 for spawn fade-in animation
  isSpawning: boolean;
}

const MOVEMENT_SPEED = 2; // tiles per second
const SPAWN_DURATION = 0.6; // seconds for spawn animation

export class CharacterFSM {
  private _state: AgentState = 'idle';
  private _animTime = 0;
  private _stateTime = 0;
  private _movement: MovementData | null = null;
  private _spawnProgress = 1;
  private _isSpawning = false;
  private _position: TileCoord;

  constructor(initialPosition: TileCoord, spawn = false) {
    this._position = { ...initialPosition };
    if (spawn) {
      this._isSpawning = true;
      this._spawnProgress = 0;
    }
  }

  get state(): AgentState {
    return this._state;
  }

  get animTime(): number {
    return this._animTime;
  }

  get stateTime(): number {
    return this._stateTime;
  }

  get position(): TileCoord {
    return { ...this._position };
  }

  get isMoving(): boolean {
    return this._movement !== null;
  }

  get spawnProgress(): number {
    return this._spawnProgress;
  }

  get isSpawning(): boolean {
    return this._isSpawning;
  }

  /** Get the interpolated position during movement */
  get interpolatedPosition(): TileCoord {
    if (!this._movement) return this._position;

    const { path, currentSegment, segmentProgress } = this._movement;
    if (currentSegment >= path.length - 1) return this._position;

    const from = path[currentSegment];
    const to = path[currentSegment + 1];

    return {
      col: from.col + (to.col - from.col) * segmentProgress,
      row: from.row + (to.row - from.row) * segmentProgress,
    };
  }

  /** Transition to a new state */
  transition(newState: AgentState): void {
    if (newState === this._state) return;
    this._state = newState;
    this._stateTime = 0;

    // Clear movement if we're not walking
    if (newState !== 'walking') {
      this._movement = null;
    }
  }

  /** Start moving along a path */
  startMovement(path: TileCoord[]): void {
    if (path.length < 2) return;

    this._movement = {
      path,
      currentSegment: 0,
      segmentProgress: 0,
    };
    this.transition('walking');
  }

  /** Update the FSM — advance animation timers and movement interpolation */
  update(deltaTime: number): void {
    this._animTime += deltaTime;
    this._stateTime += deltaTime;

    // Update spawn animation
    if (this._isSpawning) {
      this._spawnProgress = Math.min(1, this._spawnProgress + deltaTime / SPAWN_DURATION);
      if (this._spawnProgress >= 1) {
        this._isSpawning = false;
      }
    }

    // Update movement
    if (this._movement) {
      const { path } = this._movement;
      this._movement.segmentProgress += MOVEMENT_SPEED * deltaTime;

      // Advance through path segments
      while (this._movement.segmentProgress >= 1 && this._movement.currentSegment < path.length - 1) {
        this._movement.segmentProgress -= 1;
        this._movement.currentSegment++;
      }

      // Reached end of path
      if (this._movement.currentSegment >= path.length - 1) {
        const lastTile = path[path.length - 1];
        this._position = { col: lastTile.col, row: lastTile.row };
        this._movement = null;
        // Don't auto-transition — CharacterManager will set appropriate state
      }
    }
  }

  /** Get current FSM snapshot for rendering */
  getSnapshot(): FSMState {
    return {
      state: this._state,
      animTime: this._animTime,
      stateTime: this._stateTime,
      movement: this._movement ? { ...this._movement } : null,
      spawnProgress: this._spawnProgress,
      isSpawning: this._isSpawning,
    };
  }
}
