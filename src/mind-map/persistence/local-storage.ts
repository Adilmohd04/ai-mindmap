/**
 * LocalStorage persistence layer for the MindMapGraph.
 *
 * Provides debounced auto-save on graph state changes, load from LocalStorage
 * on application start, and graceful handling of corrupt/missing data and
 * storage quota exceeded scenarios.
 *
 * Requirements: 8.1, 8.2, 8.3, 8.7
 */

import type { MindMapGraph, MindMapNode, GraphMetadata } from "../types";
import type { MindMapStoreInstance } from "../store";

// ─── Constants ───────────────────────────────────────────────────────────────

const DEFAULT_STORAGE_KEY = "mind-map-graph";
const DEBOUNCE_MS = 500;

// ─── Types ───────────────────────────────────────────────────────────────────

export interface PersistenceResult {
  success: boolean;
  error?: string;
  quotaExceeded?: boolean;
}

export interface LoadResult {
  graph: MindMapGraph | null;
  error?: string;
}

export interface LocalStoragePersistence {
  save(graph: MindMapGraph): PersistenceResult;
  load(): LoadResult;
  clear(): void;
  setupAutoSave(store: MindMapStoreInstance): () => void;
}

// ─── Serialization Helpers ───────────────────────────────────────────────────

/**
 * Serialized format of the graph stored in JSON.
 * Map and Set are converted to arrays/objects for JSON compatibility.
 */
interface SerializedGraph {
  rootId: string;
  nodes: Array<[string, SerializedNode]>;
  metadata: GraphMetadata;
}

interface SerializedNode {
  id: string;
  content: string;
  parentId: string | null;
  childIds: string[];
  position: { x: number; y: number };
  isCollapsed: boolean;
  isAIGenerated: boolean;
  isManuallyPositioned?: boolean;
  metadata: {
    color?: string;
    icon?: string;
    notes?: string;
    tags?: string[];
    priority?: "low" | "medium" | "high";
  };
  createdAt: number;
  updatedAt: number;
}

function serializeGraph(graph: MindMapGraph): string {
  const serialized: SerializedGraph = {
    rootId: graph.rootId,
    nodes: Array.from(graph.nodes.entries()),
    metadata: { ...graph.metadata },
  };
  return JSON.stringify(serialized);
}

function deserializeGraph(json: string): MindMapGraph {
  const parsed = JSON.parse(json);
  validateSerializedGraph(parsed);

  const nodes = new Map<string, MindMapNode>();
  for (const [id, node] of parsed.nodes) {
    nodes.set(id, {
      id: node.id,
      content: node.content,
      parentId: node.parentId,
      childIds: [...node.childIds],
      position: { x: node.position.x, y: node.position.y },
      isCollapsed: node.isCollapsed,
      isAIGenerated: node.isAIGenerated,
      isManuallyPositioned: node.isManuallyPositioned === true,
      metadata: {
        ...node.metadata,
        tags: node.metadata.tags ? [...node.metadata.tags] : undefined,
      },
      createdAt: node.createdAt,
      updatedAt: node.updatedAt,
    });
  }

  return {
    rootId: parsed.rootId,
    nodes,
    metadata: {
      title: parsed.metadata.title,
      createdAt: parsed.metadata.createdAt,
      updatedAt: parsed.metadata.updatedAt,
      version: parsed.metadata.version,
    },
  };
}

/**
 * Validates the shape of a serialized graph object.
 * Throws an Error if the data doesn't conform to the expected schema.
 */
function validateSerializedGraph(data: unknown): asserts data is SerializedGraph {
  if (data === null || typeof data !== "object") {
    throw new Error("Invalid graph data: expected an object");
  }

  const obj = data as Record<string, unknown>;

  if (typeof obj.rootId !== "string" || obj.rootId.length === 0) {
    throw new Error("Invalid graph data: rootId must be a non-empty string");
  }

  if (!Array.isArray(obj.nodes)) {
    throw new Error("Invalid graph data: nodes must be an array");
  }

  if (obj.nodes.length === 0) {
    throw new Error("Invalid graph data: nodes array must not be empty");
  }

  // Validate metadata
  if (obj.metadata === null || typeof obj.metadata !== "object") {
    throw new Error("Invalid graph data: metadata must be an object");
  }

  const metadata = obj.metadata as Record<string, unknown>;
  if (typeof metadata.title !== "string") {
    throw new Error("Invalid graph data: metadata.title must be a string");
  }
  if (typeof metadata.createdAt !== "number") {
    throw new Error("Invalid graph data: metadata.createdAt must be a number");
  }
  if (typeof metadata.updatedAt !== "number") {
    throw new Error("Invalid graph data: metadata.updatedAt must be a number");
  }
  if (typeof metadata.version !== "number") {
    throw new Error("Invalid graph data: metadata.version must be a number");
  }

  // Validate each node entry
  let rootFound = false;
  for (let i = 0; i < obj.nodes.length; i++) {
    const entry = obj.nodes[i];
    if (!Array.isArray(entry) || entry.length !== 2) {
      throw new Error(`Invalid graph data: nodes[${i}] must be a [key, value] tuple`);
    }

    const [key, node] = entry;
    if (typeof key !== "string" || key.length === 0) {
      throw new Error(`Invalid graph data: nodes[${i}] key must be a non-empty string`);
    }

    if (node === null || typeof node !== "object") {
      throw new Error(`Invalid graph data: nodes[${i}] value must be an object`);
    }

    const n = node as Record<string, unknown>;
    if (typeof n.id !== "string" || n.id !== key) {
      throw new Error(`Invalid graph data: nodes[${i}].id must match the key`);
    }
    if (typeof n.content !== "string") {
      throw new Error(`Invalid graph data: nodes[${i}].content must be a string`);
    }
    if (n.parentId !== null && typeof n.parentId !== "string") {
      throw new Error(`Invalid graph data: nodes[${i}].parentId must be a string or null`);
    }
    if (!Array.isArray(n.childIds)) {
      throw new Error(`Invalid graph data: nodes[${i}].childIds must be an array`);
    }
    if (n.position === null || typeof n.position !== "object") {
      throw new Error(`Invalid graph data: nodes[${i}].position must be an object`);
    }
    const pos = n.position as Record<string, unknown>;
    if (typeof pos.x !== "number" || typeof pos.y !== "number") {
      throw new Error(`Invalid graph data: nodes[${i}].position.x and .y must be numbers`);
    }
    if (typeof n.isCollapsed !== "boolean") {
      throw new Error(`Invalid graph data: nodes[${i}].isCollapsed must be a boolean`);
    }
    if (typeof n.isAIGenerated !== "boolean") {
      throw new Error(`Invalid graph data: nodes[${i}].isAIGenerated must be a boolean`);
    }
    if (n.metadata === null || typeof n.metadata !== "object") {
      throw new Error(`Invalid graph data: nodes[${i}].metadata must be an object`);
    }
    if (typeof n.createdAt !== "number") {
      throw new Error(`Invalid graph data: nodes[${i}].createdAt must be a number`);
    }
    if (typeof n.updatedAt !== "number") {
      throw new Error(`Invalid graph data: nodes[${i}].updatedAt must be a number`);
    }

    if (n.parentId === null && key === obj.rootId) {
      rootFound = true;
    }
  }

  if (!rootFound) {
    throw new Error("Invalid graph data: rootId does not match any node with parentId === null");
  }
}

// ─── Factory ─────────────────────────────────────────────────────────────────

export function createLocalStoragePersistence(
  storageKey: string = DEFAULT_STORAGE_KEY,
  storage: Storage = globalThis.localStorage
): LocalStoragePersistence {
  function save(graph: MindMapGraph): PersistenceResult {
    try {
      const serialized = serializeGraph(graph);
      storage.setItem(storageKey, serialized);
      return { success: true };
    } catch (err: unknown) {
      // Check for QuotaExceededError
      if (isQuotaExceededError(err)) {
        return {
          success: false,
          error: "Storage quota exceeded. Consider exporting your mind map as JSON.",
          quotaExceeded: true,
        };
      }
      const message = err instanceof Error ? err.message : "Unknown save error";
      return { success: false, error: message };
    }
  }

  function load(): LoadResult {
    try {
      const raw = storage.getItem(storageKey);

      if (raw === null) {
        // No saved data — not an error, just missing
        return { graph: null };
      }

      const graph = deserializeGraph(raw);
      return { graph };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown load error";
      return { graph: null, error: `Failed to restore saved data: ${message}` };
    }
  }

  function clear(): void {
    storage.removeItem(storageKey);
  }

  function setupAutoSave(store: MindMapStoreInstance): () => void {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    function flush() {
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      save(store.getGraph());
    }

    const unsubscribe = store.subscribe(() => {
      // Clear existing timer on each notification
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
      }

      // Set new debounced save
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        save(store.getGraph());
      }, DEBOUNCE_MS);
    });

    // Flush immediately before the page unloads or is hidden (tab switch,
    // browser close, refresh) so a pending debounced save is never lost.
    const handleFlushEvent = () => flush();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") flush();
    };
    if (typeof window !== "undefined") {
      window.addEventListener("beforeunload", handleFlushEvent);
      window.addEventListener("pagehide", handleFlushEvent);
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    // Return cleanup function
    return () => {
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      unsubscribe();
      if (typeof window !== "undefined") {
        window.removeEventListener("beforeunload", handleFlushEvent);
        window.removeEventListener("pagehide", handleFlushEvent);
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
    };
  }

  return { save, load, clear, setupAutoSave };
}

// ─── Utilities ───────────────────────────────────────────────────────────────

function isQuotaExceededError(err: unknown): boolean {
  if (err instanceof DOMException) {
    // Most browsers
    return (
      err.name === "QuotaExceededError" ||
      err.code === 22 ||
      // Firefox
      err.name === "NS_ERROR_DOM_QUOTA_REACHED"
    );
  }
  return false;
}
