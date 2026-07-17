/**
 * Core MindMapStore implementation.
 *
 * Manages the mind map graph state including node CRUD, graph validation,
 * undo/redo history, and subscriber notification.
 */

import { v4 as uuidv4 } from "uuid";
import type {
  MindMapGraph,
  MindMapNode,
  SelectionState,
  HistoryStack,
  HistoryEntry,
  Position,
  NewNodeData,
  GraphMetadata,
} from "./types";

// ─── Constants ───────────────────────────────────────────────────────────────

const MAX_NODES = 10_000;
const MAX_CONTENT_LENGTH = 500;
const HISTORY_MAX_SIZE = 50;

// ─── Validation ──────────────────────────────────────────────────────────────

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates that a MindMapGraph maintains all tree invariants:
 * - Exactly one root (parentId === null)
 * - All non-root nodes reference an existing parent
 * - Bidirectional consistency (parent.childIds includes child, child.parentId references parent)
 * - No cycles
 * - Node count within limit
 */
export function validateGraph(graph: MindMapGraph): ValidationResult {
  const { nodes, rootId } = graph;

  // Check node count limit
  if (nodes.size > MAX_NODES) {
    return { valid: false, error: `Node count ${nodes.size} exceeds maximum of ${MAX_NODES}` };
  }

  // Check root exists
  const rootNode = nodes.get(rootId);
  if (!rootNode) {
    return { valid: false, error: `Root node '${rootId}' not found in graph` };
  }

  // Verify exactly one root (only one node with parentId === null)
  let rootCount = 0;
  for (const [, node] of nodes) {
    if (node.parentId === null) {
      rootCount++;
    }
  }
  if (rootCount !== 1) {
    return { valid: false, error: `Expected exactly 1 root node, found ${rootCount}` };
  }

  // Root node must have parentId === null
  if (rootNode.parentId !== null) {
    return { valid: false, error: "Root node must have parentId === null" };
  }

  // All non-root nodes must reference an existing parent
  for (const [id, node] of nodes) {
    if (id === rootId) continue;

    if (node.parentId === null) {
      return { valid: false, error: `Non-root node '${id}' has parentId === null` };
    }

    if (!nodes.has(node.parentId)) {
      return { valid: false, error: `Node '${id}' references non-existent parent '${node.parentId}'` };
    }
  }

  // Bidirectional consistency
  for (const [id, node] of nodes) {
    // Check that every childId references a node that points back
    for (const childId of node.childIds) {
      const child = nodes.get(childId);
      if (!child) {
        return { valid: false, error: `Node '${id}' references non-existent child '${childId}'` };
      }
      if (child.parentId !== id) {
        return {
          valid: false,
          error: `Bidirectional inconsistency: node '${id}' has child '${childId}', but child's parentId is '${child.parentId}'`,
        };
      }
    }

    // Check that parent's childIds includes this node
    if (node.parentId !== null) {
      const parent = nodes.get(node.parentId);
      if (parent && !parent.childIds.includes(id)) {
        return {
          valid: false,
          error: `Bidirectional inconsistency: node '${id}' has parentId '${node.parentId}', but parent's childIds does not include '${id}'`,
        };
      }
    }
  }

  // Cycle detection via DFS from root
  const visited = new Set<string>();
  const recursionStack = new Set<string>();

  function hasCycle(nodeId: string): boolean {
    visited.add(nodeId);
    recursionStack.add(nodeId);

    const node = nodes.get(nodeId);
    if (!node) return false;

    for (const childId of node.childIds) {
      if (!visited.has(childId)) {
        if (hasCycle(childId)) return true;
      } else if (recursionStack.has(childId)) {
        return true;
      }
    }

    recursionStack.delete(nodeId);
    return false;
  }

  if (hasCycle(rootId)) {
    return { valid: false, error: "Cycle detected in graph" };
  }

  // All nodes must be reachable from root
  if (visited.size !== nodes.size) {
    return {
      valid: false,
      error: `Not all nodes reachable from root. Reachable: ${visited.size}, Total: ${nodes.size}`,
    };
  }

  return { valid: true };
}

// ─── Content Validation ──────────────────────────────────────────────────────

function validateContent(content: string): ValidationResult {
  if (!content || content.trim().length === 0) {
    return { valid: false, error: "Content must not be empty or whitespace-only" };
  }
  if (content.length > MAX_CONTENT_LENGTH) {
    return { valid: false, error: `Content exceeds maximum length of ${MAX_CONTENT_LENGTH} characters` };
  }
  return { valid: true };
}

// ─── Deep Clone Utilities ────────────────────────────────────────────────────

function cloneNode(node: MindMapNode): MindMapNode {
  return {
    ...node,
    childIds: [...node.childIds],
    position: { ...node.position },
    metadata: {
      ...node.metadata,
      tags: node.metadata.tags ? [...node.metadata.tags] : undefined,
    },
  };
}

function cloneGraph(graph: MindMapGraph): MindMapGraph {
  const clonedNodes = new Map<string, MindMapNode>();
  for (const [id, node] of graph.nodes) {
    clonedNodes.set(id, cloneNode(node));
  }
  return {
    rootId: graph.rootId,
    nodes: clonedNodes,
    metadata: { ...graph.metadata },
  };
}

function cloneSelection(selection: SelectionState): SelectionState {
  return {
    selectedIds: new Set(selection.selectedIds),
    focusedId: selection.focusedId,
    editingId: selection.editingId,
  };
}

// ─── Store Interface ─────────────────────────────────────────────────────────

export interface MindMapStoreInstance {
  // State access
  getGraph(): MindMapGraph;
  getNode(id: string): MindMapNode | undefined;
  getSelection(): SelectionState;

  // Mutations
  createNode(content: string, parentId?: string, position?: Position): string;
  updateNode(id: string, updates: Partial<MindMapNode>): void;
  deleteNode(id: string): void;
  moveNode(id: string, newParentId: string): void;

  // Batch operations
  addNodes(parentId: string, nodes: NewNodeData[]): string[];

  // History
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;

  // Subscription
  subscribe(listener: () => void): () => void;

  // Validation flag
  isMutationRejected(): boolean;

  // Whole-graph replacement (used for import / loading sample data)
  loadGraph(newGraph: MindMapGraph): void;
}

// ─── Store Factory ───────────────────────────────────────────────────────────

export function createMindMapStore(): MindMapStoreInstance {
  // ─── Internal State ──────────────────────────────────────────────────────

  let graph: MindMapGraph;
  let selection: SelectionState = {
    selectedIds: new Set(),
    focusedId: null,
    editingId: null,
  };
  let mutationRejected = false;

  const listeners: Set<() => void> = new Set();

  const history: HistoryStack = {
    entries: [],
    currentIndex: -1,
    maxSize: HISTORY_MAX_SIZE,
  };

  // ─── Initialize with a valid root node ─────────────────────────────────

  const rootId = uuidv4();
  const now = Date.now();
  const rootNode: MindMapNode = {
    id: rootId,
    content: "New Node",
    parentId: null,
    childIds: [],
    position: { x: 0, y: 0 },
    isCollapsed: false,
    isAIGenerated: false,
    metadata: {},
    createdAt: now,
    updatedAt: now,
  };

  graph = {
    rootId,
    nodes: new Map([[rootId, rootNode]]),
    metadata: {
      title: "Untitled Mind Map",
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
  };

  // Push initial state to history
  pushHistory();

  // ─── Helper Functions ──────────────────────────────────────────────────

  function notify(): void {
    for (const listener of listeners) {
      listener();
    }
  }

  function pushHistory(): void {
    // Discard forward entries if we've undone
    if (history.currentIndex < history.entries.length - 1) {
      history.entries = history.entries.slice(0, history.currentIndex + 1);
    }

    const entry: HistoryEntry = {
      graph: cloneGraph(graph),
      selection: cloneSelection(selection),
      timestamp: Date.now(),
    };

    history.entries.push(entry);

    // Enforce max size
    if (history.entries.length > history.maxSize) {
      history.entries.shift();
    } else {
      history.currentIndex++;
    }
  }

  function rejectMutation(error: string): string {
    mutationRejected = true;
    return error;
  }

  // ─── Public API ────────────────────────────────────────────────────────

  function getGraph(): MindMapGraph {
    return graph;
  }

  function getNode(id: string): MindMapNode | undefined {
    return graph.nodes.get(id);
  }

  function getSelection(): SelectionState {
    return selection;
  }

  function isMutationRejected(): boolean {
    return mutationRejected;
  }

  function createNode(content: string, parentId?: string, position?: Position): string {
    mutationRejected = false;

    // Validate content
    const contentValidation = validateContent(content);
    if (!contentValidation.valid) {
      rejectMutation(contentValidation.error!);
      return "";
    }

    // Check node limit
    if (graph.nodes.size >= MAX_NODES) {
      rejectMutation(`Cannot create node: graph already has ${MAX_NODES} nodes`);
      return "";
    }

    // If parentId provided, verify it exists
    if (parentId !== undefined) {
      const parent = graph.nodes.get(parentId);
      if (!parent) {
        rejectMutation(`Parent node '${parentId}' not found in graph`);
        return "";
      }
    }

    const nodeId = uuidv4();
    const now = Date.now();

    const newNode: MindMapNode = {
      id: nodeId,
      content,
      parentId: parentId ?? null,
      childIds: [],
      position: position ?? { x: 0, y: 0 },
      isCollapsed: false,
      isAIGenerated: false,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    };

    // Add node to graph
    graph.nodes.set(nodeId, newNode);

    // If parentId provided, update parent's childIds
    if (parentId !== undefined) {
      const parent = graph.nodes.get(parentId)!;
      parent.childIds.push(nodeId);
    }

    // Validate resulting graph
    const validation = validateGraph(graph);
    if (!validation.valid) {
      // Rollback
      graph.nodes.delete(nodeId);
      if (parentId !== undefined) {
        const parent = graph.nodes.get(parentId);
        if (parent) {
          parent.childIds = parent.childIds.filter((id) => id !== nodeId);
        }
      }
      rejectMutation(validation.error!);
      return "";
    }

    // Update graph metadata
    graph.metadata.updatedAt = now;

    // Push to history and notify
    pushHistory();
    notify();

    return nodeId;
  }

  function updateNode(id: string, updates: Partial<MindMapNode>): void {
    mutationRejected = false;

    // Node must exist
    const node = graph.nodes.get(id);
    if (!node) {
      rejectMutation(`Node '${id}' not found in graph`);
      return;
    }

    // Reject attempts to change managed fields
    if ("id" in updates) {
      rejectMutation("Cannot update node ID");
      return;
    }
    if ("parentId" in updates) {
      rejectMutation("Cannot update parentId via updateNode; use moveNode instead");
      return;
    }
    if ("childIds" in updates) {
      rejectMutation("Cannot update childIds via updateNode; use createNode/deleteNode/moveNode instead");
      return;
    }

    // If content is being updated, validate it
    if ("content" in updates) {
      const contentValidation = validateContent(updates.content as string);
      if (!contentValidation.valid) {
        rejectMutation(contentValidation.error!);
        return;
      }
    }

    // Apply allowed updates — store EXACTLY what was provided (no normalization)
    const now = Date.now();

    if ("content" in updates) {
      node.content = updates.content as string;
    }
    if ("position" in updates && updates.position !== undefined) {
      node.position = { ...updates.position };
    }
    if ("isCollapsed" in updates && updates.isCollapsed !== undefined) {
      node.isCollapsed = updates.isCollapsed;
    }
    if ("isAIGenerated" in updates && updates.isAIGenerated !== undefined) {
      node.isAIGenerated = updates.isAIGenerated;
    }
    if ("isManuallyPositioned" in updates && updates.isManuallyPositioned !== undefined) {
      node.isManuallyPositioned = updates.isManuallyPositioned;
    }
    if ("metadata" in updates && updates.metadata !== undefined) {
      node.metadata = {
        ...updates.metadata,
        tags: updates.metadata.tags ? [...updates.metadata.tags] : undefined,
      };
    }

    node.updatedAt = now;
    graph.metadata.updatedAt = now;

    // Push to history and notify
    pushHistory();
    notify();
  }

  function deleteNode(id: string): void {
    mutationRejected = false;

    // If node doesn't exist, leave graph unchanged, don't push history
    const node = graph.nodes.get(id);
    if (!node) {
      return;
    }

    // Reject root node deletion
    if (id === graph.rootId) {
      rejectMutation("Cannot delete root node");
      return;
    }

    // Collect all descendants recursively
    function collectDescendants(nodeId: string): string[] {
      const descendants: string[] = [];
      const current = graph.nodes.get(nodeId);
      if (!current) return descendants;

      for (const childId of current.childIds) {
        descendants.push(childId);
        descendants.push(...collectDescendants(childId));
      }
      return descendants;
    }

    const descendantIds = collectDescendants(id);
    const allIdsToRemove = [id, ...descendantIds];

    // Remove node's ID from parent's childIds
    if (node.parentId !== null) {
      const parent = graph.nodes.get(node.parentId);
      if (parent) {
        parent.childIds = parent.childIds.filter((childId) => childId !== id);
      }
    }

    // Remove the node and all its descendants from the graph
    for (const nodeId of allIdsToRemove) {
      graph.nodes.delete(nodeId);
    }

    // Clear selection if deleted node (or any descendant) was selected
    const removedSet = new Set(allIdsToRemove);
    let selectionChanged = false;

    for (const selectedId of selection.selectedIds) {
      if (removedSet.has(selectedId)) {
        selection.selectedIds.delete(selectedId);
        selectionChanged = true;
      }
    }

    if (selection.focusedId && removedSet.has(selection.focusedId)) {
      selection.focusedId = null;
      selectionChanged = true;
    }

    if (selection.editingId && removedSet.has(selection.editingId)) {
      selection.editingId = null;
      selectionChanged = true;
    }

    // Update graph metadata
    graph.metadata.updatedAt = Date.now();

    // Push to history and notify
    pushHistory();
    notify();
  }

  function moveNode(id: string, newParentId: string): void {
    mutationRejected = false;

    // Check that node exists
    const node = graph.nodes.get(id);
    if (!node) {
      rejectMutation(`Node '${id}' not found in graph`);
      return;
    }

    // Reject moving root node
    if (id === graph.rootId) {
      rejectMutation("Cannot move root node");
      return;
    }

    // Check that new parent exists
    const newParent = graph.nodes.get(newParentId);
    if (!newParent) {
      rejectMutation(`Destination parent '${newParentId}' not found in graph`);
      return;
    }

    // If already at the target parent, this is a no-op but we still allow it
    // (moving to the same parent just appends to end of childIds)

    // Cycle detection: check if newParentId is the node itself or a descendant of the node
    if (newParentId === id) {
      rejectMutation("Cannot move node to itself (would create cycle)");
      return;
    }

    function isDescendant(ancestorId: string, potentialDescendantId: string): boolean {
      const ancestor = graph.nodes.get(ancestorId);
      if (!ancestor) return false;

      for (const childId of ancestor.childIds) {
        if (childId === potentialDescendantId) return true;
        if (isDescendant(childId, potentialDescendantId)) return true;
      }
      return false;
    }

    if (isDescendant(id, newParentId)) {
      rejectMutation("Cannot move node to its own descendant (would create cycle)");
      return;
    }

    // Perform the move:
    // 1. Remove from old parent's childIds
    const oldParentId = node.parentId;
    if (oldParentId !== null) {
      const oldParent = graph.nodes.get(oldParentId);
      if (oldParent) {
        oldParent.childIds = oldParent.childIds.filter((childId) => childId !== id);
      }
    }

    // 2. Update node's parentId
    node.parentId = newParentId;

    // 3. Add to END of new parent's childIds
    newParent.childIds.push(id);

    // 4. Update timestamps
    node.updatedAt = Date.now();
    graph.metadata.updatedAt = Date.now();

    // Push to history and notify
    pushHistory();
    notify();
  }

  function addNodes(parentId: string, nodes: NewNodeData[]): string[] {
    mutationRejected = false;

    // Per Requirement 9.3: ALWAYS push history and notify when addNodes is called,
    // even if the array is empty (any interaction with approval interface triggers this)
    const parent = graph.nodes.get(parentId);
    if (!parent) {
      rejectMutation(`Parent node '${parentId}' not found in graph`);
      return [];
    }

    // If empty array, still push history and notify (Req 9.3)
    if (nodes.length === 0) {
      const now = Date.now();
      graph.metadata.updatedAt = now;
      pushHistory();
      notify();
      return [];
    }

    // Validate ALL nodes first (all-or-nothing)
    for (let i = 0; i < nodes.length; i++) {
      const nodeData = nodes[i];
      const contentValidation = validateContent(nodeData.content);
      if (!contentValidation.valid) {
        rejectMutation(`Node at index ${i}: ${contentValidation.error}`);
        return [];
      }
    }

    // Check node limit (current + new nodes)
    if (graph.nodes.size + nodes.length > MAX_NODES) {
      rejectMutation(
        `Adding ${nodes.length} nodes would exceed maximum of ${MAX_NODES} (current: ${graph.nodes.size})`
      );
      return [];
    }

    // Create all nodes
    const now = Date.now();
    const createdIds: string[] = [];

    for (const nodeData of nodes) {
      const nodeId = uuidv4();
      const newNode: MindMapNode = {
        id: nodeId,
        content: nodeData.content,
        parentId: parentId,
        childIds: [],
        position: nodeData.position ? { ...nodeData.position } : { x: 0, y: 0 },
        isCollapsed: false,
        isAIGenerated: nodeData.isAIGenerated ?? false,
        metadata: nodeData.metadata
          ? {
              ...nodeData.metadata,
              tags: nodeData.metadata.tags ? [...nodeData.metadata.tags] : undefined,
            }
          : {},
        createdAt: now,
        updatedAt: now,
      };

      graph.nodes.set(nodeId, newNode);
      parent.childIds.push(nodeId);
      createdIds.push(nodeId);
    }

    // Validate resulting graph
    const validation = validateGraph(graph);
    if (!validation.valid) {
      // Rollback all created nodes
      for (const nodeId of createdIds) {
        graph.nodes.delete(nodeId);
      }
      parent.childIds = parent.childIds.filter((id) => !createdIds.includes(id));
      rejectMutation(validation.error!);
      return [];
    }

    // Update graph metadata
    graph.metadata.updatedAt = now;

    // Push SINGLE history entry for the batch and notify
    pushHistory();
    notify();

    return createdIds;
  }

  function undo(): void {
    if (history.currentIndex <= 0) {
      // At position 0 or below — block undo, leave graph unchanged
      return;
    }

    history.currentIndex--;
    const entry = history.entries[history.currentIndex];

    // Deep-clone the restored state to avoid sharing references
    graph = cloneGraph(entry.graph);
    selection = cloneSelection(entry.selection);

    notify();
  }

  function redo(): void {
    if (history.currentIndex >= history.entries.length - 1) {
      // No forward entries — leave graph unchanged
      return;
    }

    history.currentIndex++;
    const entry = history.entries[history.currentIndex];

    // Deep-clone the restored state to avoid sharing references
    graph = cloneGraph(entry.graph);
    selection = cloneSelection(entry.selection);

    notify();
  }

  function canUndo(): boolean {
    return history.currentIndex > 0;
  }

  function canRedo(): boolean {
    return history.currentIndex < history.entries.length - 1;
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function loadGraph(newGraph: MindMapGraph): void {
    mutationRejected = false;

    const validation = validateGraph(newGraph);
    if (!validation.valid) {
      rejectMutation(validation.error!);
      return;
    }

    graph = cloneGraph(newGraph);
    selection = { selectedIds: new Set(), focusedId: null, editingId: null };

    // Loading a graph resets history to a single entry (can't undo past a load)
    history.entries = [];
    history.currentIndex = -1;
    pushHistory();

    notify();
  }

  return {
    getGraph,
    getNode,
    getSelection,
    createNode,
    updateNode,
    deleteNode,
    moveNode,
    addNodes,
    undo,
    redo,
    canUndo,
    canRedo,
    subscribe,
    isMutationRejected,
    loadGraph,
  };
}
