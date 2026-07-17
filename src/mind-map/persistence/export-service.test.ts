import { describe, it, expect } from "vitest";
import { createExportService } from "./export-service";
import type { MindMapGraph, MindMapNode } from "../types";

// ─── Test Helpers ────────────────────────────────────────────────────────────

function createTestNode(overrides: Partial<MindMapNode> = {}): MindMapNode {
  return {
    id: "node-1",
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

function createTestGraph(): MindMapGraph {
  const root = createTestNode({ id: "root", content: "Root" });
  const child1 = createTestNode({
    id: "child-1",
    content: "Child 1",
    parentId: "root",
    childIds: ["grandchild-1"],
    position: { x: 100, y: 50 },
    isAIGenerated: true,
    metadata: { color: "#ff0000", tags: ["important", "review"], priority: "high" },
  });
  const child2 = createTestNode({
    id: "child-2",
    content: "Child 2",
    parentId: "root",
    position: { x: 200, y: 50 },
    metadata: { notes: "Some notes", icon: "star" },
  });
  const grandchild = createTestNode({
    id: "grandchild-1",
    content: "Grandchild",
    parentId: "child-1",
    position: { x: 150, y: 100 },
    isCollapsed: true,
  });

  root.childIds = ["child-1", "child-2"];

  const nodes = new Map<string, MindMapNode>();
  nodes.set("root", root);
  nodes.set("child-1", child1);
  nodes.set("child-2", child2);
  nodes.set("grandchild-1", grandchild);

  return {
    rootId: "root",
    nodes,
    metadata: {
      title: "Test Mind Map",
      createdAt: 1000,
      updatedAt: 3000,
      version: 1,
    },
  };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("ExportService", () => {
  const service = createExportService();

  describe("exportToJSON", () => {
    it("produces valid JSON string", () => {
      const graph = createTestGraph();
      const result = service.exportToJSON(graph);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.error).toBeUndefined();

      // Should be valid JSON
      const parsed = JSON.parse(result.data!);
      expect(parsed).toBeDefined();
    });

    it("includes schema version marker", () => {
      const graph = createTestGraph();
      const result = service.exportToJSON(graph);
      const parsed = JSON.parse(result.data!);

      expect(parsed.schemaVersion).toBe("1.0.0");
    });

    it("serializes nodes as object (Map → Record)", () => {
      const graph = createTestGraph();
      const result = service.exportToJSON(graph);
      const parsed = JSON.parse(result.data!);

      expect(typeof parsed.nodes).toBe("object");
      expect(Array.isArray(parsed.nodes)).toBe(false);
      expect(parsed.nodes["root"]).toBeDefined();
      expect(parsed.nodes["child-1"]).toBeDefined();
    });

    it("preserves all node fields in export", () => {
      const graph = createTestGraph();
      const result = service.exportToJSON(graph);
      const parsed = JSON.parse(result.data!);

      const child1 = parsed.nodes["child-1"];
      expect(child1.id).toBe("child-1");
      expect(child1.content).toBe("Child 1");
      expect(child1.parentId).toBe("root");
      expect(child1.childIds).toEqual(["grandchild-1"]);
      expect(child1.position).toEqual({ x: 100, y: 50 });
      expect(child1.isCollapsed).toBe(false);
      expect(child1.isAIGenerated).toBe(true);
      expect(child1.metadata.color).toBe("#ff0000");
      expect(child1.metadata.tags).toEqual(["important", "review"]);
      expect(child1.metadata.priority).toBe("high");
      expect(child1.createdAt).toBe(1000);
      expect(child1.updatedAt).toBe(2000);
    });

    it("preserves graph metadata in export", () => {
      const graph = createTestGraph();
      const result = service.exportToJSON(graph);
      const parsed = JSON.parse(result.data!);

      expect(parsed.metadata.title).toBe("Test Mind Map");
      expect(parsed.metadata.createdAt).toBe(1000);
      expect(parsed.metadata.updatedAt).toBe(3000);
      expect(parsed.metadata.version).toBe(1);
    });
  });

  describe("importFromJSON", () => {
    it("imports valid JSON and returns correct graph", () => {
      const graph = createTestGraph();
      const exported = service.exportToJSON(graph);
      const result = service.importFromJSON(exported.data!);

      expect(result.success).toBe(true);
      expect(result.graph).toBeDefined();
      expect(result.error).toBeUndefined();

      const imported = result.graph!;
      expect(imported.rootId).toBe("root");
      expect(imported.nodes.size).toBe(4);
      expect(imported.nodes.get("root")!.content).toBe("Root");
      expect(imported.nodes.get("child-1")!.content).toBe("Child 1");
    });

    it("round-trip preserves all data", () => {
      const graph = createTestGraph();
      const exported = service.exportToJSON(graph);
      const imported = service.importFromJSON(exported.data!);

      expect(imported.success).toBe(true);
      const importedGraph = imported.graph!;

      // Check all nodes
      expect(importedGraph.nodes.size).toBe(graph.nodes.size);
      expect(importedGraph.rootId).toBe(graph.rootId);

      for (const [id, originalNode] of graph.nodes) {
        const importedNode = importedGraph.nodes.get(id)!;
        expect(importedNode.id).toBe(originalNode.id);
        expect(importedNode.content).toBe(originalNode.content);
        expect(importedNode.parentId).toBe(originalNode.parentId);
        expect(importedNode.childIds).toEqual(originalNode.childIds);
        expect(importedNode.position).toEqual(originalNode.position);
        expect(importedNode.isCollapsed).toBe(originalNode.isCollapsed);
        expect(importedNode.isAIGenerated).toBe(originalNode.isAIGenerated);
        expect(importedNode.createdAt).toBe(originalNode.createdAt);
        expect(importedNode.updatedAt).toBe(originalNode.updatedAt);
        expect(importedNode.metadata.color).toBe(originalNode.metadata.color);
        expect(importedNode.metadata.icon).toBe(originalNode.metadata.icon);
        expect(importedNode.metadata.notes).toBe(originalNode.metadata.notes);
        expect(importedNode.metadata.priority).toBe(originalNode.metadata.priority);
        if (originalNode.metadata.tags) {
          expect(importedNode.metadata.tags).toEqual(originalNode.metadata.tags);
        }
      }

      // Check graph metadata
      expect(importedGraph.metadata.title).toBe(graph.metadata.title);
      expect(importedGraph.metadata.createdAt).toBe(graph.metadata.createdAt);
      expect(importedGraph.metadata.updatedAt).toBe(graph.metadata.updatedAt);
      expect(importedGraph.metadata.version).toBe(graph.metadata.version);
    });

    it("rejects malformed JSON", () => {
      const result = service.importFromJSON("{ not valid json [[[");

      expect(result.success).toBe(false);
      expect(result.graph).toBeUndefined();
      expect(result.error).toContain("Malformed JSON");
    });

    it("rejects schema-invalid JSON (missing rootId)", () => {
      const invalid = JSON.stringify({
        schemaVersion: "1.0.0",
        nodes: {},
        metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
      });
      const result = service.importFromJSON(invalid);

      expect(result.success).toBe(false);
      expect(result.graph).toBeUndefined();
      expect(result.error).toContain("rootId");
    });

    it("rejects schema-invalid JSON (missing nodes)", () => {
      const invalid = JSON.stringify({
        schemaVersion: "1.0.0",
        rootId: "root",
        metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
      });
      const result = service.importFromJSON(invalid);

      expect(result.success).toBe(false);
      expect(result.graph).toBeUndefined();
      expect(result.error).toContain("nodes");
    });

    it("rejects schema-invalid JSON (invalid node structure)", () => {
      const invalid = JSON.stringify({
        schemaVersion: "1.0.0",
        rootId: "root",
        nodes: {
          root: {
            id: "root",
            content: "Root",
            parentId: null,
            // Missing childIds, position, etc.
          },
        },
        metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
      });
      const result = service.importFromJSON(invalid);

      expect(result.success).toBe(false);
      expect(result.graph).toBeUndefined();
      expect(result.error).toBeDefined();
    });

    it("rejects JSON with broken tree invariants (cycle/orphan)", () => {
      const invalid = JSON.stringify({
        schemaVersion: "1.0.0",
        rootId: "root",
        nodes: {
          root: {
            id: "root",
            content: "Root",
            parentId: null,
            childIds: ["child-1"],
            position: { x: 0, y: 0 },
            isCollapsed: false,
            isAIGenerated: false,
            metadata: {},
            createdAt: 1,
            updatedAt: 1,
          },
          "child-1": {
            id: "child-1",
            content: "Child",
            parentId: "root",
            childIds: [],
            position: { x: 10, y: 10 },
            isCollapsed: false,
            isAIGenerated: false,
            metadata: {},
            createdAt: 1,
            updatedAt: 1,
          },
          orphan: {
            id: "orphan",
            content: "Orphan",
            parentId: "non-existent",
            childIds: [],
            position: { x: 20, y: 20 },
            isCollapsed: false,
            isAIGenerated: false,
            metadata: {},
            createdAt: 1,
            updatedAt: 1,
          },
        },
        metadata: { title: "x", createdAt: 1, updatedAt: 1, version: 1 },
      });
      const result = service.importFromJSON(invalid);

      expect(result.success).toBe(false);
      expect(result.graph).toBeUndefined();
      expect(result.error).toBeDefined();
    });

    it("rejected import never sets success=true", () => {
      // Malformed JSON
      const r1 = service.importFromJSON("not json");
      expect(r1.success).toBe(false);

      // Schema invalid
      const r2 = service.importFromJSON(JSON.stringify({ foo: "bar" }));
      expect(r2.success).toBe(false);

      // Valid JSON but nodes = array
      const r3 = service.importFromJSON(
        JSON.stringify({ schemaVersion: "1.0.0", rootId: "x", nodes: [], metadata: {} })
      );
      expect(r3.success).toBe(false);
    });
  });

  describe("validateImportSize", () => {
    it("accepts data within 10 MB limit", () => {
      const small = "x".repeat(100);
      const result = service.validateImportSize(small);
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it("rejects data exceeding 10 MB", () => {
      // Create a string > 10 MB. Using single-byte ASCII chars so string length = byte length.
      const large = "x".repeat(10 * 1024 * 1024 + 1);
      const result = service.validateImportSize(large);
      expect(result.valid).toBe(false);
      expect(result.error).toContain("10 MB");
    });

    it("accepts ArrayBuffer within limit", () => {
      const buffer = new ArrayBuffer(1024);
      const result = service.validateImportSize(buffer);
      expect(result.valid).toBe(true);
    });

    it("rejects ArrayBuffer exceeding 10 MB", () => {
      const buffer = new ArrayBuffer(10 * 1024 * 1024 + 1);
      const result = service.validateImportSize(buffer);
      expect(result.valid).toBe(false);
      expect(result.error).toContain("10 MB");
    });

    it("importFromJSON rejects oversized input", () => {
      const large = "x".repeat(10 * 1024 * 1024 + 1);
      const result = service.importFromJSON(large);
      expect(result.success).toBe(false);
      expect(result.error).toContain("10 MB");
    });
  });

  describe("edge cases", () => {
    it("handles single-node graph (root only)", () => {
      const root = createTestNode({ id: "root", content: "Alone" });
      const graph: MindMapGraph = {
        rootId: "root",
        nodes: new Map([["root", root]]),
        metadata: { title: "Single", createdAt: 1, updatedAt: 1, version: 1 },
      };

      const exported = service.exportToJSON(graph);
      expect(exported.success).toBe(true);

      const imported = service.importFromJSON(exported.data!);
      expect(imported.success).toBe(true);
      expect(imported.graph!.nodes.size).toBe(1);
      expect(imported.graph!.rootId).toBe("root");
    });

    it("preserves node metadata with tags as arrays", () => {
      const root = createTestNode({
        id: "root",
        content: "Root",
        metadata: { tags: ["a", "b", "c"], priority: "low", color: "#000" },
      });
      const graph: MindMapGraph = {
        rootId: "root",
        nodes: new Map([["root", root]]),
        metadata: { title: "Tags", createdAt: 1, updatedAt: 1, version: 1 },
      };

      const exported = service.exportToJSON(graph);
      const imported = service.importFromJSON(exported.data!);

      expect(imported.success).toBe(true);
      const importedRoot = imported.graph!.nodes.get("root")!;
      expect(importedRoot.metadata.tags).toEqual(["a", "b", "c"]);
      expect(importedRoot.metadata.priority).toBe("low");
      expect(importedRoot.metadata.color).toBe("#000");
    });
  });
});
