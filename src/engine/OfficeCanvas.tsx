import { useRef, useEffect, useCallback } from 'react';
import { IsometricEngine } from './IsometricEngine';
import { defaultLayout } from '../data/defaultLayout';
import { useCameraStore } from '../stores';

/**
 * OfficeCanvas — React component that mounts the isometric engine onto a <canvas>.
 *
 * - Creates a full-viewport canvas
 * - Initializes the IsometricEngine with the default layout
 * - Subscribes to camera store for pan/zoom updates
 * - Handles window resize and DPR changes
 * - Supports mouse drag to pan and wheel to zoom
 */
export function OfficeCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<IsometricEngine | null>(null);

  // Mouse drag state (refs to avoid re-renders)
  const isDragging = useRef(false);
  const lastMousePos = useRef({ x: 0, y: 0 });

  // Resize handler
  const handleResize = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.resize(window.innerWidth, window.innerHeight);
  }, []);

  // Initialize engine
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
    };
  }, [handleResize]);

  // ── Mouse interaction handlers ───────────────────────────

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    isDragging.current = true;
    lastMousePos.current = { x: e.clientX, y: e.clientY };
  }, []);

  const onMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isDragging.current) return;
    const dx = e.clientX - lastMousePos.current.x;
    const dy = e.clientY - lastMousePos.current.y;
    lastMousePos.current = { x: e.clientX, y: e.clientY };
    useCameraStore.getState().pan(dx, dy);
  }, []);

  const onMouseUp = useCallback(() => {
    isDragging.current = false;
  }, []);

  const onWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    const camState = useCameraStore.getState();
    camState.setZoom(camState.zoom + delta);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
      onWheel={onWheel}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        cursor: isDragging.current ? 'grabbing' : 'grab',
        touchAction: 'none',
      }}
    />
  );
}
