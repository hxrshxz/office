import { useEffect, useCallback, useRef } from 'react';
import { useCameraStore } from '../stores';

/**
 * Hook that attaches mouse drag (pan) and wheel (zoom) handlers
 * to a canvas element and updates the shared camera store.
 */
export function useCanvasInteraction(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
) {
  const isDragging = useRef(false);
  const lastMouse = useRef({ x: 0, y: 0 });

  const handleMouseDown = useCallback((e: MouseEvent) => {
    // Only pan on left-click or middle-click
    if (e.button !== 0 && e.button !== 1) return;
    isDragging.current = true;
    lastMouse.current = { x: e.clientX, y: e.clientY };
    e.preventDefault();
  }, []);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDragging.current) return;
    const dx = e.clientX - lastMouse.current.x;
    const dy = e.clientY - lastMouse.current.y;
    lastMouse.current = { x: e.clientX, y: e.clientY };
    useCameraStore.getState().pan(dx, dy);
  }, []);

  const handleMouseUp = useCallback(() => {
    isDragging.current = false;
  }, []);

  const handleWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
    const { zoom, setZoom } = useCameraStore.getState();
    // Negative deltaY = scroll up = zoom in
    const zoomDelta = -e.deltaY * 0.001;
    const newZoom = Math.max(0.25, Math.min(3, zoom + zoomDelta));
    setZoom(newZoom);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    canvas.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      canvas.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      canvas.removeEventListener('wheel', handleWheel);
    };
  }, [canvasRef, handleMouseDown, handleMouseMove, handleMouseUp, handleWheel]);
}
