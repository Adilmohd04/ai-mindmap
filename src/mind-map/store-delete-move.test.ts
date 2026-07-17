import { describe, it, expect, vi } from "vitest";
import { createMindMapStore, validateGraph } from "./store";

describe("MindMapStore - deleteNode", () => {
  describe("basic deletion", () => {
    it("should delete a leaf node", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const childId = store.createNode("Child", rootId);

      store.deleteNode(childId);

      expect(store.getNode(childId)).toBeUndefined();
      expect(store.getGraph().nodes.size).toBe(1);
      expect(store.isMutationRejected()).toBe(false);
    });

    it("should remove node ID from parent's childIds", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child1 = store.createNode("Child 1", rootId);
      const child2 = store.createNode("Child 2", rootId);

      store.deleteNode(child1);

      const root = store.getNode(rootId)!;
      expect(root.childIds).not.toContain(child1);
      expect(root.childIds).toContain(child2);
    });
  });

  describe("recursive descendant removal", () => {
    it("should delete a node and all its descendants", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);
      const grandchild = store.createNode("Grandchild", child);
      const greatGrandchild = store.createNode("Great-Grandchild", grandchild);

      store.deleteNode(child);

      expect(store.getNode(child)).toBeUndefined();
      expect(store.getNode(grandchild)).toBeUndefined();
      expect(store.getNode(greatGrandchild)).toBeUndefined();
      expect(store.getGraph().nodes.size).toBe(1); // only root remains
    });

    it("should remove descendants across multiple branches", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);
      const gc1 = store.createNode("GC1", child);
      const gc2 = store.createNode("GC2", child);
      const ggc1 = store.createNode("GGC1", gc1);

      store.deleteNode(child);

      expect(store.getNode(child)).toBeUndefined();
      expect(store.getNode(gc1)).toBeUndefined();
      expect(store.getNode(gc2)).toBeUndefined();
      expect(store.getNode(ggc1)).toBeUndefined();
    });

    it("should maintain valid graph after deletion", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child1 = store.createNode("Child 1", rootId);
      const child2 = store.createNode("Child 2", rootId);
      store.createNode("GC1", child1);
      store.createNode("GC2", child1);

      store.deleteNode(child1);

      const result = validateGraph(store.getGraph());
      expect(result.valid).toBe(true);
    });

    it("should ensure no remaining node references deleted nodes", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);
      const gc = store.createNode("GC", child);

      store.deleteNode(child);

      // Check that no node references the deleted IDs
      for (const [, node] of store.getGraph().nodes) {
        expect(node.parentId).not.toBe(child);
        expect(node.parentId).not.toBe(gc);
        expect(node.childIds).not.toContain(child);
        expect(node.childIds).not.toContain(gc);
      }
    });
  });

  describe("root deletion rejection", () => {
    it("should reject deletion of root node", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      store.deleteNode(rootId);

      expect(store.isMutationRejected()).toBe(true);
      expect(store.getNode(rootId)).toBeDefined();
      expect(store.getGraph().nodes.size).toBe(1);
    });

    it("should not push history when root deletion is attempted", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      // Create a child to have a history entry
      store.createNode("Child", rootId);
      const canUndoBefore = store.canUndo();

      store.deleteNode(rootId);

      // canUndo should not have changed (no new history entry)
      expect(store.canUndo()).toBe(canUndoBefore);
    });

    it("should leave graph unchanged on root deletion attempt", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);

      const nodeCountBefore = store.getGraph().nodes.size;
      store.deleteNode(rootId);

      expect(store.getGraph().nodes.size).toBe(nodeCountBefore);
      expect(store.getNode(child)).toBeDefined();
    });
  });

  describe("non-existent node deletion", () => {
    it("should leave graph unchanged when deleting non-existent node", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      store.createNode("Child", rootId);

      const nodeCountBefore = store.getGraph().nodes.size;
      store.deleteNode("non-existent-id");

      expect(store.getGraph().nodes.size).toBe(nodeCountBefore);
      expect(store.isMutationRejected()).toBe(false);
    });

    it("should not push history when deleting non-existent node", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      store.createNode("Child", rootId);

      const canUndoBefore = store.canUndo();
      store.deleteNode("non-existent-id");

      // No new history entry should be pushed
      // canUndo state remains what it was before
      expect(store.canUndo()).toBe(canUndoBefore);
    });
  });

  describe("selection clearing on delete", () => {
    it("should clear selection when deleted node was selected", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);

      // Manually set selection to include the child
      const sel = store.getSelection();
      sel.selectedIds.add(child);
      sel.focusedId = child;

      store.deleteNode(child);

      const updatedSel = store.getSelection();
      expect(updatedSel.selectedIds.has(child)).toBe(false);
      expect(updatedSel.focusedId).toBeNull();
    });

    it("should clear selection when a descendant of deleted node was selected", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);
      const gc = store.createNode("GC", child);

      // Select the grandchild
      const sel = store.getSelection();
      sel.selectedIds.add(gc);
      sel.focusedId = gc;

      // Delete the child (parent of selected node)
      store.deleteNode(child);

      const updatedSel = store.getSelection();
      expect(updatedSel.selectedIds.has(gc)).toBe(false);
      expect(updatedSel.focusedId).toBeNull();
    });

    it("should clear editingId when edited node is deleted", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);

      const sel = store.getSelection();
      sel.editingId = child;

      store.deleteNode(child);

      expect(store.getSelection().editingId).toBeNull();
    });
  });

  describe("history on delete", () => {
    it("should push history entry on successful delete", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);

      // After createNode, canUndo is true
      expect(store.canUndo()).toBe(true);

      store.deleteNode(child);

      // Should still be able to undo (new history entry added)
      expect(store.canUndo()).toBe(true);
    });

    it("should notify subscribers on successful delete", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);

      const listener = vi.fn();
      store.subscribe(listener);

      store.deleteNode(child);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("should not notify subscribers on rejected delete", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      const listener = vi.fn();
      store.subscribe(listener);

      store.deleteNode(rootId);
      expect(listener).not.toHaveBeenCalled();
    });
  });
});

describe("MindMapStore - moveNode", () => {
  describe("basic move operations", () => {
    it("should move a node to a new parent", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child1 = store.createNode("Child 1", rootId);
      const child2 = store.createNode("Child 2", rootId);

      store.moveNode(child1, child2);

      expect(store.getNode(child1)!.parentId).toBe(child2);
      expect(store.getNode(child2)!.childIds).toContain(child1);
      expect(store.getNode(rootId)!.childIds).not.toContain(child1);
      expect(store.isMutationRejected()).toBe(false);
    });

    it("should append moved node ID to END of new parent's childIds", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child1 = store.createNode("Child 1", rootId);
      const child2 = store.createNode("Child 2", rootId);
      const gc1 = store.createNode("GC1", child2);

      store.moveNode(child1, child2);

      const child2Node = store.getNode(child2)!;
      // child1 should be at the end, after gc1
      expect(child2Node.childIds[child2Node.childIds.length - 1]).toBe(child1);
      expect(child2Node.childIds.indexOf(gc1)).toBeLessThan(child2Node.childIds.indexOf(child1));
    });

    it("should preserve subtree when moving a node", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child1 = store.createNode("Child 1", rootId);
      const child2 = store.createNode("Child 2", rootId);
      const gc1 = store.createNode("GC1", child1);
      const ggc1 = store.createNode("GGC1", gc1);

      store.moveNode(child1, child2);

      // Subtree should be preserved
      expect(store.getNode(gc1)!.parentId).toBe(child1);
      expect(store.getNode(ggc1)!.parentId).toBe(gc1);
      expect(store.getNode(child1)!.childIds).toContain(gc1);
      expect(store.getNode(gc1)!.childIds).toContain(ggc1);
    });

    it("should maintain valid graph after move", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child1 = store.createNode("Child 1", rootId);
      const child2 = store.createNode("Child 2", rootId);
      store.createNode("GC1", child1);

      store.moveNode(child1, child2);

      const result = validateGraph(store.getGraph());
      expect(result.valid).toBe(true);
    });
  });

  describe("cycle detection", () => {
    it("should reject moving a node to its own child", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);
      const gc = store.createNode("GC", child);

      store.moveNode(child, gc);

      expect(store.isMutationRejected()).toBe(true);
      // Node should remain in original position
      expect(store.getNode(child)!.parentId).toBe(rootId);
      expect(store.getNode(gc)!.parentId).toBe(child);
    });

    it("should reject moving a node to its own grandchild", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);
      const gc = store.createNode("GC", child);
      const ggc = store.createNode("GGC", gc);

      store.moveNode(child, ggc);

      expect(store.isMutationRejected()).toBe(true);
      expect(store.getNode(child)!.parentId).toBe(rootId);
    });

    it("should reject moving a node to itself", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);

      store.moveNode(child, child);

      expect(store.isMutationRejected()).toBe(true);
      expect(store.getNode(child)!.parentId).toBe(rootId);
    });
  });

  describe("root node rejection", () => {
    it("should reject moving the root node", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);

      store.moveNode(rootId, child);

      expect(store.isMutationRejected()).toBe(true);
      expect(store.getNode(rootId)!.parentId).toBeNull();
    });
  });

  describe("non-existent destination", () => {
    it("should reject move to non-existent parent", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);

      store.moveNode(child, "non-existent-id");

      expect(store.isMutationRejected()).toBe(true);
      expect(store.getNode(child)!.parentId).toBe(rootId);
    });

    it("should reject move of non-existent node", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      store.moveNode("non-existent-id", rootId);

      expect(store.isMutationRejected()).toBe(true);
    });
  });

  describe("history on move", () => {
    it("should push history entry on successful move", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child1 = store.createNode("Child 1", rootId);
      const child2 = store.createNode("Child 2", rootId);

      store.moveNode(child1, child2);

      expect(store.canUndo()).toBe(true);
    });

    it("should not push history on rejected move", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);
      const gc = store.createNode("GC", child);

      // Count undo steps available
      const canUndoBefore = store.canUndo();

      store.moveNode(child, gc); // rejected due to cycle

      // canUndo state should not have changed from one additional entry
      // (it was already true since we created nodes)
      expect(store.canUndo()).toBe(canUndoBefore);
    });

    it("should notify subscribers on successful move", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child1 = store.createNode("Child 1", rootId);
      const child2 = store.createNode("Child 2", rootId);

      const listener = vi.fn();
      store.subscribe(listener);

      store.moveNode(child1, child2);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("should not notify subscribers on rejected move", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child = store.createNode("Child", rootId);
      const gc = store.createNode("GC", child);

      const listener = vi.fn();
      store.subscribe(listener);

      store.moveNode(child, gc);
      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe("bidirectional consistency after move", () => {
    it("should maintain bidirectional parent-child relationships after move", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const child1 = store.createNode("Child 1", rootId);
      const child2 = store.createNode("Child 2", rootId);
      const gc = store.createNode("GC", child1);

      store.moveNode(gc, child2);

      // gc's parent should be child2
      expect(store.getNode(gc)!.parentId).toBe(child2);
      // child2's childIds should include gc
      expect(store.getNode(child2)!.childIds).toContain(gc);
      // child1's childIds should NOT include gc
      expect(store.getNode(child1)!.childIds).not.toContain(gc);
    });
  });
});
