import type { Agent, AgentState, TileCoord, OfficeLayout } from '../types';
import { useAgentStore } from '../stores';
import { tileToScreen, getTileSortKey, TILE_WIDTH, TILE_HEIGHT } from '../engine/isoMath';
import { CharacterFSM } from './CharacterFSM';
import { drawCharacter, getCharacterColor, getCharacterHeight } from './CharacterRenderer';
import { drawBubble, getBubbleText } from './StatusBubble';
import { drawHealthBar } from './HealthBar';
import { drawLink } from './ParentLink';
import { findPathGlobal } from './Pathfinding';

/**
 * Runtime instance of a character on screen.
 * Links an Agent (from the store) to its FSM, visual state, and position.
 */
interface CharacterInstance {
  agentId: string;
  fsm: CharacterFSM;
  bodyColor: string;
  scale: number;       // 1.0 for normal, 0.8 for subagents
  parentId: string | null;
  lastState: AgentState;
  lastTargetPos: TileCoord | null;
}

/**
 * Manages all character instances.
 * Subscribes to the Zustand agent store and keeps characters in sync.
 * Handles rendering, animation updates, and pathfinding.
 */
export class CharacterManager {
  private characters = new Map<string, CharacterInstance>();
  private layout: OfficeLayout | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor() {
    // Subscribe to store changes
    this.unsubscribe = useAgentStore.subscribe((state) => {
      this.syncWithStore(state.agents);
    });

    // Initial sync
    this.syncWithStore(useAgentStore.getState().agents);
  }

  /** Set the office layout (needed for pathfinding). Call this when layout is loaded. */
  setLayout(layout: OfficeLayout): void {
    this.layout = layout;
  }

  /** Clean up store subscription. */
  destroy(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    this.characters.clear();
  }

  /**
   * Sync internal character instances with the agent store.
   * Creates new characters for new agents, removes stale ones,
   * and updates state/position for existing ones.
   */
  private syncWithStore(agents: Record<string, Agent>): void {
    const agentIds = new Set(Object.keys(agents));

    // Remove characters for agents that no longer exist
    for (const [id] of this.characters) {
      if (!agentIds.has(id)) {
        this.characters.delete(id);
      }
    }

    // Add or update characters
    for (const [id, agent] of Object.entries(agents)) {
      let instance = this.characters.get(id);

      if (!instance) {
        // New agent — create character
        const isSubagent = agent.parentId !== null;
        const spawnPosition = this.resolveSpawnPosition(agent);

        const fsm = new CharacterFSM(spawnPosition, true /* animate spawn */);
        fsm.transition(agent.state);

        instance = {
          agentId: id,
          fsm,
          bodyColor: getCharacterColor(agent.characterSpriteId || id),
          scale: isSubagent ? 0.8 : 1.0,
          parentId: agent.parentId,
          lastState: agent.state,
          lastTargetPos: null,
        };

        this.characters.set(id, instance);

        // If agent has a target position, start pathfinding
        if (agent.targetPosition) {
          this.moveCharacterTo(instance, agent.targetPosition);
        }
      } else {
        // Existing agent — check for state changes
        if (agent.state !== instance.lastState) {
          instance.fsm.transition(agent.state);
          instance.lastState = agent.state;
        }

        // Check for target position changes
        if (
          agent.targetPosition &&
          (!instance.lastTargetPos ||
            agent.targetPosition.col !== instance.lastTargetPos.col ||
            agent.targetPosition.row !== instance.lastTargetPos.row)
        ) {
          this.moveCharacterTo(instance, agent.targetPosition);
          instance.lastTargetPos = { ...agent.targetPosition };
        }
      }
    }
  }

  /**
   * Determine spawn position for a new agent.
   * Subagents spawn near their parent, others use their assigned position.
   */
  private resolveSpawnPosition(agent: Agent): TileCoord {
    if (agent.parentId) {
      const parentInstance = this.characters.get(agent.parentId);
      if (parentInstance) {
        // Spawn near parent — offset by 1 tile
        const parentPos = parentInstance.fsm.interpolatedPosition;
        return {
          col: parentPos.col + 1,
          row: parentPos.row,
        };
      }
    }
    // Use agent's assigned position
    return { col: agent.position.col, row: agent.position.row };
  }

  /**
   * Start moving a character to a target tile via BFS pathfinding.
   */
  private moveCharacterTo(instance: CharacterInstance, target: TileCoord): void {
    if (!this.layout) {
      // No layout — just teleport
      instance.fsm.transition('idle');
      return;
    }

    const currentPos = instance.fsm.interpolatedPosition;
    const start: TileCoord = {
      col: Math.round(currentPos.col),
      row: Math.round(currentPos.row),
    };

    const path = findPathGlobal(
      start,
      target,
      this.layout.rooms,
      this.layout.totalCols,
      this.layout.totalRows,
    );

    if (path.length >= 2) {
      instance.fsm.startMovement(path);
    } else if (path.length === 1) {
      // Already at destination
      instance.fsm.transition('idle');
    }
    // path.length === 0 means no path found — character stays put
  }

  /**
   * Update all characters (called each frame).
   *
   * @param deltaTime - Time since last frame in seconds
   */
  update(deltaTime: number): void {
    const agents = useAgentStore.getState().agents;

    for (const [id, instance] of this.characters) {
      instance.fsm.update(deltaTime);

      // If movement just ended, transition to the agent's actual state
      if (!instance.fsm.isMoving && instance.fsm.state === 'walking') {
        const agent = agents[id];
        if (agent && agent.state !== 'walking') {
          instance.fsm.transition(agent.state);
        } else {
          instance.fsm.transition('idle');
        }
      }
    }
  }

  /**
   * Render all characters onto the canvas.
   * Characters are z-sorted so closer ones draw on top.
   *
   * @param ctx - Canvas 2D context
   * @param cameraOffsetX - Camera X offset in pixels
   * @param cameraOffsetY - Camera Y offset in pixels
   * @param zoom - Camera zoom level
   */
  draw(
    ctx: CanvasRenderingContext2D,
    cameraOffsetX: number,
    cameraOffsetY: number,
    zoom: number,
  ): void {
    const agents = useAgentStore.getState().agents;
    const entries = Array.from(this.characters.entries());

    // Z-sort: characters further away (lower row+col) draw first
    entries.sort((a, b) => {
      const posA = a[1].fsm.interpolatedPosition;
      const posB = b[1].fsm.interpolatedPosition;
      return getTileSortKey(posA.col, posA.row) - getTileSortKey(posB.col, posB.row);
    });

    // First pass: draw parent links (behind characters)
    for (const [, instance] of entries) {
      if (instance.parentId) {
        const parentInstance = this.characters.get(instance.parentId);
        if (parentInstance) {
          const parentPos = parentInstance.fsm.interpolatedPosition;
          const childPos = instance.fsm.interpolatedPosition;

          const parentScreen = tileToScreen(parentPos.col, parentPos.row);
          const childScreen = tileToScreen(childPos.col, childPos.row);

          drawLink(
            ctx,
            parentScreen.x * zoom + cameraOffsetX,
            parentScreen.y * zoom + cameraOffsetY,
            childScreen.x * zoom + cameraOffsetX,
            childScreen.y * zoom + cameraOffsetY,
          );
        }
      }
    }

    // Second pass: draw characters, health bars, and status bubbles
    for (const [id, instance] of entries) {
      const agent = agents[id];
      if (!agent) continue;

      const pos = instance.fsm.interpolatedPosition;
      const screenPos = tileToScreen(pos.col, pos.row);
      const sx = screenPos.x * zoom + cameraOffsetX;
      const sy = screenPos.y * zoom + cameraOffsetY;

      const snapshot = instance.fsm.getSnapshot();
      const effectiveScale = instance.scale * zoom;

      // Draw character
      drawCharacter(
        ctx,
        snapshot.state,
        sx,
        sy,
        instance.bodyColor,
        effectiveScale,
        snapshot.animTime,
        snapshot.stateTime,
        snapshot.spawnProgress,
      );

      // Calculate overlay positions
      const charHeight = getCharacterHeight(effectiveScale);
      let overlayY = sy - charHeight - 4;

      // Draw health bar (only when agent is active)
      const isActive = agent.state !== 'idle' && agent.state !== 'finished';
      if (isActive && agent.tokenUsage.contextWindow > 0) {
        drawHealthBar(
          ctx,
          agent.tokenUsage.contextUsed,
          agent.tokenUsage.contextWindow,
          sx,
          overlayY,
        );
        overlayY -= 8; // space above health bar
      }

      // Draw status bubble
      const bubbleText = getBubbleText(agent.state, agent.toolInUse, agent.currentTask);
      if (bubbleText) {
        drawBubble(ctx, bubbleText, sx, overlayY);
      }
    }
  }

  /** Get all character instances (for external queries). */
  getCharacters(): Map<string, CharacterInstance> {
    return this.characters;
  }

  /** Get a character by agent ID. */
  getCharacter(agentId: string): CharacterInstance | undefined {
    return this.characters.get(agentId);
  }
}
