/**
 * Character system — Phase 2: Agent Characters
 *
 * Provides animated character rendering, state machines, pathfinding,
 * and visual overlays for AI agents in the isometric workspace.
 */

export { CharacterManager } from './CharacterManager';
export { CharacterFSM } from './CharacterFSM';
export type { FSMState, MovementData } from './CharacterFSM';
export { drawCharacter, getCharacterColor, getCharacterHeight } from './CharacterRenderer';
export { findPath, findPathGlobal } from './Pathfinding';
export { drawBubble, getBubbleText } from './StatusBubble';
export { drawHealthBar } from './HealthBar';
export { drawLink } from './ParentLink';
