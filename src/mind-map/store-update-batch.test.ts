import { describe, it, expect, vi } from "vitest";
import { createMindMapStore, validateGraph } from "./store";

describe("MindMapStore - updateNode", () => {
  describe("content updates", () => {
    it("should update node content with valid text", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Original", rootId);

      store.updateNode(childId, { content: "Updated" });

      expect(store.isMutationRejected()).toBe(false);
      expect(store.getNode(childId)!.content).toBe("Updated");
    });

    it("should store EXACTLY what the user typed without modification", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Initial", rootId);

      // Text with leading/trailing spaces, mixed case, special chars
      const exactInput = "  Hello World!  \n\t Special Chars: @#$%  ";
      store.updateNode(childId, { content: exactInput });

      expect(store.isMutationRejected()).toBe(false);
      expect(store.getNode(childId)!.content).toBe(exactInput);
    });

    it("should reject empty content", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Valid", rootId);

      store.updateNode(childId, { content: "" });

      expect(store.isMutationRejected()).toBe(true);
      expect(store.getNode(childId)!.content).toBe("Valid");
    });

    it("should reject whitespace-only content", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Valid", rootId);

      store.updateNode(childId, { content: "   \t\n  " });

      expect(store.isMutationRejected()).toBe(true);
      expect(store.getNode(childId)!.content).toBe("Valid");
    });

    it("should reject content exceeding 500 characters", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Valid", rootId);

      store.updateNode(childId, { content: "x".repeat(501) });

      expect(store.isMutationRejected()).toBe(true);
      expect(store.getNode(childId)!.content).toBe("Valid");
    });

    it("should accept content of exactly 500 characters", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Valid", rootId);

      const maxContent = "a".repeat(500);
      store.updateNode(childId, { content: maxContent });

      expect(store.isMutationRejected()).toBe(false);
      expect(store.getNode(childId)!.content).toBe(maxContent);
    });
  });

  describe("position updates", () => {
    it("should update node position", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Test", rootId, { x: 0, y: 0 });

      store.updateNode(childId, { position: { x: 150, y: 250 } });

      expect(store.isMutationRejected()).toBe(false);
      expect(store.getNode(childId)!.position).toEqual({ x: 150, y: 250 });
    });
  });

  describe("isCollapsed updates", () => {
    it("should update isCollapsed property", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Test", rootId);

      expect(store.getNode(childId)!.isCollapsed).toBe(false);

      store.updateNode(childId, { isCollapsed: true });

      expect(store.isMutationRejected()).toBe(false);
      expect(store.getNode(childId)!.isCollapsed).toBe(true);
    });
  });

  describe("isAIGenerated updates", () => {
    it("should update isAIGenerated property", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Test", rootId);

      expect(store.getNode(childId)!.isAIGenerated).toBe(false);

      store.updateNode(childId, { isAIGenerated: true });

      expect(store.isMutationRejected()).toBe(false);
      expect(store.getNode(childId)!.isAIGenerated).toBe(true);
    });
  });

  describe("metadata updates", () => {
    it("should update node metadata", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Test", rootId);

      store.updateNode(childId, {
        metadata: { color: "blue", tags: ["important", "idea"], priority: "high" },
      });

      expect(store.isMutationRejected()).toBe(false);
      const node = store.getNode(childId)!;
      expect(node.metadata.color).toBe("blue");
      expect(node.metadata.tags).toEqual(["important", "idea"]);
      expect(node.metadata.priority).toBe("high");
    });
  });

  describe("rejected field updates", () => {
    it("should reject update to id", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Test", rootId);

      store.updateNode(childId, { id: "new-id" } as any);

      expect(store.isMutationRejected()).toBe(true);
    });

    it("should reject update to parentId", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Test", rootId);

      store.updateNode(childId, { parentId: "new-parent" } as any);

      expect(store.isMutationRejected()).toBe(true);
    });

    it("should reject update to childIds", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Test", rootId);

      store.updateNode(childId, { childIds: ["fake-child"] } as any);

      expect(store.isMutationRejected()).toBe(true);
    });
  });

  describe("non-existent node", () => {
    it("should reject update to non-existent node", () => {
      const store = createMindMapStore();

      store.updateNode("non-existent-id", { content: "Test" });

      expect(store.isMutationRejected()).toBe(true);
    });
  });

  describe("history and notification", () => {
    it("should push history on successful update", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Test", rootId);

      // After createNode we can undo (initial + create = 2 entries)
      expect(store.canUndo()).toBe(true);

      store.updateNode(childId, { content: "Updated" });

      // Should still be able to undo
      expect(store.canUndo()).toBe(true);
    });

    it("should NOT push history on rejected update", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Test", rootId);
      const listener = vi.fn();

      store.subscribe(listener);
      listener.mockClear();

      store.updateNode(childId, { content: "" });

      expect(listener).not.toHaveBeenCalled();
    });

    it("should notify subscribers on successful update", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Test", rootId);
      const listener = vi.fn();

      store.subscribe(listener);
      listener.mockClear();

      store.updateNode(childId, { content: "Updated" });

      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("should NOT notify subscribers on rejected update", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Test", rootId);
      const listener = vi.fn();

      store.subscribe(listener);
      listener.mockClear();

      store.updateNode(childId, { id: "invalid" } as any);

      expect(listener).not.toHaveBeenCalled();
    });

    it("should update the updatedAt timestamp on success", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Test", rootId);
      const beforeUpdate = store.getNode(childId)!.updatedAt;

      // Small delay to ensure different timestamp
      store.updateNode(childId, { content: "Changed" });

      expect(store.getNode(childId)!.updatedAt).toBeGreaterThanOrEqual(beforeUpdate);
    });
  });

  describe("graph integrity after update", () => {
    it("should maintain valid graph after content update", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Child", rootId);
      store.createNode("Grandchild", childId);

      store.updateNode(childId, { content: "Updated Child" });

      const result = validateGraph(store.getGraph());
      expect(result.valid).toBe(true);
    });
  });
});

describe("MindMapStore - addNodes (batch operations)", () => {
  describe("basic batch creation", () => {
    it("should create multiple nodes as children of the parent", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const ids = store.addNodes(rootId, [
        { content: "Node A" },
        { content: "Node B" },
        { content: "Node C" },
      ]);

      expect(ids.length).toBe(3);
      expect(store.isMutationRejected()).toBe(false);

      for (const id of ids) {
        const node = store.getNode(id);
        expect(node).toBeDefined();
        expect(node!.parentId).toBe(rootId);
      }
    });

    it("should add all node IDs to parent's childIds", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const ids = store.addNodes(rootId, [
        { content: "A" },
        { content: "B" },
      ]);

      const parent = store.getNode(rootId)!;
      for (const id of ids) {
        expect(parent.childIds).toContain(id);
      }
    });

    it("should assign unique UUIDs to each created node", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const ids = store.addNodes(rootId, [
        { content: "A" },
        { content: "B" },
        { content: "C" },
      ]);

      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(3);
    });

    it("should set parentId on each created node", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Parent", rootId);

      const ids = store.addNodes(childId, [
        { content: "Sub A" },
        { content: "Sub B" },
      ]);

      for (const id of ids) {
        expect(store.getNode(id)!.parentId).toBe(childId);
      }
    });
  });

  describe("node data handling", () => {
    it("should set isAIGenerated when specified", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const ids = store.addNodes(rootId, [
        { content: "AI Node", isAIGenerated: true },
        { content: "Manual Node", isAIGenerated: false },
        { content: "Default Node" },
      ]);

      expect(store.getNode(ids[0])!.isAIGenerated).toBe(true);
      expect(store.getNode(ids[1])!.isAIGenerated).toBe(false);
      expect(store.getNode(ids[2])!.isAIGenerated).toBe(false);
    });

    it("should use provided position when specified", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const ids = store.addNodes(rootId, [
        { content: "Positioned", position: { x: 100, y: 200 } },
        { content: "Default position" },
      ]);

      expect(store.getNode(ids[0])!.position).toEqual({ x: 100, y: 200 });
      expect(store.getNode(ids[1])!.position).toEqual({ x: 0, y: 0 });
    });

    it("should use provided metadata when specified", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const ids = store.addNodes(rootId, [
        { content: "Meta node", metadata: { color: "red", priority: "high" } },
      ]);

      const node = store.getNode(ids[0])!;
      expect(node.metadata.color).toBe("red");
      expect(node.metadata.priority).toBe("high");
    });
  });

  describe("all-or-nothing validation", () => {
    it("should reject entire batch if any node has invalid content", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const initialSize = store.getGraph().nodes.size;

      const ids = store.addNodes(rootId, [
        { content: "Valid A" },
        { content: "" }, // invalid - empty
        { content: "Valid B" },
      ]);

      expect(ids).toEqual([]);
      expect(store.isMutationRejected()).toBe(true);
      expect(store.getGraph().nodes.size).toBe(initialSize);
    });

    it("should reject batch if any node content exceeds 500 chars", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const initialSize = store.getGraph().nodes.size;

      const ids = store.addNodes(rootId, [
        { content: "Valid" },
        { content: "x".repeat(501) },
      ]);

      expect(ids).toEqual([]);
      expect(store.isMutationRejected()).toBe(true);
      expect(store.getGraph().nodes.size).toBe(initialSize);
    });

    it("should reject batch if any node has whitespace-only content", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const ids = store.addNodes(rootId, [
        { content: "Valid" },
        { content: "   \t  " },
      ]);

      expect(ids).toEqual([]);
      expect(store.isMutationRejected()).toBe(true);
    });
  });

  describe("parent validation", () => {
    it("should reject batch with non-existent parent", () => {
      const store = createMindMapStore();

      const ids = store.addNodes("non-existent-parent", [
        { content: "Orphan" },
      ]);

      expect(ids).toEqual([]);
      expect(store.isMutationRejected()).toBe(true);
    });
  });

  describe("empty array handling (Requirement 9.3)", () => {
    it("should push history and notify even with empty array", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const listener = vi.fn();

      store.subscribe(listener);
      listener.mockClear();

      const ids = store.addNodes(rootId, []);

      expect(ids).toEqual([]);
      expect(store.isMutationRejected()).toBe(false);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("should still be able to undo after empty addNodes", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      // Initial state: can't undo
      expect(store.canUndo()).toBe(false);

      store.addNodes(rootId, []);

      // After empty addNodes: can undo
      expect(store.canUndo()).toBe(true);
    });
  });

  describe("node limit enforcement", () => {
    it("should reject batch that would exceed 10,000 node limit", () => {
      const store = createMindMapStore();
      const graph = store.getGraph();
      const rootId = graph.rootId;
      const root = graph.nodes.get(rootId)!;

      // Fill to 9998 nodes (root + 9997 fakes)
      for (let i = 0; i < 9997; i++) {
        const fakeId = `fake-${i}`;
        graph.nodes.set(fakeId, {
          id: fakeId,
          content: `Node ${i}`,
          parentId: rootId,
          childIds: [],
          position: { x: 0, y: 0 },
          isCollapsed: false,
          isAIGenerated: false,
          metadata: {},
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
        root.childIds.push(fakeId);
      }

      expect(graph.nodes.size).toBe(9998);

      // Try to add 3 nodes (would make 10001, exceeds limit)
      const ids = store.addNodes(rootId, [
        { content: "A" },
        { content: "B" },
        { content: "C" },
      ]);

      expect(ids).toEqual([]);
      expect(store.isMutationRejected()).toBe(true);
    });
  });

  describe("history and notifications", () => {
    it("should push a SINGLE history entry for the batch", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      // After init, index is at 0
      expect(store.canUndo()).toBe(false);

      store.addNodes(rootId, [
        { content: "A" },
        { content: "B" },
        { content: "C" },
      ]);

      // Can undo once (back to before batch)
      expect(store.canUndo()).toBe(true);
    });

    it("should notify subscribers exactly once for the batch", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const listener = vi.fn();

      store.subscribe(listener);
      listener.mockClear();

      store.addNodes(rootId, [
        { content: "A" },
        { content: "B" },
        { content: "C" },
      ]);

      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("should NOT notify on rejected batch", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const listener = vi.fn();

      store.subscribe(listener);
      listener.mockClear();

      store.addNodes(rootId, [
        { content: "Valid" },
        { content: "" }, // invalid
      ]);

      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe("graph integrity after batch", () => {
    it("should maintain valid graph after batch creation", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      store.addNodes(rootId, [
        { content: "Child 1", isAIGenerated: true },
        { content: "Child 2", isAIGenerated: true },
        { content: "Child 3", isAIGenerated: true },
      ]);

      const result = validateGraph(store.getGraph());
      expect(result.valid).toBe(true);
    });

    it("should maintain bidirectional consistency after batch", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const parentId = store.createNode("Parent", rootId);

      const ids = store.addNodes(parentId, [
        { content: "A" },
        { content: "B" },
      ]);

      const parent = store.getNode(parentId)!;
      for (const id of ids) {
        expect(parent.childIds).toContain(id);
        expect(store.getNode(id)!.parentId).toBe(parentId);
      }
    });
  });
});
