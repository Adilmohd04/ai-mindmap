import { describe, it, expect } from "vitest";
import {
  serializeGraph,
  deserializeGraph,
  validateGraphSchema,
} from "./serialization";
import type { MindMapGraph, MindMapNode } from "../types";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeNode(overrides: Partial<MindMapNode> & { id: string }): MindMapNode {
  return {
    content: "Test Node",
    parentId: null,
    childIds: [],
    position: { x: 0, y: 0 },
    isCollapsed: false,
    isAIGenerated: false,
    metadata: {},
    createdAt: 1000,
    updatedAt: 2000,
    ...overrides,
  };
}

function makeSingleNodeGraph(): MindMapGraph {
  const root = makeNode({ id: "root-1", content: "Root" });
  return {
    rootId: "root-1",
    nodes: new Map([["root-1", root]]),
    metadata: { title: "Test Map", createdAt: 1000, updatedAt: 2000, version: 1 },
  };
}

function makeMultiNodeGraph(): MindMapGraph {
  const root = makeNode({ id: "root-1", content: "Root", childIds: ["child-1", "child-2"] });
  const child1 = makeNode({
    id: "child-1",
    content: "Child 1",
    parentId: "root-1",
    childIds: ["grandchild-1"],
    position: { x: 100, y: 50 },
    metadata: { color: "#ff0000", tags: ["important"], priority: "high" },
  });
  const child2 = makeNode({
    id: "child-2",
    content: "Child 2",
    parentId: "root-1",
    position: { x: -100, y: 50 },
    isAIGenerated: true,
    metadata: { icon: "brain", notes: "AI generated idea" },
  });
  const grandchild = makeNode({
    id: "grandchild-1",
    content: "Grandchild",
    parentId: "child-1",
    position: { x: 100, y: 100 },
    isCollapsed: true,
  });

  return {
    rootId: "root-1",
    nodes: new Map([
      ["root-1", root],
      ["child-1", child1],
      ["child-2", child2],
      ["grandchild-1", grandchild],
    ]),
    metadata: { title: "Complex Map", createdAt: 5000, updatedAt: 9000, version: 3 },
  };
}

// ─── Serialization Tests ─────────────────────────────────────────────────────

describe("serializeGraph", () => {
  it("serializes a single-node graph to valid JSON", () => {
    const graph = makeSingleNodeGraph();
    const json = serializeGraph(graph);
    const parsed = JSON.parse(json);

    expect(parsed.rootId).toBe("root-1");
    expect(parsed.nodes["root-1"].id).toBe("root-1");
    expect(parsed.nodes["root-1"].content).toBe("Root");
    expect(parsed.nodes["root-1"].parentId).toBeNull();
    expect(parsed.nodes["root-1"].childIds).toEqual([]);
    expect(parsed.metadata.title).toBe("Test Map");
    expect(parsed.metadata.version).toBe(1);
  });

  it("preserves all node content, relationships, and positions", () => {
    const graph = makeMultiNodeGraph();
    const json = serializeGraph(graph);
    const parsed = JSON.parse(json);

    expect(Object.keys(parsed.nodes)).toHaveLength(4);
    expect(parsed.nodes["root-1"].childIds).toEqual(["child-1", "child-2"]);
    expect(parsed.nodes["child-1"].parentId).toBe("root-1");
    expect(parsed.nodes["child-1"].position).toEqual({ x: 100, y: 50 });
    expect(parsed.nodes["grandchild-1"].parentId).toBe("child-1");
  });

  it("preserves metadata (color, icon, notes, tags, priority)", () => {
    const graph = makeMultiNodeGraph();
    const json = serializeGraph(graph);
    const parsed = JSON.parse(json);

    expect(parsed.nodes["child-1"].metadata.color).toBe("#ff0000");
    expect(parsed.nodes["child-1"].metadata.tags).toEqual(["important"]);
    expect(parsed.nodes["child-1"].metadata.priority).toBe("high");
    expect(parsed.nodes["child-2"].metadata.icon).toBe("brain");
    expect(parsed.nodes["child-2"].metadata.notes).toBe("AI generated idea");
  });

  it("preserves graph-level metadata", () => {
    const graph = makeMultiNodeGraph();
    const json = serializeGraph(graph);
    const parsed = JSON.parse(json);

    expect(parsed.metadata.title).toBe("Complex Map");
    expect(parsed.metadata.createdAt).toBe(5000);
    expect(parsed.metadata.updatedAt).toBe(9000);
    expect(parsed.metadata.version).toBe(3);
  });

  it("preserves isCollapsed and isAIGenerated flags", () => {
    const graph = makeMultiNodeGraph();
    const json = serializeGraph(graph);
    const parsed = JSON.parse(json);

    expect(parsed.nodes["grandchild-1"].isCollapsed).toBe(true);
    expect(parsed.nodes["child-2"].isAIGenerated).toBe(true);
    expect(parsed.nodes["root-1"].isCollapsed).toBe(false);
    expect(parsed.nodes["root-1"].isAIGenerated).toBe(false);
  });
});

// ─── Deserialization Tests ───────────────────────────────────────────────────

describe("deserializeGraph", () => {
  it("deserializes a valid serialized graph back to a MindMapGraph", () => {
    const graph = makeSingleNodeGraph();
    const json = serializeGraph(graph);
    const result = deserializeGraph(json);

    expect(result.success).toBe(true);
    expect(result.data).toBeDefined();
    expect(result.data!.rootId).toBe("root-1");
    expect(result.data!.nodes).toBeInstanceOf(Map);
    expect(result.data!.nodes.get("root-1")?.content).toBe("Root");
  });

  it("deserializes a complex graph preserving all relationships", () => {
    const graph = makeMultiNodeGraph();
    const json = serializeGraph(graph);
    const result = deserializeGraph(json);

    expect(result.success).toBe(true);
    const data = result.data!;
    expect(data.nodes.size).toBe(4);
    expect(data.nodes.get("root-1")!.childIds).toEqual(["child-1", "child-2"]);
    expect(data.nodes.get("child-1")!.parentId).toBe("root-1");
    expect(data.nodes.get("grandchild-1")!.parentId).toBe("child-1");
  });

  it("preserves metadata through deserialization", () => {
    const graph = makeMultiNodeGraph();
    const json = serializeGraph(graph);
    const result = deserializeGraph(json);

    const child1 = result.data!.nodes.get("child-1")!;
    expect(child1.metadata.color).toBe("#ff0000");
    expect(child1.metadata.tags).toEqual(["important"]);
    expect(child1.metadata.priority).toBe("high");
  });

  it("rejects malformed JSON", () => {
    const result = deserializeGraph("not valid json {{{");
    expect(result.success).toBe(false);
    expect(result.error).toContain("Malformed JSON");
    expect(result.data).toBeUndefined();
  });

  it("rejects empty string", () => {
    const result = deserializeGraph("");
    expect(result.success).toBe(false);
    expect(result.error).toContain("Malformed JSON");
  });

  it("rejects null JSON", () => {
    const result = deserializeGraph("null");
    expect(result.success).toBe(false);
    expect(result.error).toContain("Data must be a non-null object");
  });

  it("rejects a JSON array", () => {
    const result = deserializeGraph("[]");
    expect(result.success).toBe(false);
  });
});

// ─── Round-Trip Tests ────────────────────────────────────────────────────────

describe("serialization round-trip", () => {
  it("single node graph survives round-trip", () => {
    const graph = makeSingleNodeGraph();
    const json = serializeGraph(graph);
    const result = deserializeGraph(json);

    expect(result.success).toBe(true);
    const restored = result.data!;

    expect(restored.rootId).toBe(graph.rootId);
    expect(restored.nodes.size).toBe(graph.nodes.size);
    expect(restored.metadata).toEqual(graph.metadata);

    const originalRoot = graph.nodes.get("root-1")!;
    const restoredRoot = restored.nodes.get("root-1")!;
    expect(restoredRoot.id).toBe(originalRoot.id);
    expect(restoredRoot.content).toBe(originalRoot.content);
    expect(restoredRoot.parentId).toBe(originalRoot.parentId);
    expect(restoredRoot.childIds).toEqual(originalRoot.childIds);
    expect(restoredRoot.position).toEqual(originalRoot.position);
  });

  it("multi-node graph survives round-trip", () => {
    const graph = makeMultiNodeGraph();
    const json1 = serializeGraph(graph);
    const result = deserializeGraph(json1);
    expect(result.success).toBe(true);

    const json2 = serializeGraph(result.data!);
    expect(json2).toBe(json1);
  });

  it("serialize(deserialize(serialize(graph))) === serialize(graph)", () => {
    const graph = makeMultiNodeGraph();
    const s1 = serializeGraph(graph);
    const d1 = deserializeGraph(s1);
    expect(d1.success).toBe(true);
    const s2 = serializeGraph(d1.data!);
    const d2 = deserializeGraph(s2);
    expect(d2.success).toBe(true);
    const s3 = serializeGraph(d2.data!);

    expect(s3).toBe(s1);
  });
});

// ─── Schema Validation Tests ─────────────────────────────────────────────────

describe("validateGraphSchema", () => {
  it("rejects data missing rootId", () => {
    const result = validateGraphSchema({ nodes: {}, metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 } });
    expect(result.success).toBe(false);
    expect(result.error).toContain("rootId");
  });

  it("rejects data missing nodes", () => {
    const result = validateGraphSchema({ rootId: "a", metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 } });
    expect(result.success).toBe(false);
    expect(result.error).toContain("nodes");
  });

  it("rejects data missing metadata", () => {
    const result = validateGraphSchema({ rootId: "a", nodes: {} });
    expect(result.success).toBe(false);
    expect(result.error).toContain("metadata");
  });

  it("rejects non-string rootId", () => {
    const result = validateGraphSchema({ rootId: 123, nodes: {}, metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 } });
    expect(result.success).toBe(false);
    expect(result.error).toContain("rootId must be a string");
  });

  it("rejects rootId that doesn't exist in nodes", () => {
    const result = validateGraphSchema({
      rootId: "missing",
      nodes: {},
      metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("rootId does not reference an existing node");
  });

  it("rejects nodes that is an array", () => {
    const result = validateGraphSchema({
      rootId: "a",
      nodes: [],
      metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("nodes must be a non-null object");
  });

  it("rejects invalid metadata - missing title", () => {
    const result = validateGraphSchema({
      rootId: "a",
      nodes: { a: makeNode({ id: "a" }) },
      metadata: { createdAt: 1, updatedAt: 1, version: 1 },
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("metadata.title must be a string");
  });

  it("rejects invalid metadata - non-finite createdAt", () => {
    const result = validateGraphSchema({
      rootId: "a",
      nodes: { a: makeNode({ id: "a" }) },
      metadata: { title: "x", createdAt: Infinity, updatedAt: 1, version: 1 },
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("metadata.createdAt must be a finite number");
  });

  it("rejects node with non-string content", () => {
    const badNode = { ...makeNode({ id: "a" }), content: 42 };
    const result = validateGraphSchema({
      rootId: "a",
      nodes: { a: badNode },
      metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("content must be a string");
  });

  it("rejects node with invalid parentId reference", () => {
    const badNode = { ...makeNode({ id: "a" }), parentId: "nonexistent" };
    const result = validateGraphSchema({
      rootId: "a",
      nodes: { a: badNode },
      metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("parentId references non-existent node");
  });

  it("rejects node with invalid childIds reference", () => {
    const badNode = { ...makeNode({ id: "a" }), childIds: ["ghost"] };
    const result = validateGraphSchema({
      rootId: "a",
      nodes: { a: badNode },
      metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("childIds references non-existent node");
  });

  it("rejects node with non-array childIds", () => {
    const badNode = { ...makeNode({ id: "a" }), childIds: "not-array" };
    const result = validateGraphSchema({
      rootId: "a",
      nodes: { a: badNode },
      metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("childIds must be an array");
  });

  it("rejects node with invalid position (missing x)", () => {
    const badNode = { ...makeNode({ id: "a" }), position: { y: 10 } };
    const result = validateGraphSchema({
      rootId: "a",
      nodes: { a: badNode },
      metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("position.x must be a finite number");
  });

  it("rejects node with NaN position", () => {
    const badNode = { ...makeNode({ id: "a" }), position: { x: NaN, y: 0 } };
    const result = validateGraphSchema({
      rootId: "a",
      nodes: { a: badNode },
      metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("position.x must be a finite number");
  });

  it("rejects node with non-boolean isCollapsed", () => {
    const badNode = { ...makeNode({ id: "a" }), isCollapsed: "yes" };
    const result = validateGraphSchema({
      rootId: "a",
      nodes: { a: badNode },
      metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("isCollapsed must be a boolean");
  });

  it("rejects node with non-boolean isAIGenerated", () => {
    const badNode = { ...makeNode({ id: "a" }), isAIGenerated: 1 };
    const result = validateGraphSchema({
      rootId: "a",
      nodes: { a: badNode },
      metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("isAIGenerated must be a boolean");
  });

  it("rejects node with mismatched id and key", () => {
    const badNode = { ...makeNode({ id: "wrong" }) };
    const result = validateGraphSchema({
      rootId: "a",
      nodes: { a: badNode },
      metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain('id field ("wrong") does not match its key');
  });

  it("accepts a valid graph", () => {
    const graph = makeMultiNodeGraph();
    const json = serializeGraph(graph);
    const parsed = JSON.parse(json);
    const result = validateGraphSchema(parsed);
    expect(result.success).toBe(true);
    expect(result.data).toBeDefined();
  });
});
