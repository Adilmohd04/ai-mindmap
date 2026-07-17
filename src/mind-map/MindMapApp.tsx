/**
 * MindMapApp — Root application component that wires all mind map subsystems together.
 *
 * Responsibilities:
 * - Initializes the MindMapStore (loading from LocalStorage if available)
 * - Sets up AIOrchestrator with OfflineProvider
 * - Subscribes to store changes for re-rendering and layout recomputation
 * - Wires persistence (auto-save on state changes)
 * - Wires keyboard shortcuts globally
 * - Renders ToolbarPanel, MindMapCanvas (with NodeRenderer + EdgeRenderer), and AIPanel
 *
 * Requirements: 1.1, 1.4, 1.6, 4.3, 9.3
 */

import { useState, useEffect, useCallback, useMemo, useRef, useLayoutEffect } from "react";
import { createMindMapStore } from "./store";
import type { MindMapStoreInstance } from "./store";
import { computeLayout } from "./layout";
import { createAIOrchestrator } from "./ai/orchestrator";
import type { AIOrchestratorInstance } from "./ai/orchestrator";
import { OfflineProvider } from "./ai/offline-provider";
import { createLocalStoragePersistence } from "./persistence/local-storage";
import { createExportService } from "./persistence/export-service";
import { createSampleGraph } from "./sampleData";
import { computeBranchColors, getNodeColor, ROOT_COLOR } from "./branchColor";
import { MindMapCanvas, MIN_SCALE, MAX_SCALE } from "./components/MindMapCanvas";
import type { Viewport } from "./components/MindMapCanvas";
import { NodeRenderer } from "./components/NodeRenderer";
import { EdgeRenderer } from "./components/EdgeRenderer";
import { AIPanel } from "./components/AIPanel";
import { ToolbarPanel } from "./components/ToolbarPanel";
import type { LayoutMode } from "./components/ToolbarPanel";
import type {
  MindMapGraph,
  MindMapNode,
  Position,
  AIStatus,
  AISuggestion,
  ConnectionSuggestion,
  ReorganizeResult,
  LayoutOptions,
  LayoutResult,
} from "./types";

// ─── Constants ───────────────────────────────────────────────────────────────

/** Default label for newly created nodes (Req 1.1, 1.7). */
export const DEFAULT_NODE_LABEL = "New Node";

/** Maximum character length for node labels (Req 1.8). */
export const MAX_LABEL_LENGTH = 255;

const DEFAULT_LAYOUT_OPTIONS: LayoutOptions = {
  algorithm: "vertical",
  levelSpacing: 110,
  siblingGap: 50,
  nodeWidth: 180,
  nodeHeight: 56,
};

// ─── Exported Helper Functions (Node Creation Flow) ──────────────────────────

/**
 * Truncates a label to MAX_LABEL_LENGTH characters (Req 1.8).
 */
export function truncateLabel(content: string): string {
  if (content.length > MAX_LABEL_LENGTH) {
    return content.slice(0, MAX_LABEL_LENGTH);
  }
  return content;
}

/**
 * Creates a new node with the default label at the given position.
 * If parentId is not provided, creates as child of the root.
 * Returns the new node ID (Req 1.1).
 */
export function handleNodeCreate(
  store: MindMapStoreInstance,
  position: Position,
  parentId?: string
): string {
  const parent = parentId ?? store.getGraph().rootId;
  return store.createNode(DEFAULT_NODE_LABEL, parent, position);
}

/**
 * Handles committing an edit to a node's content.
 * - If content is empty/whitespace-only, retains the current node content (Req 1.7).
 * - If content exceeds MAX_LABEL_LENGTH, truncates it (Req 1.8).
 */
export function handleEditCommit(
  store: MindMapStoreInstance,
  nodeId: string,
  content: string
): void {
  if (!content || content.trim().length === 0) {
    return;
  }
  const truncated = truncateLabel(content);
  store.updateNode(nodeId, { content: truncated });
}

// ─── Component ───────────────────────────────────────────────────────────────

export function MindMapApp(): React.JSX.Element {
  // ─── Initialize Store (hydrate from LocalStorage if available) ────────────

  const [store] = useState<MindMapStoreInstance>(() => {
    const newStore = createMindMapStore();
    const persistence = createLocalStoragePersistence();
    const loadResult = persistence.load();
    if (loadResult.graph) {
      newStore.loadGraph(loadResult.graph);
    }
    return newStore;
  });

  // ─── Persistence ───────────────────────────────────────────────────────────

  const persistence = useMemo(() => createLocalStoragePersistence(), []);
  const exportService = useMemo(() => createExportService(), []);

  useEffect(() => {
    const cleanup = persistence.setupAutoSave(store);
    return cleanup;
  }, [store, persistence]);

  // ─── AI Orchestrator ───────────────────────────────────────────────────────

  const orchestrator = useMemo<AIOrchestratorInstance>(() => {
    const offlineProvider = new OfflineProvider();
    return createAIOrchestrator(offlineProvider, () => store.getGraph());
  }, [store]);

  // ─── React State (synced with store) ───────────────────────────────────────

  const [graph, setGraph] = useState<MindMapGraph>(() => store.getGraph());
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("vertical");
  const [toast, setToast] = useState<string | null>(null);
  const [viewport, setViewport] = useState<Viewport>({ offset: { x: 0, y: 0 }, scale: 1 });
  const [viewportSize, setViewportSize] = useState({ width: 800, height: 600 });
  const canvasWrapperRef = useRef<HTMLDivElement>(null);

  // AI state
  const [aiStatus, setAiStatus] = useState<AIStatus>("idle");
  const [expansionSuggestions, setExpansionSuggestions] = useState<AISuggestion[] | undefined>();
  const [summary, setSummary] = useState<string | undefined>();
  const [connectionSuggestions, setConnectionSuggestions] = useState<ConnectionSuggestion[] | undefined>();
  const [reorganizationResult, setReorganizationResult] = useState<ReorganizeResult | undefined>();
  const [aiError, setAiError] = useState<string | undefined>();

  // ─── Subscribe to store changes ───────────────────────────────────────────

  useEffect(() => {
    const unsubscribe = store.subscribe(() => {
      setGraph(store.getGraph());
    });
    return unsubscribe;
  }, [store]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  // ─── Layout Computation ────────────────────────────────────────────────────

  const layoutResult: LayoutResult = useMemo(() => {
    const options: LayoutOptions = {
      ...DEFAULT_LAYOUT_OPTIONS,
      algorithm: layoutMode,
    };
    return computeLayout(graph, options);
  }, [graph, layoutMode]);

  // ─── Branch Colors ─────────────────────────────────────────────────────────

  const branchColors = useMemo(() => computeBranchColors(graph), [graph]);

  // ─── Track canvas viewport pixel size for fit-to-view calculations ────────

  useLayoutEffect(() => {
    const el = canvasWrapperRef.current;
    if (!el) return;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        setViewportSize({ width: entry.contentRect.width, height: entry.contentRect.height });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /**
   * Computes a viewport (offset + scale) that fits the entire graph within
   * the visible canvas area, with generous padding.
   */
  const computeFitViewport = useCallback((): Viewport => {
    const positions = Array.from(layoutResult.positions.values());
    if (positions.length === 0) {
      return { offset: { x: viewportSize.width / 2, y: viewportSize.height / 2 }, scale: 1 };
    }

    const halfW = DEFAULT_LAYOUT_OPTIONS.nodeWidth / 2;
    const halfH = DEFAULT_LAYOUT_OPTIONS.nodeHeight / 2;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pos of positions) {
      minX = Math.min(minX, pos.x - halfW);
      maxX = Math.max(maxX, pos.x + halfW);
      minY = Math.min(minY, pos.y - halfH);
      maxY = Math.max(maxY, pos.y + halfH);
    }

    const contentWidth = Math.max(1, maxX - minX);
    const contentHeight = Math.max(1, maxY - minY);
    const padding = 80;

    const scaleX = (viewportSize.width - padding * 2) / contentWidth;
    const scaleY = (viewportSize.height - padding * 2) / contentHeight;
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(scaleX, scaleY, 1)));

    const contentCenterX = (minX + maxX) / 2;
    const contentCenterY = (minY + maxY) / 2;

    return {
      offset: {
        x: viewportSize.width / 2 - contentCenterX * scale,
        y: viewportSize.height / 2 - contentCenterY * scale,
      },
      scale,
    };
  }, [layoutResult, viewportSize]);

  const handleFitView = useCallback(() => {
    setViewport(computeFitViewport());
  }, [computeFitViewport]);

  const handleCenterView = useCallback(() => {
    setViewport((prev) => {
      const fitted = computeFitViewport();
      // "Center" keeps current zoom level but re-centers content
      return { offset: fitted.offset, scale: prev.scale };
    });
  }, [computeFitViewport]);

  const handleZoomIn = useCallback(() => {
    setViewport((prev) => {
      const newScale = Math.min(MAX_SCALE, prev.scale * 1.2);
      const centerX = viewportSize.width / 2;
      const centerY = viewportSize.height / 2;
      const canvasX = (centerX - prev.offset.x) / prev.scale;
      const canvasY = (centerY - prev.offset.y) / prev.scale;
      return {
        offset: { x: centerX - canvasX * newScale, y: centerY - canvasY * newScale },
        scale: newScale,
      };
    });
  }, [viewportSize]);

  const handleZoomOut = useCallback(() => {
    setViewport((prev) => {
      const newScale = Math.max(MIN_SCALE, prev.scale / 1.2);
      const centerX = viewportSize.width / 2;
      const centerY = viewportSize.height / 2;
      const canvasX = (centerX - prev.offset.x) / prev.scale;
      const canvasY = (centerY - prev.offset.y) / prev.scale;
      return {
        offset: { x: centerX - canvasX * newScale, y: centerY - canvasY * newScale },
        scale: newScale,
      };
    });
  }, [viewportSize]);

  // Fit the view once we know the real viewport size and the initial graph is laid out,
  // and again whenever the node count changes (structural change: add/delete/AI-expand/import).
  // We deliberately do NOT re-fit on every render (e.g. while dragging a node or editing text),
  // only when the node COUNT changes, so users don't lose their pan/zoom while working.
  const hasAutoFitted = useRef(false);
  const lastFittedNodeCount = useRef(0);
  useEffect(() => {
    if (viewportSize.width === 0 || layoutResult.positions.size === 0) return;

    const isFirstFit = !hasAutoFitted.current;
    const nodeCountChanged = graph.nodes.size !== lastFittedNodeCount.current;

    if (isFirstFit || nodeCountChanged) {
      hasAutoFitted.current = true;
      lastFittedNodeCount.current = graph.nodes.size;
      setViewport(computeFitViewport());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewportSize.width, layoutResult.positions.size, graph.nodes.size]);

  // ─── Selected Node ─────────────────────────────────────────────────────────

  const selectedNode: MindMapNode | null = useMemo(() => {
    if (!selectedNodeId) return null;
    return graph.nodes.get(selectedNodeId) ?? null;
  }, [graph, selectedNodeId]);

  // ─── Node Interaction Handlers ─────────────────────────────────────────────

  const handleNodeSelect = useCallback((nodeId: string | null) => {
    setSelectedNodeId(nodeId);
    if (nodeId === null) {
      setEditingNodeId(null);
    }
  }, []);

  const handleNodeCreateCallback = useCallback(
    (position: Position, parentId?: string) => {
      const parent = parentId ?? graph.rootId;
      const newId = store.createNode(DEFAULT_NODE_LABEL, parent, position);
      if (newId) {
        setSelectedNodeId(newId);
        setEditingNodeId(newId);
      }
    },
    [store, graph.rootId]
  );

  /** "Add Node" toolbar button — adds a child of the selected node, or root. */
  const handleAddNodeButton = useCallback(() => {
    const parentId = selectedNodeId ?? graph.rootId;
    // If the parent is collapsed, the new child would be created but hidden —
    // expand it first so the new node is always immediately visible.
    const parent = store.getNode(parentId);
    if (parent?.isCollapsed) {
      store.updateNode(parentId, { isCollapsed: false });
    }
    const newId = store.createNode(DEFAULT_NODE_LABEL, parentId);
    if (newId) {
      setSelectedNodeId(newId);
      setEditingNodeId(newId);
    }
  }, [store, selectedNodeId, graph.rootId]);

  /** "+" hover button on a node — adds a child of that specific node. */
  const handleAddChildToNode = useCallback(
    (nodeId: string) => {
      // Same auto-expand safeguard as the toolbar Add Node button.
      const parent = store.getNode(nodeId);
      if (parent?.isCollapsed) {
        store.updateNode(nodeId, { isCollapsed: false });
      }
      const newId = store.createNode(DEFAULT_NODE_LABEL, nodeId);
      if (newId) {
        setSelectedNodeId(newId);
        setEditingNodeId(newId);
      }
    },
    [store]
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      store.deleteNode(nodeId);
      if (store.isMutationRejected()) {
        setToast("The root node can't be deleted.");
        return;
      }
      if (selectedNodeId === nodeId) {
        setSelectedNodeId(null);
      }
    },
    [store, selectedNodeId]
  );

  /** Enter key on a selected node — creates a sibling (same parent) and enters edit mode. */
  const handleAddSiblingToNode = useCallback(
    (nodeId: string) => {
      const node = store.getNode(nodeId);
      if (!node || node.parentId === null) {
        // Root has no parent to sibling under — fall back to adding a child.
        handleAddChildToNode(nodeId);
        return;
      }
      const newId = store.createNode(DEFAULT_NODE_LABEL, node.parentId);
      if (newId) {
        setSelectedNodeId(newId);
        setEditingNodeId(newId);
      }
    },
    [store, handleAddChildToNode]
  );

  /** Ctrl+D — duplicates the selected node (content + metadata) as a new sibling. */
  const handleDuplicateNode = useCallback(
    (nodeId: string) => {
      const node = store.getNode(nodeId);
      if (!node || node.parentId === null) {
        setToast("The root node can't be duplicated.");
        return;
      }
      const newId = store.createNode(node.content, node.parentId, node.position);
      if (newId) {
        store.updateNode(newId, { metadata: node.metadata, isAIGenerated: node.isAIGenerated });
        setSelectedNodeId(newId);
        setToast("Node duplicated");
      }
    },
    [store]
  );

  const handleNodeMove = useCallback(
    (nodeId: string, position: Position) => {
      // Root always stays auto-positioned at the layout origin so the tree
      // keeps a stable anchor point; dragging it would fight the layout engine.
      if (nodeId === graph.rootId) return;
      store.updateNode(nodeId, { position, isManuallyPositioned: true });
    },
    [store, graph.rootId]
  );

  /** Toolbar/context action to release a node back to auto-layout. */
  const handleResetNodePosition = useCallback(
    (nodeId: string) => {
      store.updateNode(nodeId, { isManuallyPositioned: false });
    },
    [store]
  );

  const handleNodeEdit = useCallback(
    (nodeId: string, content: string) => {
      store.updateNode(nodeId, { content });
    },
    [store]
  );

  const handleStartEdit = useCallback((nodeId: string) => {
    setEditingNodeId(nodeId);
  }, []);

  const handleEndEdit = useCallback(() => {
    setEditingNodeId(null);
  }, []);

  const handleNodeExpand = useCallback(
    (nodeId: string) => {
      store.updateNode(nodeId, { isCollapsed: false });
    },
    [store]
  );

  const handleNodeCollapse = useCallback(
    (nodeId: string) => {
      store.updateNode(nodeId, { isCollapsed: true });
    },
    [store]
  );

  const handleNodeClickSelect = useCallback((nodeId: string) => {
    setSelectedNodeId(nodeId);
  }, []);

  // ─── Toolbar Handlers ──────────────────────────────────────────────────────

  const handleUndo = useCallback(() => store.undo(), [store]);
  const handleRedo = useCallback(() => store.redo(), [store]);
  const handleLayoutChange = useCallback((mode: LayoutMode) => setLayoutMode(mode), []);

  const handleLoadSample = useCallback(() => {
    store.loadGraph(createSampleGraph());
    setSelectedNodeId(null);
    setToast("Loaded sample mind map");
  }, [store]);

  const handleExport = useCallback(() => {
    const result = exportService.exportToJSON(store.getGraph());
    if (result.success && result.data) {
      const blob = new Blob([result.data], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${graph.metadata.title || "mind-map"}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setToast("Exported mind map as JSON");
    } else {
      setToast(result.error ?? "Export failed");
    }
  }, [store, exportService, graph.metadata.title]);

  const handleImport = useCallback(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;

      const text = await file.text();
      const result = exportService.importFromJSON(text);
      if (result.success && result.graph) {
        store.loadGraph(result.graph);
        setSelectedNodeId(null);
        setToast("Imported mind map");
      } else {
        setToast(result.error ?? "Import failed: invalid file");
      }
    };
    input.click();
  }, [exportService, store]);

  // ─── AI Panel Handlers ─────────────────────────────────────────────────────

  const handleAIExpand = useCallback(
    async (nodeId: string, options: { depth: number; maxChildren: number; style: "brainstorm" | "structured" | "creative" }) => {
      setAiStatus("loading");
      setAiError(undefined);
      setExpansionSuggestions(undefined);

      try {
        const result = await orchestrator.expandNode(nodeId, options);
        setExpansionSuggestions(result.data);
        setAiStatus(result.fallbackUsed ? "error" : "idle");
        if (result.fallbackUsed) {
          setAiError("Primary AI unavailable. Showing offline suggestions.");
        }
      } catch (err) {
        setAiStatus("error");
        setAiError(err instanceof Error ? err.message : "AI expansion failed");
      }
    },
    [orchestrator]
  );

  const handleAISummarize = useCallback(
    async (nodeId: string) => {
      setAiStatus("loading");
      setAiError(undefined);
      setSummary(undefined);

      try {
        const result = await orchestrator.summarizeSubtree(nodeId);
        setSummary(result.data);
        setAiStatus(result.fallbackUsed ? "error" : "idle");
        if (result.fallbackUsed) {
          setAiError("Primary AI unavailable. Showing offline summary.");
        }
      } catch (err) {
        setAiStatus("error");
        setAiError(err instanceof Error ? err.message : "This node has no children to summarize yet.");
      }
    },
    [orchestrator]
  );

  const handleAISuggestConnections = useCallback(
    async (nodeId: string) => {
      setAiStatus("loading");
      setAiError(undefined);
      setConnectionSuggestions(undefined);

      try {
        const result = await orchestrator.suggestConnections(nodeId);
        setConnectionSuggestions(result.data);
        setAiStatus(result.fallbackUsed ? "error" : "idle");
        if (result.fallbackUsed) {
          setAiError("Primary AI unavailable. Showing offline suggestions.");
        }
      } catch (err) {
        setAiStatus("error");
        setAiError(err instanceof Error ? err.message : "Connection suggestions failed");
      }
    },
    [orchestrator]
  );

  const handleAIReorganize = useCallback(
    async (nodeId: string) => {
      setAiStatus("loading");
      setAiError(undefined);
      setReorganizationResult(undefined);

      try {
        const result = await orchestrator.reorganizeBranch(nodeId);
        setReorganizationResult(result.data);
        setAiStatus(result.fallbackUsed ? "error" : "idle");
        if (result.fallbackUsed) {
          setAiError("Primary AI unavailable. Showing offline reorganization.");
        }
      } catch (err) {
        setAiStatus("error");
        setAiError(err instanceof Error ? err.message : "Reorganization failed");
      }
    },
    [orchestrator]
  );

  const handleApproveExpansion = useCallback(
    (suggestions: AISuggestion[]) => {
      if (!selectedNodeId || suggestions.length === 0) {
        setExpansionSuggestions(undefined);
        return;
      }
      store.addNodes(
        selectedNodeId,
        suggestions.map((s) => ({
          content: s.content,
          isAIGenerated: true,
        }))
      );
      setExpansionSuggestions(undefined);
      setToast(`Added ${suggestions.length} node${suggestions.length === 1 ? "" : "s"}`);
    },
    [store, selectedNodeId]
  );

  const handleApproveConnection = useCallback((_connection: ConnectionSuggestion) => {
    // Cross-links are noted but not structurally applied in this tree-based model.
    setConnectionSuggestions(undefined);
  }, []);

  const handleApproveReorganization = useCallback(
    (moves: Array<{ nodeId: string; newParentId: string }>) => {
      for (const move of moves) {
        store.moveNode(move.nodeId, move.newParentId);
      }
      setReorganizationResult(undefined);
    },
    [store]
  );

  // ─── Global Keyboard Shortcuts ─────────────────────────────────────────────

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // While editing (textarea focused), only Ctrl/Cmd shortcuts should fire —
      // plain keys like Delete/Tab/Enter must be handled by the textarea itself.
      const activeTag = (e.target as HTMLElement)?.tagName;
      const isTyping = activeTag === "TEXTAREA" || activeTag === "INPUT";

      if (!selectedNodeId) return;

      if (!isTyping && !editingNodeId) {
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          handleDeleteNode(selectedNodeId);
          return;
        }

        if (e.key === "Tab") {
          e.preventDefault();
          handleAddChildToNode(selectedNodeId);
          return;
        }

        if (e.key === "Enter") {
          e.preventDefault();
          handleAddSiblingToNode(selectedNodeId);
          return;
        }

        if (e.key === "F2") {
          e.preventDefault();
          setEditingNodeId(selectedNodeId);
          return;
        }

        if (e.key === "Escape") {
          setSelectedNodeId(null);
          return;
        }
      }

      // Ctrl+D works whether editing or not, but we skip it while typing in a
      // text field elsewhere in the app to avoid hijacking browser bookmarks there.
      if (!isTyping && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        handleDuplicateNode(selectedNodeId);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    selectedNodeId,
    editingNodeId,
    handleDeleteNode,
    handleAddChildToNode,
    handleAddSiblingToNode,
    handleDuplicateNode,
  ]);

  const nodeCount = graph.nodes.size;

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-screen w-screen bg-slate-50">
      <ToolbarPanel
        title={graph.metadata.title || "Untitled Mind Map"}
        canUndo={store.canUndo()}
        canRedo={store.canRedo()}
        layoutMode={layoutMode}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onLayoutChange={handleLayoutChange}
        onExport={handleExport}
        onImport={handleImport}
        onLoadSample={handleLoadSample}
        onAddNode={handleAddNodeButton}
      />

      <div className="flex flex-1 overflow-hidden relative" ref={canvasWrapperRef}>
        {/* Canvas in the center */}
        <MindMapCanvas
          graph={graph}
          selection={{
            selectedIds: selectedNodeId ? new Set([selectedNodeId]) : new Set(),
            focusedId: selectedNodeId,
            editingId: editingNodeId,
          }}
          viewport={viewport}
          onViewportChange={setViewport}
          onNodeSelect={handleNodeSelect}
          onNodeMove={handleNodeMove}
          onNodeCreate={handleNodeCreateCallback}
          nodePositions={layoutResult.positions}
        >
          <EdgeRenderer
            graph={graph}
            positions={layoutResult.positions}
            nodeWidth={DEFAULT_LAYOUT_OPTIONS.nodeWidth}
            nodeHeight={DEFAULT_LAYOUT_OPTIONS.nodeHeight}
            colors={branchColors}
          />

          {Array.from(graph.nodes.values()).map((node) => {
            const pos = layoutResult.positions.get(node.id);
            if (!pos) return null;

            const positionedNode = { ...node, position: pos };
            const color = node.id === graph.rootId ? ROOT_COLOR : getNodeColor(branchColors, node.id);

            return (
              <NodeRenderer
                key={node.id}
                node={positionedNode}
                isSelected={selectedNodeId === node.id}
                isEditing={editingNodeId === node.id}
                isRoot={node.id === graph.rootId}
                color={color}
                onEdit={handleNodeEdit}
                onStartEdit={handleStartEdit}
                onEndEdit={handleEndEdit}
                onExpand={handleNodeExpand}
                onCollapse={handleNodeCollapse}
                onSelect={handleNodeClickSelect}
                onAddChild={handleAddChildToNode}
                onDelete={handleDeleteNode}
              />
            );
          })}
        </MindMapCanvas>

        {/* Floating zoom / view controls (bottom-left of canvas) */}
        <div className="absolute bottom-6 left-6 flex items-center gap-1 bg-white rounded-lg shadow-md border border-gray-200 p-1">
          <button
            onClick={handleZoomOut}
            className="w-8 h-8 flex items-center justify-center rounded text-gray-600 hover:bg-gray-100 text-lg font-medium"
            title="Zoom out"
            aria-label="Zoom out"
          >
            −
          </button>
          <span className="w-12 text-center text-xs text-gray-500 font-mono tabular-nums">
            {Math.round(viewport.scale * 100)}%
          </span>
          <button
            onClick={handleZoomIn}
            className="w-8 h-8 flex items-center justify-center rounded text-gray-600 hover:bg-gray-100 text-lg font-medium"
            title="Zoom in"
            aria-label="Zoom in"
          >
            +
          </button>
          <div className="w-px h-6 bg-gray-200 mx-0.5" aria-hidden="true" />
          <button
            onClick={handleFitView}
            className="px-2.5 h-8 flex items-center justify-center rounded text-gray-600 hover:bg-gray-100 text-xs font-medium"
            title="Fit entire map to screen"
          >
            Fit
          </button>
          <button
            onClick={handleCenterView}
            className="px-2.5 h-8 flex items-center justify-center rounded text-gray-600 hover:bg-gray-100 text-xs font-medium"
            title="Center map"
          >
            Center
          </button>
        </div>

        {/* Hint overlay shown for a brand-new, single-node map */}
        {nodeCount === 1 && (
          <div className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 bg-white/90 backdrop-blur px-4 py-2 rounded-full border border-gray-200 shadow-sm text-sm text-gray-500">
            Double-click the node to rename it, or double-click empty space to add a new one
          </div>
        )}

        {/* Toast notification */}
        {toast && (
          <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 bg-gray-900 text-white text-sm px-4 py-2 rounded-full shadow-lg">
            {toast}
          </div>
        )}

        {/* AI Panel on the right */}
        <AIPanel
          selectedNode={selectedNode}
          aiStatus={aiStatus}
          onExpand={handleAIExpand}
          onSummarize={handleAISummarize}
          onSuggestConnections={handleAISuggestConnections}
          onReorganize={handleAIReorganize}
          onApproveExpansion={handleApproveExpansion}
          onApproveConnection={handleApproveConnection}
          onApproveReorganization={handleApproveReorganization}
          expansionSuggestions={expansionSuggestions}
          summary={summary}
          connectionSuggestions={connectionSuggestions}
          reorganizationResult={reorganizationResult}
          error={aiError}
        />
      </div>
    </div>
  );
}

export default MindMapApp;
