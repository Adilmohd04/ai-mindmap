/**
 * ExportService for JSON import/export of MindMapGraph.
 *
 * Handles serialization to a schema-conformant JSON representation
 * and deserialization with validation (max 10 MB, schema checks).
 */

import type { MindMapGraph, MindMapNode, NodeMetadata, GraphMetadata, Position } from "../types";

// ─── Constants ───────────────────────────────────────────────────────────────

/** Maximum import size: 10 MB in bytes */
const MAX_IMPORT_SIZE = 10 * 1024 * 1024;

/** Current schema version for exported JSON */
const SCHEMA_VERSION = "1.0.0";

// ─── Result Types ────────────────────────────────────────────────────────────

export interface ExportResult {
  success: boolean;
  data?: string;
  error?: string;
}

export interface ImportResult {
  success: boolean;
  graph?: MindMapGraph;
  error?: string;
}

export interface SizeValidationResult {
  valid: boolean;
  error?: string;
}

// ─── Serialized Schema Types ─────────────────────────────────────────────────

/** JSON-serializable representation of a MindMapNode */
interface SerializedNode {
  id: string;
  content: string;
  parentId: string | null;
  childIds: string[];
  position: Position;
  isCollapsed: boolean;
  isAIGenerated: boolean;
  isManuallyPositioned?: boolean;
  metadata: NodeMetadata;
  createdAt: number;
  updatedAt: number;
}

/** JSON-serializable representation of the full graph */
interface SerializedGraph {
  schemaVersion: string;
  rootId: string;
  nodes: Record<string, SerializedNode>;
  metadata: GraphMetadata;
}

// ─── Service Interface ───────────────────────────────────────────────────────

export interface ExportService {
  exportToJSON(graph: MindMapGraph): ExportResult;
  importFromJSON(json: string): ImportResult;
  validateImportSize(data: string | ArrayBuffer): SizeValidationResult;
}

// ─── Implementation ──────────────────────────────────────────────────────────

export function createExportService(): ExportService {
  return {
    exportToJSON(graph: MindMapGraph): ExportResult {
      try {
        const serialized = serializeGraph(graph);
        const data = JSON.stringify(serialized, null, 2);
        return { success: true, data };
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown export error";
        return { success: false, error: `Export failed: ${message}` };
      }
    },

    importFromJSON(json: string): ImportResult {
      // Size check
      const sizeResult = this.validateImportSize(json);
      if (!sizeResult.valid) {
        return { success: false, error: sizeResult.error };
      }

      // Parse JSON
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch {
        return { success: false, error: "Malformed JSON: failed to parse input" };
      }

      // Schema validation
      const validationError = validateSerializedGraph(parsed);
      if (validationError) {
        return { success: false, error: `Schema validation failed: ${validationError}` };
      }

      // Deserialize
      try {
        const graph = deserializeGraph(parsed as SerializedGraph);

        // Validate tree invariants
        const invariantError = validateTreeInvariants(graph);
        if (invariantError) {
          return { success: false, error: `Graph integrity validation failed: ${invariantError}` };
        }

        return { success: true, graph };
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown deserialization error";
        return { success: false, error: `Deserialization failed: ${message}` };
      }
    },

    validateImportSize(data: string | ArrayBuffer): SizeValidationResult {
      const size = typeof data === "string" ? new TextEncoder().encode(data).length : data.byteLength;
      if (size > MAX_IMPORT_SIZE) {
        return {
          valid: false,
          error: `File exceeds maximum size of 10 MB (actual: ${(size / (1024 * 1024)).toFixed(2)} MB)`,
        };
      }
      return { valid: true };
    },
  };
}

// ─── Serialization Helpers ───────────────────────────────────────────────────

function serializeGraph(graph: MindMapGraph): SerializedGraph {
  const nodes: Record<string, SerializedNode> = {};

  for (const [id, node] of graph.nodes) {
    nodes[id] = {
      id: node.id,
      content: node.content,
      parentId: node.parentId,
      childIds: [...node.childIds],
      position: { x: node.position.x, y: node.position.y },
      isCollapsed: node.isCollapsed,
      isAIGenerated: node.isAIGenerated,
      isManuallyPositioned: node.isManuallyPositioned === true,
      metadata: { ...node.metadata, tags: node.metadata.tags ? [...node.metadata.tags] : undefined },
      createdAt: node.createdAt,
      updatedAt: node.updatedAt,
    };
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    rootId: graph.rootId,
    nodes,
    metadata: { ...graph.metadata },
  };
}

function deserializeGraph(serialized: SerializedGraph): MindMapGraph {
  const nodes = new Map<string, MindMapNode>();

  for (const [id, sNode] of Object.entries(serialized.nodes)) {
    nodes.set(id, {
      id: sNode.id,
      content: sNode.content,
      parentId: sNode.parentId,
      childIds: [...sNode.childIds],
      position: { x: sNode.position.x, y: sNode.position.y },
      isCollapsed: sNode.isCollapsed,
      isAIGenerated: sNode.isAIGenerated,
      isManuallyPositioned: sNode.isManuallyPositioned === true,
      metadata: { ...sNode.metadata, tags: sNode.metadata.tags ? [...sNode.metadata.tags] : undefined },
      createdAt: sNode.createdAt,
      updatedAt: sNode.updatedAt,
    });
  }

  return {
    rootId: serialized.rootId,
    nodes,
    metadata: { ...serialized.metadata },
  };
}

// ─── Validation Helpers ──────────────────────────────────────────────────────

function validateSerializedGraph(data: unknown): string | null {
  if (data === null || typeof data !== "object") {
    return "Expected an object at top level";
  }

  const obj = data as Record<string, unknown>;

  // Schema version
  if (typeof obj.schemaVersion !== "string") {
    return "Missing or invalid 'schemaVersion' field";
  }

  // rootId
  if (typeof obj.rootId !== "string" || obj.rootId.length === 0) {
    return "Missing or invalid 'rootId' field";
  }

  // nodes
  if (obj.nodes === null || typeof obj.nodes !== "object" || Array.isArray(obj.nodes)) {
    return "Missing or invalid 'nodes' field (expected object)";
  }

  const nodes = obj.nodes as Record<string, unknown>;

  // rootId must be in nodes
  if (!(obj.rootId in nodes)) {
    return `rootId '${obj.rootId}' not found in nodes`;
  }

  // Validate each node
  for (const [id, nodeData] of Object.entries(nodes)) {
    const nodeError = validateSerializedNode(id, nodeData);
    if (nodeError) {
      return `Node '${id}': ${nodeError}`;
    }
  }

  // metadata
  const metadataError = validateGraphMetadata(obj.metadata);
  if (metadataError) {
    return `metadata: ${metadataError}`;
  }

  return null;
}

function validateSerializedNode(expectedId: string, data: unknown): string | null {
  if (data === null || typeof data !== "object") {
    return "Expected an object";
  }

  const node = data as Record<string, unknown>;

  // id
  if (typeof node.id !== "string" || node.id.length === 0) {
    return "Missing or invalid 'id'";
  }
  if (node.id !== expectedId) {
    return `Node id '${node.id}' does not match key '${expectedId}'`;
  }

  // content
  if (typeof node.content !== "string") {
    return "Missing or invalid 'content'";
  }

  // parentId
  if (node.parentId !== null && typeof node.parentId !== "string") {
    return "Invalid 'parentId' (expected string or null)";
  }

  // childIds
  if (!Array.isArray(node.childIds)) {
    return "Missing or invalid 'childIds' (expected array)";
  }
  for (let i = 0; i < node.childIds.length; i++) {
    if (typeof node.childIds[i] !== "string") {
      return `'childIds[${i}]' is not a string`;
    }
  }

  // position
  const posError = validatePosition(node.position);
  if (posError) {
    return `position: ${posError}`;
  }

  // boolean fields
  if (typeof node.isCollapsed !== "boolean") {
    return "Missing or invalid 'isCollapsed'";
  }
  if (typeof node.isAIGenerated !== "boolean") {
    return "Missing or invalid 'isAIGenerated'";
  }
  if ("isManuallyPositioned" in node && typeof node.isManuallyPositioned !== "boolean") {
    return "Invalid 'isManuallyPositioned' (expected boolean when present)";
  }

  // metadata
  if (node.metadata === null || typeof node.metadata !== "object") {
    return "Missing or invalid 'metadata' (expected object)";
  }

  // timestamps
  if (typeof node.createdAt !== "number" || !isFinite(node.createdAt as number)) {
    return "Missing or invalid 'createdAt'";
  }
  if (typeof node.updatedAt !== "number" || !isFinite(node.updatedAt as number)) {
    return "Missing or invalid 'updatedAt'";
  }

  return null;
}

function validatePosition(data: unknown): string | null {
  if (data === null || typeof data !== "object") {
    return "Expected an object";
  }
  const pos = data as Record<string, unknown>;
  if (typeof pos.x !== "number" || !isFinite(pos.x as number)) {
    return "Invalid 'x' (expected finite number)";
  }
  if (typeof pos.y !== "number" || !isFinite(pos.y as number)) {
    return "Invalid 'y' (expected finite number)";
  }
  return null;
}

function validateGraphMetadata(data: unknown): string | null {
  if (data === null || typeof data !== "object") {
    return "Expected an object";
  }
  const meta = data as Record<string, unknown>;
  if (typeof meta.title !== "string") {
    return "Missing or invalid 'title'";
  }
  if (typeof meta.createdAt !== "number" || !isFinite(meta.createdAt as number)) {
    return "Missing or invalid 'createdAt'";
  }
  if (typeof meta.updatedAt !== "number" || !isFinite(meta.updatedAt as number)) {
    return "Missing or invalid 'updatedAt'";
  }
  if (typeof meta.version !== "number" || !isFinite(meta.version as number)) {
    return "Missing or invalid 'version'";
  }
  return null;
}

function validateTreeInvariants(graph: MindMapGraph): string | null {
  // 1. Root node must exist
  const root = graph.nodes.get(graph.rootId);
  if (!root) {
    return `Root node '${graph.rootId}' not found in nodes`;
  }

  // 2. Root must have null parentId
  if (root.parentId !== null) {
    return "Root node must have parentId equal to null";
  }

  // 3. Only one node should have null parentId
  let rootCount = 0;
  for (const [, node] of graph.nodes) {
    if (node.parentId === null) {
      rootCount++;
    }
  }
  if (rootCount !== 1) {
    return `Expected exactly one root node (parentId === null), found ${rootCount}`;
  }

  // 4. All non-root nodes must reference an existing parent
  for (const [id, node] of graph.nodes) {
    if (node.parentId !== null && !graph.nodes.has(node.parentId)) {
      return `Node '${id}' references non-existent parent '${node.parentId}'`;
    }
  }

  // 5. Bidirectional consistency
  for (const [id, node] of graph.nodes) {
    // Check parent -> child link
    if (node.parentId !== null) {
      const parent = graph.nodes.get(node.parentId)!;
      if (!parent.childIds.includes(id)) {
        return `Node '${id}' has parentId '${node.parentId}' but parent's childIds does not include '${id}'`;
      }
    }
    // Check child -> parent link
    for (const childId of node.childIds) {
      if (!graph.nodes.has(childId)) {
        return `Node '${id}' references non-existent child '${childId}'`;
      }
      const child = graph.nodes.get(childId)!;
      if (child.parentId !== id) {
        return `Node '${id}' lists '${childId}' as child, but child's parentId is '${child.parentId}'`;
      }
    }
  }

  // 6. All nodes reachable from root (no orphans)
  const reachable = new Set<string>();
  const queue = [graph.rootId];
  while (queue.length > 0) {
    const current = queue.pop()!;
    if (reachable.has(current)) continue;
    reachable.add(current);
    const node = graph.nodes.get(current);
    if (node) {
      queue.push(...node.childIds);
    }
  }
  if (reachable.size !== graph.nodes.size) {
    return `Not all nodes are reachable from root (reachable: ${reachable.size}, total: ${graph.nodes.size})`;
  }

  // 7. No cycles (implied by tree structure + reachability, but double-check)
  const visited = new Set<string>();
  function hasCycle(nodeId: string, ancestors: Set<string>): boolean {
    if (ancestors.has(nodeId)) return true;
    if (visited.has(nodeId)) return false;
    visited.add(nodeId);
    ancestors.add(nodeId);
    const node = graph.nodes.get(nodeId);
    if (node) {
      for (const childId of node.childIds) {
        if (hasCycle(childId, ancestors)) return true;
      }
    }
    ancestors.delete(nodeId);
    return false;
  }
  if (hasCycle(graph.rootId, new Set())) {
    return "Graph contains a cycle";
  }

  return null;
}
