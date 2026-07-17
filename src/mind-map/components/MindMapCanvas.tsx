import React, { useCallback, useRef, createContext, useContext } from "react";
import type { MindMapGraph, Position, SelectionState } from "../types";

/** A viewport describes the current pan offset and zoom scale. */
export interface Viewport {
  offset: Position;
  scale: number;
}

/**
 * Context that exposes the canvas's node-drag-start handler to descendant
 * NodeRenderer components, so dragging a node updates the canvas's drag
 * tracking without every intermediate component needing to forward props.
 */
const CanvasDragContext = createContext<
  (nodeId: string, e: React.MouseEvent) => void
>(() => {});

/** Hook used by NodeRenderer to start a node drag via the owning canvas. */
export function useCanvasNodeDragStart() {
  return useContext(CanvasDragContext);
}

/**
 * Props for the MindMapCanvas component.
 */
export interface MindMapCanvasProps {
  graph: MindMapGraph;
  selection: SelectionState;
  viewport: Viewport;
  onViewportChange: (viewport: Viewport) => void;
  onNodeSelect: (nodeId: string | null) => void;
  onNodeMove: (nodeId: string, position: Position) => void;
  onNodeCreate: (position: Position, parentId?: string) => void;
  /** Node positions as computed by the layout engine, keyed by node id. Used to resolve drag start positions. */
  nodePositions: Map<string, Position>;
  children?: React.ReactNode;
}

/** Zoom constraints */
export const MIN_SCALE = 0.1;
export const MAX_SCALE = 5.0;
const WHEEL_ZOOM_INTENSITY = 0.0015;

/**
 * MindMapCanvas — root canvas component for the mind map.
 *
 * Handles:
 * - Drag-to-pan on empty canvas space
 * - Smooth mouse-wheel zoom, centered on the cursor position (not the origin)
 * - Click-to-select and click-empty-to-deselect
 * - Double-click on empty space to create a new node
 * - GPU-accelerated CSS transforms for viewport (translate + scale)
 *
 * The viewport (pan offset + zoom scale) is a controlled prop so that
 * external UI (floating zoom controls, fit-to-view, center) can drive the
 * same state that mouse interactions update.
 */
export function MindMapCanvas({
  graph: _graph,
  selection: _selection,
  viewport,
  onViewportChange,
  onNodeSelect,
  onNodeMove,
  onNodeCreate,
  nodePositions,
  children,
}: MindMapCanvasProps) {
  const { offset, scale } = viewport;

  // Panning state (kept in refs to avoid re-renders during drag)
  const isPanning = useRef(false);
  const panStart = useRef<Position>({ x: 0, y: 0 });
  const offsetAtPanStart = useRef<Position>({ x: 0, y: 0 });
  const didDrag = useRef(false);

  // Node-dragging state
  const draggingNodeId = useRef<string | null>(null);
  const dragStartClient = useRef<Position>({ x: 0, y: 0 });
  const dragStartNodePos = useRef<Position>({ x: 0, y: 0 });

  const containerRef = useRef<HTMLDivElement>(null);

  /**
   * Convert a screen-space (client) coordinate to canvas-space,
   * accounting for the current viewport offset and scale.
   */
  const screenToCanvas = useCallback(
    (clientX: number, clientY: number): Position => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      const x = (clientX - rect.left - offset.x) / scale;
      const y = (clientY - rect.top - offset.y) / scale;
      return { x, y };
    },
    [offset, scale]
  );

  // ─── Node Drag Handler (called from NodeRenderer via onDragStart) ─────────

  const handleNodeDragStart = useCallback(
    (nodeId: string, e: React.MouseEvent) => {
      const currentPos = nodePositions.get(nodeId) ?? { x: 0, y: 0 };
      draggingNodeId.current = nodeId;
      dragStartClient.current = { x: e.clientX, y: e.clientY };
      dragStartNodePos.current = { x: currentPos.x, y: currentPos.y };
      didDrag.current = false;
    },
    [nodePositions]
  );

  // ─── Pan Handlers ──────────────────────────────────────────────────────────

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;

      // If the click is on a node, the node's own mousedown starts a node-drag
      // (via handleNodeDragStart) instead of panning the canvas.
      const target = e.target as HTMLElement;
      if (target.closest("[data-node-id]")) {
        return;
      }

      isPanning.current = true;
      didDrag.current = false;
      panStart.current = { x: e.clientX, y: e.clientY };
      offsetAtPanStart.current = { x: offset.x, y: offset.y };
      e.preventDefault();
    },
    [offset]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      // Node dragging takes priority over canvas panning
      if (draggingNodeId.current) {
        const dxScreen = e.clientX - dragStartClient.current.x;
        const dyScreen = e.clientY - dragStartClient.current.y;

        if (Math.abs(dxScreen) > 3 || Math.abs(dyScreen) > 3) {
          didDrag.current = true;
        }

        // Convert screen-space delta to canvas-space delta by dividing by scale
        const newPos: Position = {
          x: dragStartNodePos.current.x + dxScreen / scale,
          y: dragStartNodePos.current.y + dyScreen / scale,
        };
        onNodeMove(draggingNodeId.current, newPos);
        return;
      }

      if (!isPanning.current) return;

      const dx = e.clientX - panStart.current.x;
      const dy = e.clientY - panStart.current.y;

      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        didDrag.current = true;
      }

      onViewportChange({
        offset: {
          x: offsetAtPanStart.current.x + dx,
          y: offsetAtPanStart.current.y + dy,
        },
        scale,
      });
    },
    [onViewportChange, onNodeMove, scale]
  );

  const handleMouseUp = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (draggingNodeId.current) {
        draggingNodeId.current = null;
        return;
      }

      if (!isPanning.current) return;
      isPanning.current = false;

      if (!didDrag.current) {
        const target = e.target as HTMLElement;
        if (!target.closest("[data-node-id]")) {
          onNodeSelect(null);
        }
      }
    },
    [onNodeSelect]
  );

  // ─── Zoom Handler (cursor-centered) ────────────────────────────────────────

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.preventDefault();

      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;

      // Exponential zoom feels smoother than linear stepping.
      const zoomFactor = Math.exp(-e.deltaY * WHEEL_ZOOM_INTENSITY);
      const newScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale * zoomFactor));

      // Keep the point under the cursor fixed: find its canvas-space
      // coordinate before zoom, then solve for the offset that keeps
      // that same canvas point under the cursor after zoom.
      const canvasX = (cursorX - offset.x) / scale;
      const canvasY = (cursorY - offset.y) / scale;

      onViewportChange({
        offset: {
          x: cursorX - canvasX * newScale,
          y: cursorY - canvasY * newScale,
        },
        scale: newScale,
      });
    },
    [offset, scale, onViewportChange]
  );

  // ─── Double-Click Handler (Create Node) ────────────────────────────────────

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement;
      if (target.closest("[data-node-id]")) {
        return;
      }

      const canvasPos = screenToCanvas(e.clientX, e.clientY);
      onNodeCreate(canvasPos);
    },
    [screenToCanvas, onNodeCreate]
  );

  // ─── Render ────────────────────────────────────────────────────────────────

  const transformStyle: React.CSSProperties = {
    transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
    transformOrigin: "0 0",
    willChange: "transform",
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none cursor-grab active:cursor-grabbing"
      style={{
        backgroundImage:
          "radial-gradient(circle, #D1D5DB 1px, transparent 1px)",
        backgroundSize: `${24 * scale}px ${24 * scale}px`,
        backgroundPosition: `${offset.x}px ${offset.y}px`,
      }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onWheel={handleWheel}
      onDoubleClick={handleDoubleClick}
      data-canvas-background="true"
      role="application"
      aria-label="Mind map canvas"
    >
      {/* Transformed viewport layer */}
      <div style={transformStyle} data-canvas-background="true">
        <CanvasDragContext.Provider value={handleNodeDragStart}>
          {children}
        </CanvasDragContext.Provider>
      </div>
    </div>
  );
}
