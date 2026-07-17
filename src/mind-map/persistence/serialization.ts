/**
 * Serialization and deserialization for MindMapGraph with schema validation.
 *
 * Handles conversion between the runtime MindMapGraph (which uses Map and Set)
 * and a plain JSON-serializable format. Validates structure on deserialization
 * to reject malformed or invalid data.
 */

import type { MindMapGraph, MindMapNode, GraphMetadata, NodeMetadata } from "../types";

// ─── Serialized Format ───────────────────────────────────────────────────────

/** JSON-serializable representation of a MindMapNode. */
export interface SerializedNode {
  id: string;
  content: string;
  parentId: string | null;
  childIds: string[];
  position: { x: number; y: number };
  isCollapsed: boolean;
  isAIGenerated: boolean;
  isManuallyPositioned?: boolean;
  metadata: NodeMetadata;
  createdAt: number;
  updatedAt: number;
}

/** JSON-serializable representation of the full graph. */
export interface SerializedGraph {
  rootId: string;
  nodes: { [id: string]: SerializedNode };
  metadata: GraphMetadata;
}

// ─── Result Type ─────────────────────────────────────────────────────────────

/** Result of a deserialization attempt. */
export interface SerializationResult {
  success: boolean;
  data?: MindMapGraph;
  error?: string;
}

// ─── Serialization ───────────────────────────────────────────────────────────

/**
 * Serialize a MindMapGraph to a JSON string.
 *
 * Converts Map<string, MindMapNode> to a plain object keyed by node ID.
 * All other fields (positions, metadata, graph metadata) are preserved as-is.
 */
export function serializeGraph(graph: MindMapGraph): string {
  const serializedNodes: { [id: string]: SerializedNode } = {};

  for (const [id, node] of graph.nodes) {
    serializedNodes[id] = {
      id: node.id,
      content: node.content,
      parentId: node.parentId,
      childIds: [...node.childIds],
      position: { x: node.position.x, y: node.position.y },
      isCollapsed: node.isCollapsed,
      isAIGenerated: node.isAIGenerated,
      isManuallyPositioned: node.isManuallyPositioned === true,
      metadata: { ...node.metadata },
      createdAt: node.createdAt,
      updatedAt: node.updatedAt,
    };
  }

  const serialized: SerializedGraph = {
    rootId: graph.rootId,
    nodes: serializedNodes,
    metadata: { ...graph.metadata },
  };

  return JSON.stringify(serialized);
}

// ─── Deserialization ─────────────────────────────────────────────────────────

/**
 * Deserialize a JSON string into a MindMapGraph with full schema validation.
 *
 * Returns a SerializationResult indicating success or failure.
 * On failure, provides a descriptive error message.
 */
export function deserializeGraph(json: string): SerializationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (e) {
    return {
      success: false,
      error: `Malformed JSON: ${e instanceof Error ? e.message : "parse error"}`,
    };
  }

  return validateGraphSchema(parsed);
}

// ─── Schema Validation ───────────────────────────────────────────────────────

/**
 * Validate the structure of a parsed object and convert it to a MindMapGraph.
 *
 * Checks:
 * - Top-level structure (rootId, nodes, metadata)
 * - Graph metadata fields (title, createdAt, updatedAt, version)
 * - Each node's required fields and types
 * - rootId references an existing node
 * - Structural integrity (parentId references, childIds references)
 */
export function validateGraphSchema(data: unknown): SerializationResult {
  if (data === null || typeof data !== "object") {
    return { success: false, error: "Data must be a non-null object" };
  }

  const obj = data as Record<string, unknown>;

  // Validate top-level fields exist
  if (!("rootId" in obj) || !("nodes" in obj) || !("metadata" in obj)) {
    return { success: false, error: "Missing required top-level fields: rootId, nodes, metadata" };
  }

  // Validate rootId
  if (typeof obj.rootId !== "string") {
    return { success: false, error: "rootId must be a string" };
  }

  // Validate nodes is an object
  if (obj.nodes === null || typeof obj.nodes !== "object" || Array.isArray(obj.nodes)) {
    return { success: false, error: "nodes must be a non-null object" };
  }

  // Validate metadata
  const metaResult = validateGraphMetadata(obj.metadata);
  if (metaResult !== null) {
    return { success: false, error: metaResult };
  }

  const nodesObj = obj.nodes as Record<string, unknown>;
  const nodeIds = new Set(Object.keys(nodesObj));

  // Validate rootId exists in nodes
  if (!nodeIds.has(obj.rootId as string)) {
    return { success: false, error: "rootId does not reference an existing node" };
  }

  // Validate each node
  const nodes = new Map<string, MindMapNode>();
  for (const [id, nodeData] of Object.entries(nodesObj)) {
    const nodeResult = validateNode(nodeData, id, nodeIds);
    if (typeof nodeResult === "string") {
      return { success: false, error: nodeResult };
    }
    nodes.set(id, nodeResult);
  }

  const graph: MindMapGraph = {
    rootId: obj.rootId as string,
    nodes,
    metadata: obj.metadata as GraphMetadata,
  };

  return { success: true, data: graph };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function validateGraphMetadata(meta: unknown): string | null {
  if (meta === null || typeof meta !== "object") {
    return "metadata must be a non-null object";
  }

  const m = meta as Record<string, unknown>;

  if (typeof m.title !== "string") {
    return "metadata.title must be a string";
  }
  if (typeof m.createdAt !== "number" || !isFinite(m.createdAt)) {
    return "metadata.createdAt must be a finite number";
  }
  if (typeof m.updatedAt !== "number" || !isFinite(m.updatedAt)) {
    return "metadata.updatedAt must be a finite number";
  }
  if (typeof m.version !== "number" || !isFinite(m.version)) {
    return "metadata.version must be a finite number";
  }

  return null;
}

function validateNode(
  data: unknown,
  expectedId: string,
  allNodeIds: Set<string>
): MindMapNode | string {
  if (data === null || typeof data !== "object") {
    return `Node "${expectedId}": must be a non-null object`;
  }

  const n = data as Record<string, unknown>;

  // id
  if (typeof n.id !== "string") {
    return `Node "${expectedId}": id must be a string`;
  }
  if (n.id !== expectedId) {
    return `Node "${expectedId}": id field ("${n.id}") does not match its key`;
  }

  // content
  if (typeof n.content !== "string") {
    return `Node "${expectedId}": content must be a string`;
  }

  // parentId
  if (n.parentId !== null && typeof n.parentId !== "string") {
    return `Node "${expectedId}": parentId must be a string or null`;
  }
  if (typeof n.parentId === "string" && !allNodeIds.has(n.parentId)) {
    return `Node "${expectedId}": parentId references non-existent node "${n.parentId}"`;
  }

  // childIds
  if (!Array.isArray(n.childIds)) {
    return `Node "${expectedId}": childIds must be an array`;
  }
  for (const childId of n.childIds) {
    if (typeof childId !== "string") {
      return `Node "${expectedId}": childIds must contain only strings`;
    }
    if (!allNodeIds.has(childId)) {
      return `Node "${expectedId}": childIds references non-existent node "${childId}"`;
    }
  }

  // position
  const posResult = validatePosition(n.position, expectedId);
  if (posResult !== null) {
    return posResult;
  }

  // isCollapsed
  if (typeof n.isCollapsed !== "boolean") {
    return `Node "${expectedId}": isCollapsed must be a boolean`;
  }

  // isAIGenerated
  if (typeof n.isAIGenerated !== "boolean") {
    return `Node "${expectedId}": isAIGenerated must be a boolean`;
  }

  // isManuallyPositioned (optional, defaults to false — absent in older saved graphs)
  if ("isManuallyPositioned" in n && typeof n.isManuallyPositioned !== "boolean") {
    return `Node "${expectedId}": isManuallyPositioned must be a boolean when present`;
  }

  // metadata
  if (n.metadata === null || typeof n.metadata !== "object" || Array.isArray(n.metadata)) {
    return `Node "${expectedId}": metadata must be a non-null object`;
  }

  // createdAt
  if (typeof n.createdAt !== "number" || !isFinite(n.createdAt)) {
    return `Node "${expectedId}": createdAt must be a finite number`;
  }

  // updatedAt
  if (typeof n.updatedAt !== "number" || !isFinite(n.updatedAt)) {
    return `Node "${expectedId}": updatedAt must be a finite number`;
  }

  return {
    id: n.id as string,
    content: n.content as string,
    parentId: n.parentId as string | null,
    childIds: n.childIds as string[],
    position: n.position as { x: number; y: number },
    isCollapsed: n.isCollapsed as boolean,
    isAIGenerated: n.isAIGenerated as boolean,
    isManuallyPositioned: n.isManuallyPositioned === true,
    metadata: n.metadata as NodeMetadata,
    createdAt: n.createdAt as number,
    updatedAt: n.updatedAt as number,
  };
}

function validatePosition(pos: unknown, nodeId: string): string | null {
  if (pos === null || typeof pos !== "object") {
    return `Node "${nodeId}": position must be a non-null object`;
  }

  const p = pos as Record<string, unknown>;

  if (typeof p.x !== "number" || !isFinite(p.x)) {
    return `Node "${nodeId}": position.x must be a finite number`;
  }
  if (typeof p.y !== "number" || !isFinite(p.y)) {
    return `Node "${nodeId}": position.y must be a finite number`;
  }

  return null;
}
