import { describe, it, expect } from "vitest";
import { OfflineProvider } from "./offline-provider";
import type { ExpandOptions, SubtreeData } from "./provider";
import type { MindMapNode } from "../types";

function makeNode(overrides: Partial<MindMapNode> = {}): MindMapNode {
  return {
    id: overrides.id ?? "node-1",
    content: overrides.content ?? "Test node",
    parentId: overrides.parentId ?? null,
    childIds: overrides.childIds ?? [],
    position: overrides.position ?? { x: 0, y: 0 },
    isCollapsed: overrides.isCollapsed ?? false,
    isAIGenerated: overrides.isAIGenerated ?? false,
    metadata: overrides.metadata ?? {},
    createdAt: overrides.createdAt ?? Date.now(),
    updatedAt: overrides.updatedAt ?? Date.now(),
  };
}

describe("OfflineProvider", () => {
  const provider = new OfflineProvider();

  describe("generateChildren", () => {
    it("returns valid AISuggestion array", async () => {
      const options: ExpandOptions = { depth: 1, maxChildren: 5, style: "brainstorm" };
      const result = await provider.generateChildren(
        "Machine learning algorithms",
        ["artificial intelligence", "data science"],
        options
      );

      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBeGreaterThan(0);
      expect(result.length).toBeLessThanOrEqual(5);

      for (const suggestion of result) {
        expect(suggestion.id).toBeTruthy();
        expect(suggestion.content).toBeTruthy();
        expect(suggestion.confidence).toBeGreaterThanOrEqual(0.0);
        expect(suggestion.confidence).toBeLessThanOrEqual(1.0);
      }
    });

    it("respects maxChildren option", async () => {
      const options: ExpandOptions = { depth: 1, maxChildren: 3, style: "brainstorm" };
      const result = await provider.generateChildren(
        "Project management tools and methodologies",
        ["agile", "scrum", "kanban"],
        options
      );

      expect(result.length).toBeLessThanOrEqual(3);
    });

    it("generates structured-style children", async () => {
      const options: ExpandOptions = { depth: 1, maxChildren: 4, style: "structured" };
      const result = await provider.generateChildren(
        "Software architecture patterns",
        [],
        options
      );

      expect(result.length).toBeGreaterThan(0);
      expect(result.length).toBeLessThanOrEqual(4);
      for (const s of result) {
        expect(s.content.length).toBeGreaterThan(0);
        expect(s.confidence).toBeGreaterThanOrEqual(0.0);
        expect(s.confidence).toBeLessThanOrEqual(1.0);
      }
    });

    it("generates creative-style children", async () => {
      const options: ExpandOptions = { depth: 1, maxChildren: 4, style: "creative" };
      const result = await provider.generateChildren(
        "Innovation in technology",
        ["disruption", "automation"],
        options
      );

      expect(result.length).toBeGreaterThan(0);
      expect(result.length).toBeLessThanOrEqual(4);
      for (const s of result) {
        expect(s.content.length).toBeGreaterThan(0);
        expect(s.confidence).toBeGreaterThanOrEqual(0.0);
        expect(s.confidence).toBeLessThanOrEqual(1.0);
      }
    });

    it("returns results within 100ms", async () => {
      const options: ExpandOptions = { depth: 3, maxChildren: 10, style: "brainstorm" };
      const start = performance.now();
      await provider.generateChildren(
        "A complex topic with many words that should trigger multiple keyword extractions for thorough testing",
        ["context one", "context two", "context three"],
        options
      );
      const elapsed = performance.now() - start;
      expect(elapsed).toBeLessThan(100);
    });

    it("handles empty content gracefully", async () => {
      const options: ExpandOptions = { depth: 1, maxChildren: 3, style: "brainstorm" };
      const result = await provider.generateChildren("", [], options);

      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBeGreaterThan(0);
    });
  });

  describe("summarize", () => {
    it("returns a non-empty summary for valid input", async () => {
      const result = await provider.summarize([
        "Machine learning is a subset of AI",
        "Deep learning uses neural networks",
        "Natural language processing handles text",
      ]);

      expect(result.length).toBeGreaterThan(0);
    });

    it("truncates summary to 2000 chars max", async () => {
      // Generate a lot of content
      const longContents = Array.from({ length: 100 }, (_, i) =>
        `This is a fairly long content entry number ${i} with additional padding words to ensure we exceed the maximum character limit for summaries which should be two thousand characters`
      );

      const result = await provider.summarize(longContents);
      expect(result.length).toBeLessThanOrEqual(2000);
    });

    it("handles empty array", async () => {
      const result = await provider.summarize([]);
      expect(result).toBe("");
    });

    it("returns results within 100ms", async () => {
      const contents = Array.from({ length: 50 }, (_, i) => `Topic ${i}: some content about things`);
      const start = performance.now();
      await provider.summarize(contents);
      const elapsed = performance.now() - start;
      expect(elapsed).toBeLessThan(100);
    });
  });

  describe("suggestConnections", () => {
    it("returns valid ConnectionSuggestion array", async () => {
      const result = await provider.suggestConnections(
        "machine learning algorithms for data processing",
        [
          "data analysis techniques",
          "machine learning models",
          "user interface design",
          "database optimization",
        ]
      );

      expect(Array.isArray(result)).toBe(true);
      for (const conn of result) {
        expect(conn.sourceId).toBeTruthy();
        expect(conn.targetId).toBeTruthy();
        expect(conn.label).toBeTruthy();
        expect(conn.confidence).toBeGreaterThanOrEqual(0.0);
        expect(conn.confidence).toBeLessThanOrEqual(1.0);
      }
    });

    it("returns at most 10 suggestions", async () => {
      // Provide many siblings with overlapping keywords
      const siblings = Array.from({ length: 20 }, (_, i) =>
        `machine learning topic number ${i} with data processing`
      );

      const result = await provider.suggestConnections(
        "machine learning data processing",
        siblings
      );

      expect(result.length).toBeLessThanOrEqual(10);
    });

    it("returns non-empty result for reasonable input", async () => {
      const result = await provider.suggestConnections(
        "software development",
        ["coding practices", "testing strategies"]
      );

      expect(result.length).toBeGreaterThan(0);
    });

    it("returns results within 100ms", async () => {
      const siblings = Array.from({ length: 50 }, (_, i) => `sibling node ${i} about technology`);
      const start = performance.now();
      await provider.suggestConnections("technology and innovation", siblings);
      const elapsed = performance.now() - start;
      expect(elapsed).toBeLessThan(100);
    });
  });

  describe("reorganize", () => {
    it("returns valid ReorganizeResult", async () => {
      const subtree: SubtreeData = {
        rootNode: makeNode({ id: "root", content: "Project" }),
        descendants: [
          makeNode({ id: "d1", content: "frontend development React", parentId: "root" }),
          makeNode({ id: "d2", content: "backend development Node", parentId: "root" }),
          makeNode({ id: "d3", content: "frontend testing React", parentId: "root" }),
          makeNode({ id: "d4", content: "backend testing Node", parentId: "root" }),
        ],
      };

      const result = await provider.reorganize(subtree);

      expect(result).toHaveProperty("moves");
      expect(result).toHaveProperty("reasoning");
      expect(Array.isArray(result.moves)).toBe(true);
      expect(typeof result.reasoning).toBe("string");
      expect(result.reasoning.length).toBeGreaterThan(0);

      for (const move of result.moves) {
        expect(move.nodeId).toBeTruthy();
        expect(move.newParentId).toBeTruthy();
      }
    });

    it("returns at most 20 moves", async () => {
      // Create a large subtree with many overlapping keywords
      const descendants = Array.from({ length: 50 }, (_, i) =>
        makeNode({
          id: `node-${i}`,
          content: `shared keyword topic number ${i} with common terms`,
          parentId: "root",
        })
      );

      const subtree: SubtreeData = {
        rootNode: makeNode({ id: "root", content: "Root topic" }),
        descendants,
      };

      const result = await provider.reorganize(subtree);
      expect(result.moves.length).toBeLessThanOrEqual(20);
    });

    it("handles small subtree gracefully", async () => {
      const subtree: SubtreeData = {
        rootNode: makeNode({ id: "root", content: "Single node" }),
        descendants: [makeNode({ id: "d1", content: "Only child", parentId: "root" })],
      };

      const result = await provider.reorganize(subtree);
      expect(result.moves.length).toBe(0);
      expect(result.reasoning.length).toBeGreaterThan(0);
    });

    it("returns results within 100ms", async () => {
      const descendants = Array.from({ length: 30 }, (_, i) =>
        makeNode({
          id: `node-${i}`,
          content: `Topic ${i} about software engineering practices and patterns`,
          parentId: "root",
        })
      );

      const subtree: SubtreeData = {
        rootNode: makeNode({ id: "root", content: "Software engineering" }),
        descendants,
      };

      const start = performance.now();
      await provider.reorganize(subtree);
      const elapsed = performance.now() - start;
      expect(elapsed).toBeLessThan(100);
    });
  });

  describe("general guarantees", () => {
    it("all methods return non-error results (never throw) for valid inputs", async () => {
      const options: ExpandOptions = { depth: 1, maxChildren: 3, style: "brainstorm" };

      // None of these should throw
      const children = await provider.generateChildren("test", ["ctx"], options);
      expect(children).toBeDefined();

      const summary = await provider.summarize(["content"]);
      expect(summary).toBeDefined();

      const connections = await provider.suggestConnections("node", ["sibling"]);
      expect(connections).toBeDefined();

      const reorg = await provider.reorganize({
        rootNode: makeNode(),
        descendants: [makeNode({ id: "d1", parentId: "node-1" })],
      });
      expect(reorg).toBeDefined();
    });

    it("confidence scores are always between 0.0 and 1.0", async () => {
      const options: ExpandOptions = { depth: 2, maxChildren: 10, style: "brainstorm" };
      const children = await provider.generateChildren(
        "testing confidence scores across many results",
        ["context one", "context two", "context three"],
        options
      );

      for (const child of children) {
        expect(child.confidence).toBeGreaterThanOrEqual(0.0);
        expect(child.confidence).toBeLessThanOrEqual(1.0);
      }

      const connections = await provider.suggestConnections(
        "shared keyword analysis",
        ["shared keyword one", "shared keyword two", "unrelated stuff"]
      );

      for (const conn of connections) {
        expect(conn.confidence).toBeGreaterThanOrEqual(0.0);
        expect(conn.confidence).toBeLessThanOrEqual(1.0);
      }
    });
  });
});
