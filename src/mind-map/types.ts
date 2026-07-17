/**
 * Core TypeScript interfaces and data models for the AI Mind Map application.
 *
 * These types define the shape of all data structures used throughout the
 * mind map: nodes, graphs, AI interactions, layout, selection, and history.
 */

// ─── Geometry ────────────────────────────────────────────────────────────────

/** 2D position on the canvas. */
export interface Position {
  x: number;
  y: number;
}

// ─── Node & Graph ────────────────────────────────────────────────────────────

/** Optional metadata attached to a mind map node. */
export interface NodeMetadata {
  color?: string;
  icon?: string;
  notes?: string;
  tags?: string[];
  priority?: "low" | "medium" | "high";
}

/** A single node in the mind map tree. */
export interface MindMapNode {
  id: string;
  content: string;
  parentId: string | null;
  childIds: string[];
  position: Position;
  isCollapsed: boolean;
  isAIGenerated: boolean;
  /**
   * True once the user has manually dragged this node. When true, the
   * LayoutEngine preserves `position` exactly instead of recomputing it
   * from the tree structure. Defaults to false for nodes placed by the
   * layout engine or created programmatically.
   */
  isManuallyPositioned?: boolean;
  metadata: NodeMetadata;
  createdAt: number;
  updatedAt: number;
}

/** Metadata for the overall mind map graph. */
export interface GraphMetadata {
  title: string;
  createdAt: number;
  updatedAt: number;
  version: number;
}

/** The full mind map graph structure. */
export interface MindMapGraph {
  rootId: string;
  nodes: Map<string, MindMapNode>;
  metadata: GraphMetadata;
}

// ─── Selection & History ─────────────────────────────────────────────────────

/** Tracks which nodes are selected, focused, or being edited. */
export interface SelectionState {
  selectedIds: Set<string>;
  focusedId: string | null;
  editingId: string | null;
}

/** A snapshot of the graph and selection at a point in time. */
export interface HistoryEntry {
  graph: MindMapGraph;
  selection: SelectionState;
  timestamp: number;
}

/** Bounded stack of history entries for undo/redo. */
export interface HistoryStack {
  entries: HistoryEntry[];
  currentIndex: number;
  maxSize: number;
}

// ─── AI Types ────────────────────────────────────────────────────────────────

/** A single AI-generated suggestion for a child node. */
export interface AISuggestion {
  id: string;
  content: string;
  confidence: number;
  reasoning?: string;
}

/** Options controlling how the AI expands a node. */
export interface ExpandOptions {
  depth: number;
  maxChildren: number;
  style: "brainstorm" | "structured" | "creative";
}

/** AI-suggested connection between two nodes. */
export interface ConnectionSuggestion {
  sourceId: string;
  targetId: string;
  label: string;
  confidence: number;
}

/** Result of an AI-driven branch reorganization. */
export interface ReorganizeResult {
  moves: Array<{ nodeId: string; newParentId: string; reasoning?: string }>;
  reasoning: string;
}

/** Current status of AI operations. */
export type AIStatus = "idle" | "loading" | "streaming" | "error";

/** Data describing a subtree passed to the AI for reorganization. */
export interface SubtreeData {
  rootNode: MindMapNode;
  descendants: MindMapNode[];
}

/**
 * Provider interface that abstracts AI capabilities.
 * Implementations can be offline (rule-based) or online (LLM-powered).
 */
export interface AIProvider {
  generateChildren(
    content: string,
    context: string[],
    options: ExpandOptions
  ): Promise<AISuggestion[]>;
  summarize(contents: string[]): Promise<string>;
  suggestConnections(
    node: string,
    siblings: string[]
  ): Promise<ConnectionSuggestion[]>;
  reorganize(subtree: SubtreeData): Promise<ReorganizeResult>;
}

// ─── Layout ──────────────────────────────────────────────────────────────────

/** Configuration options for the layout engine. */
export interface LayoutOptions {
  algorithm: "horizontal" | "vertical" | "radial";
  levelSpacing: number;
  siblingGap: number;
  nodeWidth: number;
  nodeHeight: number;
}

/** Result produced by the layout engine. */
export interface LayoutResult {
  positions: Map<string, Position>;
  boundingBox: { width: number; height: number };
}

// ─── Utility Types ───────────────────────────────────────────────────────────

/** Data required to create a new node (used in batch operations). */
export interface NewNodeData {
  content: string;
  isAIGenerated?: boolean;
  position?: Position;
  metadata?: NodeMetadata;
}
