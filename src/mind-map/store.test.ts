import { describe, it, expect, vi } from "vitest";
import { createMindMapStore, validateGraph } from "./store";

describe("MindMapStore", () => {
  describe("initialization", () => {
    it("should initialize with a valid graph containing a single root node", () => {
      const store = createMindMapStore();
      const graph = store.getGraph();

      expect(graph.nodes.size).toBe(1);
      expect(graph.rootId).toBeTruthy();

      const root = graph.nodes.get(graph.rootId);
      expect(root).toBeDefined();
      expect(root!.parentId).toBeNull();
      expect(root!.childIds).toEqual([]);
      expect(root!.content).toBe("New Node");
    });

    it("should have a valid graph after initialization", () => {
      const store = createMindMapStore();
      const result = validateGraph(store.getGraph());
      expect(result.valid).toBe(true);
    });
  });

  describe("createNode - root and child creation", () => {
    it("should create a child node under an existing parent", () => {
      const store = createMindMapStore();
      const graph = store.getGraph();
      const rootId = graph.rootId;

      const childId = store.createNode("Child Idea", rootId);

      expect(childId).toBeTruthy();
      expect(childId.length).toBeGreaterThan(0);

      const child = store.getNode(childId);
      expect(child).toBeDefined();
      expect(child!.content).toBe("Child Idea");
      expect(child!.parentId).toBe(rootId);
    });

    it("should add child's ID to parent's childIds", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const childId = store.createNode("Child", rootId);
      const root = store.getNode(rootId);

      expect(root!.childIds).toContain(childId);
    });

    it("should create deeply nested nodes", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const level1 = store.createNode("Level 1", rootId);
      const level2 = store.createNode("Level 2", level1);
      const level3 = store.createNode("Level 3", level2);

      expect(store.getNode(level3)!.parentId).toBe(level2);
      expect(store.getNode(level2)!.childIds).toContain(level3);
    });
  });

  describe("createNode - UUID generation", () => {
    it("should generate unique UUIDs for each node", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const ids = new Set<string>();
      ids.add(rootId);

      for (let i = 0; i < 20; i++) {
        const id = store.createNode(`Node ${i}`, rootId);
        expect(ids.has(id)).toBe(false);
        ids.add(id);
      }

      expect(ids.size).toBe(21); // 20 children + root
    });

    it("should generate valid UUID v4 format", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Test", rootId);

      // UUID v4 pattern: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
      const uuidV4Regex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      expect(childId).toMatch(uuidV4Regex);
      expect(rootId).toMatch(uuidV4Regex);
    });
  });

  describe("createNode - content validation", () => {
    it("should reject empty content", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const id = store.createNode("", rootId);

      expect(id).toBe("");
      expect(store.isMutationRejected()).toBe(true);
    });

    it("should reject whitespace-only content", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const id = store.createNode("   \t\n  ", rootId);

      expect(id).toBe("");
      expect(store.isMutationRejected()).toBe(true);
    });

    it("should reject content exceeding 500 characters", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const longContent = "x".repeat(501);
      const id = store.createNode(longContent, rootId);

      expect(id).toBe("");
      expect(store.isMutationRejected()).toBe(true);
    });

    it("should accept content of exactly 500 characters", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const content = "x".repeat(500);
      const id = store.createNode(content, rootId);

      expect(id).toBeTruthy();
      expect(store.getNode(id)!.content).toBe(content);
      expect(store.isMutationRejected()).toBe(false);
    });

    it("should accept valid content", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const id = store.createNode("Valid idea", rootId);

      expect(id).toBeTruthy();
      expect(store.isMutationRejected()).toBe(false);
    });
  });

  describe("createNode - 10,000 node limit", () => {
    it("should reject node creation when at maximum capacity", () => {
      const store = createMindMapStore();
      const graph = store.getGraph();
      const rootId = graph.rootId;

      // Directly populate the graph's nodes map to simulate being at capacity
      // This avoids creating 10k nodes one-by-one in a unit test
      const root = graph.nodes.get(rootId)!;
      for (let i = 0; i < 9999; i++) {
        const fakeId = `fake-node-${i}`;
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

      expect(graph.nodes.size).toBe(10000);

      // The next one should be rejected
      const rejectedId = store.createNode("One too many", rootId);
      expect(rejectedId).toBe("");
      expect(store.isMutationRejected()).toBe(true);
      expect(store.getGraph().nodes.size).toBe(10000);
    });
  });

  describe("createNode - invalid parent", () => {
    it("should reject node creation with non-existent parent", () => {
      const store = createMindMapStore();

      const id = store.createNode("Child", "non-existent-parent-id");

      expect(id).toBe("");
      expect(store.isMutationRejected()).toBe(true);
    });
  });

  describe("createNode - position handling", () => {
    it("should use provided position", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const id = store.createNode("Positioned", rootId, { x: 100, y: 200 });
      const node = store.getNode(id);

      expect(node!.position).toEqual({ x: 100, y: 200 });
    });

    it("should default to (0,0) when no position provided", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const id = store.createNode("No position", rootId);
      const node = store.getNode(id);

      expect(node!.position).toEqual({ x: 0, y: 0 });
    });
  });

  describe("graph validation", () => {
    it("should pass validation after valid operations", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      store.createNode("Child 1", rootId);
      store.createNode("Child 2", rootId);
      const child3 = store.createNode("Child 3", rootId);
      store.createNode("Grandchild", child3);

      const result = validateGraph(store.getGraph());
      expect(result.valid).toBe(true);
    });

    it("should detect multiple roots", () => {
      // Manually create an invalid graph to test validation
      const nodes = new Map<string, any>();
      nodes.set("root1", {
        id: "root1",
        content: "Root 1",
        parentId: null,
        childIds: [],
        position: { x: 0, y: 0 },
        isCollapsed: false,
        isAIGenerated: false,
        metadata: {},
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      nodes.set("root2", {
        id: "root2",
        content: "Root 2",
        parentId: null,
        childIds: [],
        position: { x: 0, y: 0 },
        isCollapsed: false,
        isAIGenerated: false,
        metadata: {},
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });

      const invalidGraph = {
        rootId: "root1",
        nodes,
        metadata: { title: "Test", createdAt: Date.now(), updatedAt: Date.now(), version: 1 },
      };

      const result = validateGraph(invalidGraph as any);
      expect(result.valid).toBe(false);
      expect(result.error).toContain("root");
    });

    it("should detect bidirectional inconsistency", () => {
      const nodes = new Map<string, any>();
      nodes.set("root", {
        id: "root",
        content: "Root",
        parentId: null,
        childIds: ["child"], // claims child, but child points to root — OK so far
        position: { x: 0, y: 0 },
        isCollapsed: false,
        isAIGenerated: false,
        metadata: {},
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      nodes.set("child", {
        id: "child",
        content: "Child",
        parentId: "root", // points to root correctly
        childIds: ["grandchild"], // claims grandchild as child
        position: { x: 0, y: 0 },
        isCollapsed: false,
        isAIGenerated: false,
        metadata: {},
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      nodes.set("grandchild", {
        id: "grandchild",
        content: "Grandchild",
        parentId: "root", // points to root instead of "child" — inconsistency!
        childIds: [],
        position: { x: 0, y: 0 },
        isCollapsed: false,
        isAIGenerated: false,
        metadata: {},
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });

      const invalidGraph = {
        rootId: "root",
        nodes,
        metadata: { title: "Test", createdAt: Date.now(), updatedAt: Date.now(), version: 1 },
      };

      const result = validateGraph(invalidGraph as any);
      expect(result.valid).toBe(false);
      expect(result.error).toContain("inconsistency");
    });
  });

  describe("bidirectional consistency after createNode", () => {
    it("should maintain bidirectional parent-child relationships", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const child1Id = store.createNode("Child 1", rootId);
      const child2Id = store.createNode("Child 2", rootId);
      const grandchildId = store.createNode("Grandchild", child1Id);

      // Check root -> children
      const root = store.getNode(rootId)!;
      expect(root.childIds).toContain(child1Id);
      expect(root.childIds).toContain(child2Id);

      // Check children -> root
      expect(store.getNode(child1Id)!.parentId).toBe(rootId);
      expect(store.getNode(child2Id)!.parentId).toBe(rootId);

      // Check child1 -> grandchild
      expect(store.getNode(child1Id)!.childIds).toContain(grandchildId);
      expect(store.getNode(grandchildId)!.parentId).toBe(child1Id);
    });
  });

  describe("subscribe/notify pattern", () => {
    it("should notify subscribers on createNode", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const listener = vi.fn();

      store.subscribe(listener);
      store.createNode("Trigger notify", rootId);

      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("should not notify after unsubscribe", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const listener = vi.fn();

      const unsubscribe = store.subscribe(listener);
      unsubscribe();
      store.createNode("No notify", rootId);

      expect(listener).not.toHaveBeenCalled();
    });

    it("should support multiple subscribers", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const listener1 = vi.fn();
      const listener2 = vi.fn();

      store.subscribe(listener1);
      store.subscribe(listener2);
      store.createNode("Multi notify", rootId);

      expect(listener1).toHaveBeenCalledTimes(1);
      expect(listener2).toHaveBeenCalledTimes(1);
    });

    it("should not notify on rejected mutations", () => {
      const store = createMindMapStore();
      const listener = vi.fn();

      store.subscribe(listener);
      store.createNode("", store.getGraph().rootId); // empty content - rejected

      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe("history", () => {
    it("should push to history on successful createNode", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      // After init, canUndo is false (only initial entry)
      expect(store.canUndo()).toBe(false);

      store.createNode("First child", rootId);
      expect(store.canUndo()).toBe(true);
    });

    it("should not push to history on rejected createNode", () => {
      const store = createMindMapStore();

      const initialCanUndo = store.canUndo();
      store.createNode("", store.getGraph().rootId); // rejected

      expect(store.canUndo()).toBe(initialCanUndo);
    });
  });

  describe("getters", () => {
    it("getNode should return undefined for non-existent node", () => {
      const store = createMindMapStore();
      expect(store.getNode("does-not-exist")).toBeUndefined();
    });

    it("getSelection should return initial empty selection", () => {
      const store = createMindMapStore();
      const sel = store.getSelection();

      expect(sel.selectedIds.size).toBe(0);
      expect(sel.focusedId).toBeNull();
      expect(sel.editingId).toBeNull();
    });
  });
});

describe("validateGraph - node limit", () => {
  it("should reject graphs exceeding 10,000 nodes", () => {
    const nodes = new Map<string, any>();
    // Create a fake map that reports size > 10000
    Object.defineProperty(nodes, "size", { get: () => 10001 });
    nodes.set("root", {
      id: "root",
      content: "Root",
      parentId: null,
      childIds: [],
      position: { x: 0, y: 0 },
      isCollapsed: false,
      isAIGenerated: false,
      metadata: {},
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    const graph = {
      rootId: "root",
      nodes,
      metadata: { title: "Test", createdAt: Date.now(), updatedAt: Date.now(), version: 1 },
    };

    const result = validateGraph(graph as any);
    expect(result.valid).toBe(false);
    expect(result.error).toContain("10000");
  });
});
