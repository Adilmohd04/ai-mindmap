/**
 * Tests for LocalStorage persistence layer.
 *
 * Covers:
 * - Save/load round-trip
 * - Debounced auto-save (500ms)
 * - Corrupt data handling
 * - Missing data handling
 * - Storage quota exceeded handling
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createLocalStoragePersistence } from "./local-storage";
import { createMindMapStore } from "../store";
import type { MindMapGraph, MindMapNode } from "../types";

// ─── Mock localStorage ───────────────────────────────────────────────────────

function createMockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    clear(): void {
      store.clear();
    },
    get length(): number {
      return store.size;
    },
    key(index: number): string | null {
      return Array.from(store.keys())[index] ?? null;
    },
  };
}

function createQuotaExceededStorage(): Storage {
  const store = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return store.get(key) ?? null;
    },
    setItem(_key: string, _value: string): void {
      const error = new DOMException("Storage quota exceeded", "QuotaExceededError");
      throw error;
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    clear(): void {
      store.clear();
    },
    get length(): number {
      return store.size;
    },
    key(index: number): string | null {
      return Array.from(store.keys())[index] ?? null;
    },
  };
}

// ─── Helper: build a simple test graph ───────────────────────────────────────

function createTestGraph(): MindMapGraph {
  const rootNode: MindMapNode = {
    id: "root-1",
    content: "Root Node",
    parentId: null,
    childIds: ["child-1"],
    position: { x: 100, y: 200 },
    isCollapsed: false,
    isAIGenerated: false,
    metadata: { color: "blue", tags: ["important"] },
    createdAt: 1000,
    updatedAt: 2000,
  };

  const childNode: MindMapNode = {
    id: "child-1",
    content: "Child Node",
    parentId: "root-1",
    childIds: [],
    position: { x: 300, y: 400 },
    isCollapsed: true,
    isAIGenerated: true,
    metadata: { priority: "high", notes: "Some notes" },
    createdAt: 1500,
    updatedAt: 2500,
  };

  return {
    rootId: "root-1",
    nodes: new Map([
      ["root-1", rootNode],
      ["child-1", childNode],
    ]),
    metadata: {
      title: "Test Mind Map",
      createdAt: 1000,
      updatedAt: 2500,
      version: 1,
    },
  };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("LocalStorage Persistence", () => {
  let mockStorage: Storage;

  beforeEach(() => {
    mockStorage = createMockStorage();
  });

  describe("save and load round-trip", () => {
    it("should save a graph and load it back with identical structure", () => {
      const persistence = createLocalStoragePersistence("test-key", mockStorage);
      const graph = createTestGraph();

      const saveResult = persistence.save(graph);
      expect(saveResult.success).toBe(true);
      expect(saveResult.error).toBeUndefined();

      const loadResult = persistence.load();
      expect(loadResult.error).toBeUndefined();
      expect(loadResult.graph).not.toBeNull();

      const loaded = loadResult.graph!;

      // Verify structure
      expect(loaded.rootId).toBe(graph.rootId);
      expect(loaded.nodes.size).toBe(graph.nodes.size);
      expect(loaded.metadata).toEqual(graph.metadata);

      // Verify root node
      const loadedRoot = loaded.nodes.get("root-1")!;
      expect(loadedRoot.id).toBe("root-1");
      expect(loadedRoot.content).toBe("Root Node");
      expect(loadedRoot.parentId).toBeNull();
      expect(loadedRoot.childIds).toEqual(["child-1"]);
      expect(loadedRoot.position).toEqual({ x: 100, y: 200 });
      expect(loadedRoot.isCollapsed).toBe(false);
      expect(loadedRoot.isAIGenerated).toBe(false);
      expect(loadedRoot.metadata.color).toBe("blue");
      expect(loadedRoot.metadata.tags).toEqual(["important"]);
      expect(loadedRoot.createdAt).toBe(1000);
      expect(loadedRoot.updatedAt).toBe(2000);

      // Verify child node
      const loadedChild = loaded.nodes.get("child-1")!;
      expect(loadedChild.id).toBe("child-1");
      expect(loadedChild.content).toBe("Child Node");
      expect(loadedChild.parentId).toBe("root-1");
      expect(loadedChild.childIds).toEqual([]);
      expect(loadedChild.position).toEqual({ x: 300, y: 400 });
      expect(loadedChild.isCollapsed).toBe(true);
      expect(loadedChild.isAIGenerated).toBe(true);
      expect(loadedChild.metadata.priority).toBe("high");
      expect(loadedChild.metadata.notes).toBe("Some notes");
    });

    it("should use the default storage key when none is provided", () => {
      const persistence = createLocalStoragePersistence(undefined, mockStorage);
      const graph = createTestGraph();

      persistence.save(graph);
      expect(mockStorage.getItem("mind-map-graph")).not.toBeNull();
    });

    it("should use a custom storage key", () => {
      const persistence = createLocalStoragePersistence("custom-key", mockStorage);
      const graph = createTestGraph();

      persistence.save(graph);
      expect(mockStorage.getItem("custom-key")).not.toBeNull();
      expect(mockStorage.getItem("mind-map-graph")).toBeNull();
    });
  });

  describe("load with missing data", () => {
    it("should return null graph with no error when no data exists", () => {
      const persistence = createLocalStoragePersistence("test-key", mockStorage);

      const result = persistence.load();
      expect(result.graph).toBeNull();
      expect(result.error).toBeUndefined();
    });
  });

  describe("load with corrupt data", () => {
    it("should return null graph with error for invalid JSON", () => {
      mockStorage.setItem("test-key", "not valid json {{{");
      const persistence = createLocalStoragePersistence("test-key", mockStorage);

      const result = persistence.load();
      expect(result.graph).toBeNull();
      expect(result.error).toBeDefined();
      expect(result.error).toContain("Failed to restore saved data");
    });

    it("should return null graph with error for empty object", () => {
      mockStorage.setItem("test-key", "{}");
      const persistence = createLocalStoragePersistence("test-key", mockStorage);

      const result = persistence.load();
      expect(result.graph).toBeNull();
      expect(result.error).toBeDefined();
    });

    it("should return null graph with error for missing rootId", () => {
      mockStorage.setItem("test-key", JSON.stringify({ nodes: [], metadata: {} }));
      const persistence = createLocalStoragePersistence("test-key", mockStorage);

      const result = persistence.load();
      expect(result.graph).toBeNull();
      expect(result.error).toBeDefined();
    });

    it("should return null graph with error for invalid nodes structure", () => {
      mockStorage.setItem(
        "test-key",
        JSON.stringify({
          rootId: "some-id",
          nodes: "not-an-array",
          metadata: { title: "X", createdAt: 1, updatedAt: 1, version: 1 },
        })
      );
      const persistence = createLocalStoragePersistence("test-key", mockStorage);

      const result = persistence.load();
      expect(result.graph).toBeNull();
      expect(result.error).toBeDefined();
    });

    it("should return null graph with error for node with invalid content type", () => {
      const badData = {
        rootId: "r1",
        nodes: [
          [
            "r1",
            {
              id: "r1",
              content: 123, // should be string
              parentId: null,
              childIds: [],
              position: { x: 0, y: 0 },
              isCollapsed: false,
              isAIGenerated: false,
              metadata: {},
              createdAt: 1000,
              updatedAt: 1000,
            },
          ],
        ],
        metadata: { title: "Test", createdAt: 1000, updatedAt: 1000, version: 1 },
      };
      mockStorage.setItem("test-key", JSON.stringify(badData));
      const persistence = createLocalStoragePersistence("test-key", mockStorage);

      const result = persistence.load();
      expect(result.graph).toBeNull();
      expect(result.error).toBeDefined();
    });
  });

  describe("storage quota exceeded", () => {
    it("should return quotaExceeded when storage throws QuotaExceededError", () => {
      const quotaStorage = createQuotaExceededStorage();
      const persistence = createLocalStoragePersistence("test-key", quotaStorage);
      const graph = createTestGraph();

      const result = persistence.save(graph);
      expect(result.success).toBe(false);
      expect(result.quotaExceeded).toBe(true);
      expect(result.error).toBeDefined();
      expect(result.error).toContain("quota");
    });
  });

  describe("clear", () => {
    it("should remove saved data from storage", () => {
      const persistence = createLocalStoragePersistence("test-key", mockStorage);
      const graph = createTestGraph();

      persistence.save(graph);
      expect(mockStorage.getItem("test-key")).not.toBeNull();

      persistence.clear();
      expect(mockStorage.getItem("test-key")).toBeNull();
    });
  });

  describe("debounced auto-save", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("should not save immediately on state change", () => {
      const persistence = createLocalStoragePersistence("test-key", mockStorage);
      const store = createMindMapStore();

      const cleanup = persistence.setupAutoSave(store);

      // Trigger a state change
      store.createNode("Test Child", store.getGraph().rootId);

      // No save yet (before debounce)
      expect(mockStorage.getItem("test-key")).toBeNull();

      cleanup();
    });

    it("should save after 500ms debounce", () => {
      const persistence = createLocalStoragePersistence("test-key", mockStorage);
      const store = createMindMapStore();

      const cleanup = persistence.setupAutoSave(store);

      // Trigger a state change
      store.createNode("Test Child", store.getGraph().rootId);

      // Advance timer by 500ms
      vi.advanceTimersByTime(500);

      // Should now be saved
      expect(mockStorage.getItem("test-key")).not.toBeNull();

      cleanup();
    });

    it("should debounce multiple rapid changes to a single save", () => {
      const persistence = createLocalStoragePersistence("test-key", mockStorage);
      const store = createMindMapStore();
      const saveSpy = vi.spyOn(mockStorage, "setItem");

      const cleanup = persistence.setupAutoSave(store);
      const rootId = store.getGraph().rootId;

      // Multiple rapid state changes
      store.createNode("Child 1", rootId);
      vi.advanceTimersByTime(200);
      store.createNode("Child 2", rootId);
      vi.advanceTimersByTime(200);
      store.createNode("Child 3", rootId);

      // After 200ms from last change, should not have saved yet
      vi.advanceTimersByTime(200);
      // Only 500ms total from last change would trigger save
      // We've advanced 200ms from last, need 300 more
      expect(saveSpy).not.toHaveBeenCalled();

      // Advance remaining 300ms to complete the debounce
      vi.advanceTimersByTime(300);
      expect(saveSpy).toHaveBeenCalledTimes(1);

      cleanup();
    });

    it("should clean up timer and unsubscribe on cleanup call", () => {
      const persistence = createLocalStoragePersistence("test-key", mockStorage);
      const store = createMindMapStore();

      const cleanup = persistence.setupAutoSave(store);
      const rootId = store.getGraph().rootId;

      // Trigger a state change
      store.createNode("Test Child", rootId);

      // Call cleanup before debounce fires
      cleanup();

      // Advance past debounce — should NOT save because we cleaned up
      vi.advanceTimersByTime(1000);
      expect(mockStorage.getItem("test-key")).toBeNull();
    });

    it("should not react to store changes after cleanup", () => {
      const persistence = createLocalStoragePersistence("test-key", mockStorage);
      const store = createMindMapStore();

      const cleanup = persistence.setupAutoSave(store);
      cleanup();

      const rootId = store.getGraph().rootId;

      // This should NOT trigger any save since we're unsubscribed
      store.createNode("After cleanup", rootId);
      vi.advanceTimersByTime(1000);
      expect(mockStorage.getItem("test-key")).toBeNull();
    });
  });
});
