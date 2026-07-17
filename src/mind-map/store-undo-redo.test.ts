/**
 * Tests for undo/redo with HistoryStack.
 *
 * Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7
 */

import { describe, it, expect, vi } from "vitest";
import { createMindMapStore } from "./store";

describe("Undo/Redo with HistoryStack", () => {
  // ─── Basic undo/redo restore correct states ────────────────────────────

  it("undo restores graph to previous state", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;

    // Create a child node — this pushes history
    const childId = store.createNode("Child 1", rootId);
    expect(childId).not.toBe("");
    expect(store.getGraph().nodes.size).toBe(2);

    // Undo should restore to 1-node graph
    store.undo();
    expect(store.getGraph().nodes.size).toBe(1);
    expect(store.getNode(childId)).toBeUndefined();
  });

  it("redo restores graph to next state after undo", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;

    const childId = store.createNode("Child 1", rootId);
    expect(store.getGraph().nodes.size).toBe(2);

    store.undo();
    expect(store.getGraph().nodes.size).toBe(1);

    store.redo();
    expect(store.getGraph().nodes.size).toBe(2);
    expect(store.getNode(childId)).toBeDefined();
    expect(store.getNode(childId)!.content).toBe("Child 1");
  });

  it("multiple undo/redo steps work correctly", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;

    // Create multiple nodes
    const child1 = store.createNode("Child 1", rootId);
    const child2 = store.createNode("Child 2", rootId);
    const child3 = store.createNode("Child 3", rootId);

    expect(store.getGraph().nodes.size).toBe(4);

    // Undo 3 times to go back to initial state
    store.undo(); // Remove child3
    expect(store.getGraph().nodes.size).toBe(3);

    store.undo(); // Remove child2
    expect(store.getGraph().nodes.size).toBe(2);

    store.undo(); // Remove child1
    expect(store.getGraph().nodes.size).toBe(1);

    // Redo all
    store.redo();
    expect(store.getGraph().nodes.size).toBe(2);
    store.redo();
    expect(store.getGraph().nodes.size).toBe(3);
    store.redo();
    expect(store.getGraph().nodes.size).toBe(4);
  });

  // ─── Undo at index 0 is blocked ───────────────────────────────────────

  it("undo at index 0 leaves graph unchanged", () => {
    const store = createMindMapStore();
    const graphBefore = store.getGraph();
    const nodesBefore = graphBefore.nodes.size;

    // The store starts with initial state at index 0
    store.undo();

    expect(store.getGraph().nodes.size).toBe(nodesBefore);
    expect(store.canUndo()).toBe(false);
  });

  it("undo at index 0 after undoing all history is blocked", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;

    store.createNode("Child", rootId);

    // Undo to go back to index 0
    store.undo();
    expect(store.getGraph().nodes.size).toBe(1);

    // Another undo should be blocked
    store.undo();
    expect(store.getGraph().nodes.size).toBe(1);
  });

  // ─── Redo with no forward entries is no-op ─────────────────────────────

  it("redo with no forward entries leaves graph unchanged", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;

    store.createNode("Child", rootId);
    const nodesAfterCreate = store.getGraph().nodes.size;

    // No undo performed, so redo should be a no-op
    store.redo();
    expect(store.getGraph().nodes.size).toBe(nodesAfterCreate);
  });

  it("redo after redo exhausts forward entries is no-op", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;

    store.createNode("Child", rootId);
    store.undo();
    store.redo();

    // Now at latest — redo should be no-op
    const nodesNow = store.getGraph().nodes.size;
    store.redo();
    expect(store.getGraph().nodes.size).toBe(nodesNow);
  });

  // ─── New mutation after undo discards forward entries ──────────────────

  it("new mutation after undo discards forward entries", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;

    store.createNode("Child 1", rootId);
    store.createNode("Child 2", rootId);

    // Undo once — now we have forward entries
    store.undo();
    expect(store.canRedo()).toBe(true);

    // Create a new node — should discard the forward entry (child2)
    store.createNode("Child 3", rootId);
    expect(store.canRedo()).toBe(false);

    // Redo should be no-op
    const nodesNow = store.getGraph().nodes.size;
    store.redo();
    expect(store.getGraph().nodes.size).toBe(nodesNow);
  });

  it("undo after branching restores to the new mutation's predecessor", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;

    store.createNode("Child 1", rootId);
    store.createNode("Child 2", rootId);

    // Undo to remove child2
    store.undo();

    // Create a different node (branching)
    const child3 = store.createNode("Child 3", rootId);

    // Undo should go back to "only child1" state
    store.undo();
    expect(store.getGraph().nodes.size).toBe(2); // root + child1
    expect(store.getNode(child3)).toBeUndefined();
  });

  // ─── History max 50 entries ────────────────────────────────────────────

  it("history never exceeds 50 entries", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;

    // Create 55 nodes (55 operations + 1 initial = 56 pushes total)
    for (let i = 0; i < 55; i++) {
      store.createNode(`Node ${i}`, rootId);
    }

    // The store should still work — we can verify by undoing
    // We should be able to undo at most 49 times (from currentIndex=49 down to 0)
    let undoCount = 0;
    while (store.canUndo()) {
      store.undo();
      undoCount++;
    }

    // Max 49 undos (from index 49 to index 0)
    expect(undoCount).toBeLessThanOrEqual(49);
  });

  it("oldest entries are discarded when at capacity", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;

    // Create 55 nodes — pushes 56 entries total (1 init + 55 creates)
    // But max is 50, so oldest entries get discarded
    for (let i = 0; i < 55; i++) {
      store.createNode(`Node ${i}`, rootId);
    }

    // After all creates, graph has 56 nodes (root + 55 children)
    expect(store.getGraph().nodes.size).toBe(56);

    // Undo all the way — we shouldn't be able to get back to the initial state
    // (since oldest entries were discarded)
    while (store.canUndo()) {
      store.undo();
    }

    // We should NOT be at 1 node (initial state was discarded)
    expect(store.getGraph().nodes.size).toBeGreaterThan(1);
  });

  // ─── Subscribers notified on undo/redo ─────────────────────────────────

  it("subscribers are notified on undo", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;
    store.createNode("Child", rootId);

    const listener = vi.fn();
    store.subscribe(listener);

    store.undo();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("subscribers are notified on redo", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;
    store.createNode("Child", rootId);
    store.undo();

    const listener = vi.fn();
    store.subscribe(listener);

    store.redo();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("subscribers are NOT notified when undo is blocked (index 0)", () => {
    const store = createMindMapStore();

    const listener = vi.fn();
    store.subscribe(listener);

    store.undo(); // blocked
    expect(listener).not.toHaveBeenCalled();
  });

  it("subscribers are NOT notified when redo is no-op", () => {
    const store = createMindMapStore();

    const listener = vi.fn();
    store.subscribe(listener);

    store.redo(); // no forward entries
    expect(listener).not.toHaveBeenCalled();
  });

  // ─── canUndo / canRedo helpers ─────────────────────────────────────────

  it("canUndo returns false initially", () => {
    const store = createMindMapStore();
    expect(store.canUndo()).toBe(false);
  });

  it("canUndo returns true after a mutation", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;
    store.createNode("Child", rootId);
    expect(store.canUndo()).toBe(true);
  });

  it("canRedo returns false initially", () => {
    const store = createMindMapStore();
    expect(store.canRedo()).toBe(false);
  });

  it("canRedo returns true after undo", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;
    store.createNode("Child", rootId);
    store.undo();
    expect(store.canRedo()).toBe(true);
  });

  // ─── Deep clone verification ───────────────────────────────────────────

  it("undo restores independent state (not shared references)", () => {
    const store = createMindMapStore();
    const rootId = store.getGraph().rootId;

    const childId = store.createNode("Child", rootId);

    // Store current graph reference
    store.undo();
    const graphAfterUndo = store.getGraph();

    // Redo and verify the undo state wasn't affected
    store.redo();
    const graphAfterRedo = store.getGraph();

    // They should be different object references
    expect(graphAfterUndo.nodes).not.toBe(graphAfterRedo.nodes);
  });
});
