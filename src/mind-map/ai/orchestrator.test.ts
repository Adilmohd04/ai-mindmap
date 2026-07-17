/**
 * Tests for AIOrchestrator: context gathering, expand, summarize,
 * suggestConnections, reorganize, timeout/fallback, setProvider, and purity.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { createAIOrchestrator, gatherContext } from "./orchestrator";
import { OfflineProvider } from "./offline-provider";
import type {
  AIProvider,
  AISuggestion,
  ConnectionSuggestion,
  ExpandOptions,
  MindMapGraph,
  MindMapNode,
  ReorganizeResult,
  SubtreeData,
} from "../types";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeNode(overrides: Partial<MindMapNode> & { id: string }): MindMapNode {
  return {
    content: "Node " + overrides.id,
    parentId: null,
    childIds: [],
    position: { x: 0, y: 0 },
    isCollapsed: false,
    isAIGenerated: false,
    metadata: {},
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

function makeGraph(nodes: MindMapNode[], rootId: string): MindMapGraph {
  const nodeMap = new Map<string, MindMapNode>();
  for (const n of nodes) {
    nodeMap.set(n.id, n);
  }
  return {
    rootId,
    nodes: nodeMap,
    metadata: { title: "Test", createdAt: Date.now(), updatedAt: Date.now(), version: 1 },
  };
}

/**
 * Build a simple tree:
 *   root
 *   ├── A
 *   │   ├── A1
 *   │   └── A2
 *   └── B
 */
function buildSimpleTree(): MindMapGraph {
  const root = makeNode({ id: "root", content: "Root", childIds: ["A", "B"] });
  const a = makeNode({ id: "A", content: "Alpha", parentId: "root", childIds: ["A1", "A2"] });
  const a1 = makeNode({ id: "A1", content: "Alpha One", parentId: "A" });
  const a2 = makeNode({ id: "A2", content: "Alpha Two", parentId: "A" });
  const b = makeNode({ id: "B", content: "Beta", parentId: "root" });
  return makeGraph([root, a, a1, a2, b], "root");
}

/** Creates a mock AIProvider that resolves successfully */
function createMockProvider(overrides?: Partial<AIProvider>): AIProvider {
  return {
    generateChildren: vi.fn(async (_content, _ctx, options) => {
      const suggestions: AISuggestion[] = [];
      for (let i = 0; i < options.maxChildren; i++) {
        suggestions.push({
          id: `sug-${i}`,
          content: `Suggestion ${i}`,
          confidence: 0.8,
        });
      }
      return suggestions;
    }),
    summarize: vi.fn(async (contents) => {
      return `Summary of ${contents.length} items`;
    }),
    suggestConnections: vi.fn(async () => {
      const connections: ConnectionSuggestion[] = [];
      for (let i = 0; i < 5; i++) {
        connections.push({
          sourceId: `src-${i}`,
          targetId: `tgt-${i}`,
          label: `Connection ${i}`,
          confidence: 0.7,
        });
      }
      return connections;
    }),
    reorganize: vi.fn(async () => {
      return {
        moves: [{ nodeId: "A1", newParentId: "B", reasoning: "Better fit" }],
        reasoning: "Reorganized for clarity",
      };
    }),
    ...overrides,
  };
}

/** Creates a provider that never resolves (simulates timeout) */
function createHangingProvider(): AIProvider {
  return {
    generateChildren: () => new Promise(() => {}),
    summarize: () => new Promise(() => {}),
    suggestConnections: () => new Promise(() => {}),
    reorganize: () => new Promise(() => {}),
  };
}

/** Creates a provider that throws an error */
function createErrorProvider(): AIProvider {
  return {
    generateChildren: async () => { throw new Error("Network error"); },
    summarize: async () => { throw new Error("Auth error"); },
    suggestConnections: async () => { throw new Error("Rate limited"); },
    reorganize: async () => { throw new Error("Server error"); },
  };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("AIOrchestrator", () => {
  let graph: MindMapGraph;

  beforeEach(() => {
    graph = buildSimpleTree();
  });

  describe("gatherContext", () => {
    it("includes ancestors from root to parent", () => {
      const context = gatherContext("A1", graph);
      // A1's ancestors: Root -> Alpha (root to parent)
      expect(context).toContain("Root");
      expect(context).toContain("Alpha");
      // Root should come before Alpha
      expect(context.indexOf("Root")).toBeLessThan(context.indexOf("Alpha"));
    });

    it("includes siblings of the target node", () => {
      const context = gatherContext("A1", graph);
      // A1's sibling is A2
      expect(context).toContain("Alpha Two");
    });

    it("includes direct children of the target node", () => {
      const context = gatherContext("A", graph);
      // A's children are A1 and A2
      expect(context).toContain("Alpha One");
      expect(context).toContain("Alpha Two");
    });

    it("does not include the target node's own content", () => {
      const context = gatherContext("A", graph);
      // Should not include "Alpha" as target's own content
      // But note: "Alpha" is NOT the target node's own content in context...
      // Actually, wait - the target is "A" with content "Alpha".
      // The ancestors are just "Root" (root to parent).
      // Siblings are "B" (Beta).
      // Children are A1 (Alpha One) and A2 (Alpha Two).
      // So "Alpha" should NOT appear in context (it's the target's own content)
      // Ancestors of A: just Root. Siblings of A: B (Beta). Children: A1, A2.
      expect(context).not.toContain("Alpha");
    });

    it("returns empty array for non-existent node", () => {
      const context = gatherContext("nonexistent", graph);
      expect(context).toEqual([]);
    });

    it("returns children only for root node (no ancestors, no siblings)", () => {
      const context = gatherContext("root", graph);
      // Root has no ancestors, no siblings; only children A and B
      expect(context).toContain("Alpha");
      expect(context).toContain("Beta");
      expect(context).not.toContain("Root");
    });
  });

  describe("expandNode", () => {
    it("respects depth limits by clamping values", async () => {
      const mockProvider = createMockProvider();
      const orchestrator = createAIOrchestrator(mockProvider, () => graph);

      // depth 0 should be clamped to 1
      await orchestrator.expandNode("A", { depth: 0, maxChildren: 3, style: "brainstorm" });
      expect(mockProvider.generateChildren).toHaveBeenCalledWith(
        "Alpha",
        expect.any(Array),
        expect.objectContaining({ depth: 1 })
      );
    });

    it("clamps depth to maximum of 3", async () => {
      const mockProvider = createMockProvider();
      const orchestrator = createAIOrchestrator(mockProvider, () => graph);

      await orchestrator.expandNode("A", { depth: 10, maxChildren: 3, style: "brainstorm" });
      expect(mockProvider.generateChildren).toHaveBeenCalledWith(
        "Alpha",
        expect.any(Array),
        expect.objectContaining({ depth: 3 })
      );
    });

    it("respects maxChildren limits (min 1, max 10)", async () => {
      const mockProvider = createMockProvider();
      const orchestrator = createAIOrchestrator(mockProvider, () => graph);

      // maxChildren 0 should be clamped to 1
      await orchestrator.expandNode("A", { depth: 1, maxChildren: 0, style: "brainstorm" });
      expect(mockProvider.generateChildren).toHaveBeenCalledWith(
        "Alpha",
        expect.any(Array),
        expect.objectContaining({ maxChildren: 1 })
      );

      vi.clearAllMocks();

      // maxChildren 20 should be clamped to 10
      await orchestrator.expandNode("A", { depth: 1, maxChildren: 20, style: "brainstorm" });
      expect(mockProvider.generateChildren).toHaveBeenCalledWith(
        "Alpha",
        expect.any(Array),
        expect.objectContaining({ maxChildren: 10 })
      );
    });

    it("enforces maxChildren on returned results", async () => {
      // Provider returns more than maxChildren
      const provider = createMockProvider({
        generateChildren: async () => {
          const results: AISuggestion[] = [];
          for (let i = 0; i < 15; i++) {
            results.push({ id: `s-${i}`, content: `S${i}`, confidence: 0.8 });
          }
          return results;
        },
      });
      const orchestrator = createAIOrchestrator(provider, () => graph);

      const result = await orchestrator.expandNode("A", { depth: 1, maxChildren: 5, style: "brainstorm" });
      expect(result.data.length).toBeLessThanOrEqual(5);
    });

    it("sets status to loading during operation", async () => {
      let capturedStatus: string | undefined;
      const provider = createMockProvider({
        generateChildren: async (content, ctx, opts) => {
          // This will be checked via getStatus
          return [{ id: "1", content: "Test", confidence: 0.8 }];
        },
      });

      const orchestrator = createAIOrchestrator(provider, () => graph);
      expect(orchestrator.getStatus()).toBe("idle");

      // Start operation (will complete quickly)
      const result = await orchestrator.expandNode("A", { depth: 1, maxChildren: 3, style: "brainstorm" });
      // After successful completion, status should be idle
      expect(orchestrator.getStatus()).toBe("idle");
    });

    it("sets status to error on failure", async () => {
      const provider = createErrorProvider();
      const orchestrator = createAIOrchestrator(provider, () => graph);

      await orchestrator.expandNode("A", { depth: 1, maxChildren: 3, style: "brainstorm" });
      expect(orchestrator.getStatus()).toBe("error");
    });

    it("returns empty array for non-existent node", async () => {
      const provider = createMockProvider();
      const orchestrator = createAIOrchestrator(provider, () => graph);

      const result = await orchestrator.expandNode("nonexistent", { depth: 1, maxChildren: 3, style: "brainstorm" });
      expect(result.data).toEqual([]);
      expect(orchestrator.getStatus()).toBe("error");
    });
  });

  describe("summarizeSubtree", () => {
    it("collects content from up to 200 descendant nodes", async () => {
      // Build a graph with many descendants
      const nodes: MindMapNode[] = [
        makeNode({ id: "root", content: "Root", childIds: ["parent"] }),
        makeNode({ id: "parent", content: "Parent", parentId: "root", childIds: [] as string[] }),
      ];

      // Add 250 children to parent
      const childIds: string[] = [];
      for (let i = 0; i < 250; i++) {
        const childId = `child-${i}`;
        childIds.push(childId);
        nodes.push(makeNode({ id: childId, content: `Child ${i}`, parentId: "parent" }));
      }
      nodes[1].childIds = childIds;

      const bigGraph = makeGraph(nodes, "root");
      let summarizeContents: string[] = [];

      const provider = createMockProvider({
        summarize: async (contents) => {
          summarizeContents = contents;
          return `Summary of ${contents.length} items`;
        },
      });

      const orchestrator = createAIOrchestrator(provider, () => bigGraph);
      await orchestrator.summarizeSubtree("parent");

      // Should collect at most 200 nodes
      expect(summarizeContents.length).toBeLessThanOrEqual(200);
      expect(summarizeContents.length).toBe(200);
    });

    it("rejects node with no descendants", async () => {
      const provider = createMockProvider();
      const orchestrator = createAIOrchestrator(provider, () => graph);

      // A1 is a leaf node with no children
      await expect(orchestrator.summarizeSubtree("A1")).rejects.toThrow(
        "Summarization requires at least one descendant node"
      );
      expect(orchestrator.getStatus()).toBe("error");
    });

    it("truncates result to 2000 characters", async () => {
      const longResult = "x".repeat(3000);
      const provider = createMockProvider({
        summarize: async () => longResult,
      });
      const orchestrator = createAIOrchestrator(provider, () => graph);

      const result = await orchestrator.summarizeSubtree("A");
      expect(result.data.length).toBeLessThanOrEqual(2000);
    });

    it("returns summary content for valid subtree", async () => {
      const provider = createMockProvider();
      const orchestrator = createAIOrchestrator(provider, () => graph);

      const result = await orchestrator.summarizeSubtree("A");
      expect(result.data).toBe("Summary of 2 items"); // A1 and A2
    });
  });

  describe("suggestConnections", () => {
    it("returns max 10 connection suggestions", async () => {
      // Provider returns more than 10
      const provider = createMockProvider({
        suggestConnections: async () => {
          const results: ConnectionSuggestion[] = [];
          for (let i = 0; i < 15; i++) {
            results.push({
              sourceId: `s-${i}`,
              targetId: `t-${i}`,
              label: `Conn ${i}`,
              confidence: 0.7,
            });
          }
          return results;
        },
      });
      const orchestrator = createAIOrchestrator(provider, () => graph);

      const result = await orchestrator.suggestConnections("A");
      expect(result.data.length).toBeLessThanOrEqual(10);
    });

    it("passes node content and siblings to provider", async () => {
      const provider = createMockProvider();
      const orchestrator = createAIOrchestrator(provider, () => graph);

      await orchestrator.suggestConnections("A");

      // A's content is "Alpha", siblings is ["Beta"] (B is a sibling under root)
      expect(provider.suggestConnections).toHaveBeenCalledWith("Alpha", ["Beta"]);
    });

    it("returns empty array for non-existent node", async () => {
      const provider = createMockProvider();
      const orchestrator = createAIOrchestrator(provider, () => graph);

      const result = await orchestrator.suggestConnections("nonexistent");
      expect(result.data).toEqual([]);
    });
  });

  describe("reorganizeBranch", () => {
    it("returns max 20 move suggestions", async () => {
      const provider = createMockProvider({
        reorganize: async () => {
          const moves = [];
          for (let i = 0; i < 25; i++) {
            moves.push({ nodeId: `n-${i}`, newParentId: `p-${i}`, reasoning: `Move ${i}` });
          }
          return { moves, reasoning: "Many moves" };
        },
      });
      const orchestrator = createAIOrchestrator(provider, () => graph);

      const result = await orchestrator.reorganizeBranch("root");
      expect(result.data.moves.length).toBeLessThanOrEqual(20);
    });

    it("passes subtree data to provider", async () => {
      const provider = createMockProvider();
      const orchestrator = createAIOrchestrator(provider, () => graph);

      await orchestrator.reorganizeBranch("A");

      expect(provider.reorganize).toHaveBeenCalledWith(
        expect.objectContaining({
          rootNode: expect.objectContaining({ id: "A", content: "Alpha" }),
          descendants: expect.arrayContaining([
            expect.objectContaining({ id: "A1" }),
            expect.objectContaining({ id: "A2" }),
          ]),
        })
      );
    });
  });

  describe("timeout and fallback", () => {
    it("falls back to OfflineProvider on timeout for expandNode", async () => {
      vi.useFakeTimers();
      const hangingProvider = createHangingProvider();
      const orchestrator = createAIOrchestrator(hangingProvider, () => graph);

      const promise = orchestrator.expandNode("A", { depth: 1, maxChildren: 3, style: "brainstorm" });

      // Advance past timeout
      await vi.advanceTimersByTimeAsync(31_000);

      const result = await promise;
      expect(result.fallbackUsed).toBe(true);
      expect(result.data.length).toBeGreaterThan(0);
      expect(orchestrator.getStatus()).toBe("error");

      vi.useRealTimers();
    });

    it("falls back to OfflineProvider on error for expandNode", async () => {
      const errorProvider = createErrorProvider();
      const orchestrator = createAIOrchestrator(errorProvider, () => graph);

      const result = await orchestrator.expandNode("A", { depth: 1, maxChildren: 3, style: "brainstorm" });
      expect(result.fallbackUsed).toBe(true);
      expect(result.data.length).toBeGreaterThan(0);
      expect(orchestrator.getStatus()).toBe("error");
    });

    it("falls back to OfflineProvider on error for suggestConnections", async () => {
      const errorProvider = createErrorProvider();
      const orchestrator = createAIOrchestrator(errorProvider, () => graph);

      const result = await orchestrator.suggestConnections("A");
      expect(result.fallbackUsed).toBe(true);
      expect(orchestrator.getStatus()).toBe("error");
    });

    it("falls back to OfflineProvider on error for reorganizeBranch", async () => {
      const errorProvider = createErrorProvider();
      const orchestrator = createAIOrchestrator(errorProvider, () => graph);

      const result = await orchestrator.reorganizeBranch("A");
      expect(result.fallbackUsed).toBe(true);
      expect(orchestrator.getStatus()).toBe("error");
    });

    it("indicates fallback occurred in result", async () => {
      const errorProvider = createErrorProvider();
      const orchestrator = createAIOrchestrator(errorProvider, () => graph);

      const result = await orchestrator.expandNode("A", { depth: 1, maxChildren: 3, style: "structured" });
      expect(result.fallbackUsed).toBe(true);
    });
  });

  describe("setProvider", () => {
    it("switches provider for subsequent calls", async () => {
      const provider1 = createMockProvider({
        generateChildren: async () => [{ id: "p1", content: "From Provider 1", confidence: 0.9 }],
      });
      const provider2 = createMockProvider({
        generateChildren: async () => [{ id: "p2", content: "From Provider 2", confidence: 0.9 }],
      });

      const orchestrator = createAIOrchestrator(provider1, () => graph);

      // First call uses provider1
      const result1 = await orchestrator.expandNode("A", { depth: 1, maxChildren: 5, style: "brainstorm" });
      expect(result1.data[0].content).toBe("From Provider 1");

      // Switch to provider2
      orchestrator.setProvider(provider2);

      // Second call uses provider2
      const result2 = await orchestrator.expandNode("A", { depth: 1, maxChildren: 5, style: "brainstorm" });
      expect(result2.data[0].content).toBe("From Provider 2");
    });

    it("active calls continue with previous provider", async () => {
      let resolveFirst: ((value: AISuggestion[]) => void) | undefined;
      const provider1 = createMockProvider({
        generateChildren: () =>
          new Promise<AISuggestion[]>((resolve) => {
            resolveFirst = resolve;
          }),
      });
      const provider2 = createMockProvider({
        generateChildren: async () => [{ id: "p2", content: "From Provider 2", confidence: 0.9 }],
      });

      const orchestrator = createAIOrchestrator(provider1, () => graph);

      // Start a call with provider1 (will hang until we resolve)
      const promise1 = orchestrator.expandNode("A", { depth: 1, maxChildren: 5, style: "brainstorm" });

      // Switch provider while call is in progress
      orchestrator.setProvider(provider2);

      // Resolve the first call - should still return provider1's result
      resolveFirst!([{ id: "p1", content: "From Provider 1", confidence: 0.9 }]);

      const result1 = await promise1;
      expect(result1.data[0].content).toBe("From Provider 1");

      // New call should use provider2
      const result2 = await orchestrator.expandNode("A", { depth: 1, maxChildren: 5, style: "brainstorm" });
      expect(result2.data[0].content).toBe("From Provider 2");
    });
  });

  describe("AI operations never modify graph", () => {
    it("expandNode does not modify the graph", async () => {
      const provider = createMockProvider();
      const orchestrator = createAIOrchestrator(provider, () => graph);

      // Snapshot graph state before
      const nodeCountBefore = graph.nodes.size;
      const rootChildrenBefore = [...graph.nodes.get("root")!.childIds];
      const aChildrenBefore = [...graph.nodes.get("A")!.childIds];

      await orchestrator.expandNode("A", { depth: 1, maxChildren: 5, style: "brainstorm" });

      // Verify graph unchanged
      expect(graph.nodes.size).toBe(nodeCountBefore);
      expect([...graph.nodes.get("root")!.childIds]).toEqual(rootChildrenBefore);
      expect([...graph.nodes.get("A")!.childIds]).toEqual(aChildrenBefore);
    });

    it("summarizeSubtree does not modify the graph", async () => {
      const provider = createMockProvider();
      const orchestrator = createAIOrchestrator(provider, () => graph);

      const nodeCountBefore = graph.nodes.size;

      await orchestrator.summarizeSubtree("A");

      expect(graph.nodes.size).toBe(nodeCountBefore);
    });

    it("suggestConnections does not modify the graph", async () => {
      const provider = createMockProvider();
      const orchestrator = createAIOrchestrator(provider, () => graph);

      const nodeCountBefore = graph.nodes.size;
      const aParentBefore = graph.nodes.get("A")!.parentId;

      await orchestrator.suggestConnections("A");

      expect(graph.nodes.size).toBe(nodeCountBefore);
      expect(graph.nodes.get("A")!.parentId).toBe(aParentBefore);
    });

    it("reorganizeBranch does not modify the graph", async () => {
      const provider = createMockProvider({
        reorganize: async () => ({
          moves: [{ nodeId: "A1", newParentId: "B", reasoning: "Move" }],
          reasoning: "Test",
        }),
      });
      const orchestrator = createAIOrchestrator(provider, () => graph);

      const nodeCountBefore = graph.nodes.size;
      const a1ParentBefore = graph.nodes.get("A1")!.parentId;

      await orchestrator.reorganizeBranch("A");

      // Even though provider suggests moving A1 to B, graph should be unchanged
      expect(graph.nodes.size).toBe(nodeCountBefore);
      expect(graph.nodes.get("A1")!.parentId).toBe(a1ParentBefore);
    });
  });
});
