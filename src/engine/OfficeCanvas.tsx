import { useRef, useEffect, useCallback } from 'react';
import { IsometricEngine } from './IsometricEngine';
import { defaultLayout } from '../data/defaultLayout';
import { useCameraStore, useAgentStore, useUIStore } from '../stores';
import { screenToTileWithCamera, tileToScreen, tileDistanceSq } from './isoMath';
import type { TileCoord } from '../types';

// ── Constants ───────────────────────────────────────────────

/** Max distance² for click-to-select (1 tile radius) */
const AGENT_HIT_RADIUS_SQ = 1.5 * 1.5;

/** Camera pan speed for arrow keys (pixels per keypress) */
const PAN_STEP = 40;

/** Zoom step for +/- keys */
const ZOOM_STEP = 0.15;

/** Animation duration for smooth camera centering (ms) */
const CAMERA_EASE_DURATION = 400;

/** Minimum distance (px) to distinguish click from drag */
const CLICK_THRESHOLD = 5;

// ── Easing ──────────────────────────────────────────────────

/** Cubic ease-out for smooth camera transitions */
function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

// ── Component ───────────────────────────────────────────────

/**
 * OfficeCanvas — React component that mounts the isometric engine onto a <canvas>.
 *
 * Features:
 * - Creates a full-viewport canvas with DPR-correct rendering
 * - Initializes the IsometricEngine with the default layout
 * - Subscribes to camera store for pan/zoom updates
 * - Handles window resize and DPR changes
 * - Mouse drag to pan, wheel to zoom
 * - Click to select agents, double-click to center camera on agent
 * - Keyboard shortcuts (Escape, +/-, arrows, D)
 * - Touch support (pan, pinch-zoom, tap-to-select)
 * - Cursor changes based on interaction state
 */
export function OfficeCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<IsometricEngine | null>(null);

  // ── Interaction state (refs to avoid re-renders) ──────────

  const isDragging = useRef(false);
  const lastMousePos = useRef({ x: 0, y: 0 });
  const mouseDownPos = useRef({ x: 0, y: 0 });
  const cursorRef = useRef<string>('grab');

  // ── Touch state ───────────────────────────────────────────

  const lastTouchPos = useRef({ x: 0, y: 0 });
  const lastPinchDist = useRef<number | null>(null);
  const isTouchDragging = useRef(false);
  const touchStartPos = useRef({ x: 0, y: 0 });

  // ── Camera animation state ────────────────────────────────

  const cameraAnimRef = useRef<{
    startX: number;
    startY: number;
    targetX: number;
    targetY: number;
    startTime: number;
    rafId: number;
  } | null>(null);

  // ── Helpers ───────────────────────────────────────────────

  /**
   * Compute world offset values that match IsometricEngine.render().
   * These are needed to reverse-map screen clicks to tile coords.
   */
  const getWorldOffset = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return { worldOffsetX: 0, worldOffsetY: 0 };
    const dpr = window.devicePixelRatio || 1;
    const displayW = canvas.width / dpr;
    const cam = useCameraStore.getState();
    return {
      worldOffsetX: displayW / 2 / cam.zoom,
      worldOffsetY: 80 / cam.zoom,
    };
  }, []);

  /**
   * Convert a screen position to tile coordinate using current camera.
   */
  const screenToTile = useCallback(
    (screenX: number, screenY: number): TileCoord => {
      const cam = useCameraStore.getState();
      const { worldOffsetX, worldOffsetY } = getWorldOffset();
      return screenToTileWithCamera(
        screenX,
        screenY,
        cam.offsetX,
        cam.offsetY,
        cam.zoom,
        worldOffsetX,
        worldOffsetY,
      );
    },
    [getWorldOffset],
  );

  /**
   * Find the closest agent to a tile position within the hit radius.
   * Returns the agent ID or null.
   */
  const findAgentAtTile = useCallback((tile: TileCoord): string | null => {
    const agents = useAgentStore.getState().agents;
    let closestId: string | null = null;
    let closestDist = AGENT_HIT_RADIUS_SQ;

    for (const [id, agent] of Object.entries(agents)) {
      const dist = tileDistanceSq(tile, agent.position);
      if (dist < closestDist) {
        closestDist = dist;
        closestId = id;
      }
    }

    return closestId;
  }, []);

  /**
   * Update the canvas cursor style.
   */
  const setCursor = useCallback((cursor: string) => {
    cursorRef.current = cursor;
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.style.cursor = cursor;
    }
  }, []);

  /**
   * Smoothly animate the camera to center on a world position.
   */
  const animateCameraTo = useCallback(
    (targetTile: TileCoord) => {
      // Cancel any running animation
      if (cameraAnimRef.current) {
        cancelAnimationFrame(cameraAnimRef.current.rafId);
        cameraAnimRef.current = null;
      }

      const cam = useCameraStore.getState();
      const { worldOffsetX, worldOffsetY } = getWorldOffset();
      const canvas = canvasRef.current;
      if (!canvas) return;

      const dpr = window.devicePixelRatio || 1;
      const displayW = canvas.width / dpr;
      const displayH = canvas.height / dpr;

      // Compute the screen position of the target tile in world space
      const targetScreen = tileToScreen(targetTile.col, targetTile.row);

      // We want the target to be at the center of the viewport.
      // The render pipeline does: ctx.translate(camX, camY) then ctx.scale(zoom)
      // Screen position of a world point = (worldX + worldOffsetX) * zoom + camOffsetX
      // To center: (targetScreen.x + worldOffsetX) * zoom + newCamX = displayW / 2
      const newCamX = displayW / 2 - (targetScreen.x + worldOffsetX) * cam.zoom;
      const newCamY = displayH / 2 - (targetScreen.y + worldOffsetY) * cam.zoom;

      const startX = cam.offsetX;
      const startY = cam.offsetY;
      const startTime = performance.now();

      const animate = (now: number) => {
        const elapsed = now - startTime;
        const t = Math.min(elapsed / CAMERA_EASE_DURATION, 1);
        const e = easeOutCubic(t);

        const x = startX + (newCamX - startX) * e;
        const y = startY + (newCamY - startY) * e;
        useCameraStore.getState().setOffset(x, y);

        if (t < 1) {
          cameraAnimRef.current = {
            startX,
            startY,
            targetX: newCamX,
            targetY: newCamY,
            startTime,
            rafId: requestAnimationFrame(animate),
          };
        } else {
          cameraAnimRef.current = null;
        }
      };

      cameraAnimRef.current = {
        startX,
        startY,
        targetX: newCamX,
        targetY: newCamY,
        startTime,
        rafId: requestAnimationFrame(animate),
      };
    },
    [getWorldOffset],
  );

  // ── Resize handler ────────────────────────────────────────

  const handleResize = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.resize(window.innerWidth, window.innerHeight);
  }, []);

  // ── Initialize engine ─────────────────────────────────────

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new IsometricEngine(canvas, defaultLayout);
    engineRef.current = engine;

    // Size it to the viewport
    engine.resize(window.innerWidth, window.innerHeight);

    // Sync initial camera state
    const camState = useCameraStore.getState();
    engine.setCamera(camState.offsetX, camState.offsetY, camState.zoom);

    // Start rendering
    engine.start();

    // Listen for window resize
    window.addEventListener('resize', handleResize);

    // Subscribe to camera store changes
    const unsubCamera = useCameraStore.subscribe((state) => {
      engine.setCamera(state.offsetX, state.offsetY, state.zoom);
    });

    return () => {
      engine.stop();
      engineRef.current = null;
      window.removeEventListener('resize', handleResize);
      unsubCamera();

      // Cancel any pending camera animation
      if (cameraAnimRef.current) {
        cancelAnimationFrame(cameraAnimRef.current.rafId);
        cameraAnimRef.current = null;
      }
    };
  }, [handleResize]);

  // ── Mouse interaction handlers ────────────────────────────

  const onMouseDown = useCallback(
    (e: React.MouseEvent) => {
      isDragging.current = true;
      lastMousePos.current = { x: e.clientX, y: e.clientY };
      mouseDownPos.current = { x: e.clientX, y: e.clientY };
      setCursor('grabbing');
    },
    [setCursor],
  );

  const onMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (isDragging.current) {
        const dx = e.clientX - lastMousePos.current.x;
        const dy = e.clientY - lastMousePos.current.y;
        lastMousePos.current = { x: e.clientX, y: e.clientY };
        useCameraStore.getState().pan(dx, dy);
        return;
      }

      // Hover detection: check if mouse is over an agent
      const tile = screenToTile(e.clientX, e.clientY);
      const agentId = findAgentAtTile(tile);
      setCursor(agentId ? 'pointer' : 'grab');
    },
    [screenToTile, findAgentAtTile, setCursor],
  );

  const onMouseUp = useCallback(
    (e: React.MouseEvent) => {
      const wasDragging = isDragging.current;
      isDragging.current = false;

      if (!wasDragging) return;

      // Only treat as a click if mouse barely moved
      const dx = e.clientX - mouseDownPos.current.x;
      const dy = e.clientY - mouseDownPos.current.y;
      const distSq = dx * dx + dy * dy;

      if (distSq < CLICK_THRESHOLD * CLICK_THRESHOLD) {
        // This is a click — select agent
        const tile = screenToTile(e.clientX, e.clientY);
        const agentId = findAgentAtTile(tile);
        useAgentStore.getState().selectAgent(agentId);

        if (agentId) {
          useUIStore.getState().setInspectorOpen(true);
          setCursor('pointer');
        } else {
          setCursor('grab');
        }
      } else {
        // Was a drag — restore cursor based on hover
        const tile = screenToTile(e.clientX, e.clientY);
        const agentId = findAgentAtTile(tile);
        setCursor(agentId ? 'pointer' : 'grab');
      }
    },
    [screenToTile, findAgentAtTile, setCursor],
  );

  const onMouseLeave = useCallback(() => {
    isDragging.current = false;
    setCursor('grab');
  }, [setCursor]);

  const onDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      const tile = screenToTile(e.clientX, e.clientY);
      const agentId = findAgentAtTile(tile);

      if (agentId) {
        // Select the agent and smoothly center camera on it
        useAgentStore.getState().selectAgent(agentId);
        useUIStore.getState().setInspectorOpen(true);

        const agent = useAgentStore.getState().agents[agentId];
        if (agent) {
          animateCameraTo(agent.position);
        }
      }
    },
    [screenToTile, findAgentAtTile, animateCameraTo],
  );

  const onWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    const camState = useCameraStore.getState();
    camState.setZoom(camState.zoom + delta);
  }, []);

  // ── Keyboard shortcuts ────────────────────────────────────

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Don't capture keys when user is typing in an input
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const cam = useCameraStore.getState();

      switch (e.key) {
        case 'Escape':
          useAgentStore.getState().selectAgent(null);
          useUIStore.getState().setInspectorOpen(false);
          useUIStore.getState().setSettingsOpen(false);
          break;

        case '+':
        case '=':
          cam.setZoom(cam.zoom + ZOOM_STEP);
          break;

        case '-':
        case '_':
          cam.setZoom(cam.zoom - ZOOM_STEP);
          break;

        case 'ArrowLeft':
          cam.pan(PAN_STEP, 0);
          e.preventDefault();
          break;

        case 'ArrowRight':
          cam.pan(-PAN_STEP, 0);
          e.preventDefault();
          break;

        case 'ArrowUp':
          cam.pan(0, PAN_STEP);
          e.preventDefault();
          break;

        case 'ArrowDown':
          cam.pan(0, -PAN_STEP);
          e.preventDefault();
          break;

        case 'd':
        case 'D': {
          const ui = useUIStore.getState();
          ui.setDemoMode(!ui.demoMode);
          break;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // ── Touch handlers ────────────────────────────────────────

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      // Single finger — pan or tap
      const touch = e.touches[0];
      lastTouchPos.current = { x: touch.clientX, y: touch.clientY };
      touchStartPos.current = { x: touch.clientX, y: touch.clientY };
      isTouchDragging.current = false;
      lastPinchDist.current = null;
    } else if (e.touches.length === 2) {
      // Two fingers — pinch zoom
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      lastPinchDist.current = Math.hypot(dx, dy);
      isTouchDragging.current = false;
    }
  }, []);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    e.preventDefault();

    if (e.touches.length === 1 && lastPinchDist.current === null) {
      // Single finger drag → pan
      const touch = e.touches[0];
      const dx = touch.clientX - lastTouchPos.current.x;
      const dy = touch.clientY - lastTouchPos.current.y;
      lastTouchPos.current = { x: touch.clientX, y: touch.clientY };
      useCameraStore.getState().pan(dx, dy);
      isTouchDragging.current = true;
    } else if (e.touches.length === 2 && lastPinchDist.current !== null) {
      // Pinch zoom
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const delta = (dist - lastPinchDist.current) * 0.005;
      lastPinchDist.current = dist;

      const cam = useCameraStore.getState();
      cam.setZoom(cam.zoom + delta);
      isTouchDragging.current = true;
    }
  }, []);

  const onTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      // If it was a tap (not a drag), treat as click-to-select
      if (!isTouchDragging.current && e.changedTouches.length === 1) {
        const touch = e.changedTouches[0];
        const dx = touch.clientX - touchStartPos.current.x;
        const dy = touch.clientY - touchStartPos.current.y;
        const distSq = dx * dx + dy * dy;

        if (distSq < CLICK_THRESHOLD * CLICK_THRESHOLD) {
          const tile = screenToTile(touch.clientX, touch.clientY);
          const agentId = findAgentAtTile(tile);
          useAgentStore.getState().selectAgent(agentId);

          if (agentId) {
            useUIStore.getState().setInspectorOpen(true);
          }
        }
      }

      lastPinchDist.current = null;
      isTouchDragging.current = false;
    },
    [screenToTile, findAgentAtTile],
  );

  // ── Render ────────────────────────────────────────────────

  return (
    <canvas
      ref={canvasRef}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseLeave}
      onDoubleClick={onDoubleClick}
      onWheel={onWheel}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        cursor: cursorRef.current,
        touchAction: 'none',
      }}
    />
  );
}
