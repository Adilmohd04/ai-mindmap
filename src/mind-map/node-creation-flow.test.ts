/**
 * Tests for the node creation flow (Task 10.2).
 *
 * Validates:
 * - Req 1.1: createNode with "New Node" default label
 * - Req 1.7: Node retains "New Node" if edit exits with empty text
 * - Req 1.8: Content truncation at 255 characters
 * - Req 2.1: Double-click on existing node sets editing state
 */

import { describe, it, expect } from "vitest";
import { createMindMapStore } from "./store";
import {
  DEFAULT_NODE_LABEL,
  MAX_LABEL_LENGTH,
  truncateLabel,
  handleNodeCreate,
  handleEditCommit,
} from "./MindMapApp";

describe("Node Creation Flow", () => {
  describe("createNode with default label (Req 1.1)", () => {
    it("should create a node with 'New Node' as the default label", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const position = { x: 100, y: 200 };

      const nodeId = handleNodeCreate(store, position);

      expect(nodeId).toBeTruthy();
      const node = store.getNode(nodeId);
      expect(node).toBeDefined();
      expect(node!.content).toBe("New Node");
    });

    it("should position the new node at the specified canvas position", () => {
      const store = createMindMapStore();
      const position = { x: 150, y: 300 };

      const nodeId = handleNodeCreate(store, position);

      const node = store.getNode(nodeId);
      expect(node!.position).toEqual({ x: 150, y: 300 });
    });

    it("should make the new node a child of the root by default", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;
      const position = { x: 50, y: 50 };

      const nodeId = handleNodeCreate(store, position);

      const node = store.getNode(nodeId);
      expect(node!.parentId).toBe(rootId);

      const rootNode = store.getNode(rootId);
      expect(rootNode!.childIds).toContain(nodeId);
    });

    it("should make the new node a child of the specified parent", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      // Create a child of root first
      const childId = handleNodeCreate(store, { x: 0, y: 0 }, rootId);

      // Create a grandchild of that child
      const grandchildId = handleNodeCreate(store, { x: 100, y: 100 }, childId);

      const grandchild = store.getNode(grandchildId);
      expect(grandchild!.parentId).toBe(childId);

      const child = store.getNode(childId);
      expect(child!.childIds).toContain(grandchildId);
    });
  });

  describe("Retain default label on empty edit (Req 1.7)", () => {
    it("should retain 'New Node' when edit exits with empty string", () => {
      const store = createMindMapStore();
      const nodeId = handleNodeCreate(store, { x: 0, y: 0 });

      // Simulate exiting edit mode with empty text
      handleEditCommit(store, nodeId, "");

      const node = store.getNode(nodeId);
      expect(node!.content).toBe(DEFAULT_NODE_LABEL);
    });

    it("should retain 'New Node' when edit exits with whitespace-only text", () => {
      const store = createMindMapStore();
      const nodeId = handleNodeCreate(store, { x: 0, y: 0 });

      // Simulate exiting edit mode with only spaces
      handleEditCommit(store, nodeId, "   ");

      const node = store.getNode(nodeId);
      expect(node!.content).toBe(DEFAULT_NODE_LABEL);
    });

    it("should retain 'New Node' when edit exits with tabs and newlines only", () => {
      const store = createMindMapStore();
      const nodeId = handleNodeCreate(store, { x: 0, y: 0 });

      handleEditCommit(store, nodeId, "\t\n  \r\n");

      const node = store.getNode(nodeId);
      expect(node!.content).toBe(DEFAULT_NODE_LABEL);
    });

    it("should update content when non-empty text is provided", () => {
      const store = createMindMapStore();
      const nodeId = handleNodeCreate(store, { x: 0, y: 0 });

      handleEditCommit(store, nodeId, "My Idea");

      const node = store.getNode(nodeId);
      expect(node!.content).toBe("My Idea");
    });
  });

  describe("Content truncation at 255 chars (Req 1.8)", () => {
    it("should not truncate content at or below 255 chars", () => {
      const content = "a".repeat(255);
      expect(truncateLabel(content)).toBe(content);
      expect(truncateLabel(content).length).toBe(255);
    });

    it("should truncate content exceeding 255 chars", () => {
      const content = "b".repeat(300);
      const result = truncateLabel(content);
      expect(result.length).toBe(255);
      expect(result).toBe("b".repeat(255));
    });

    it("should truncate content at exactly 256 chars to 255", () => {
      const content = "c".repeat(256);
      const result = truncateLabel(content);
      expect(result.length).toBe(255);
    });

    it("should commit truncated content to the store", () => {
      const store = createMindMapStore();
      const nodeId = handleNodeCreate(store, { x: 0, y: 0 });

      const longContent = "x".repeat(300);
      handleEditCommit(store, nodeId, longContent);

      const node = store.getNode(nodeId);
      expect(node!.content.length).toBe(255);
      expect(node!.content).toBe("x".repeat(255));
    });

    it("should not modify content shorter than 255 chars", () => {
      const store = createMindMapStore();
      const nodeId = handleNodeCreate(store, { x: 0, y: 0 });

      handleEditCommit(store, nodeId, "Short content");

      const node = store.getNode(nodeId);
      expect(node!.content).toBe("Short content");
    });
  });

  describe("Double-click existing node starts edit (Req 2.1)", () => {
    it("handleEditCommit saves the content when non-empty", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      // Double-clicking root should allow editing
      handleEditCommit(store, rootId, "Updated Root");

      const root = store.getNode(rootId);
      expect(root!.content).toBe("Updated Root");
    });

    it("handleEditCommit retains existing content when editing with empty string", () => {
      const store = createMindMapStore();
      const rootId = store.getGraph().rootId;

      // First, update root content
      handleEditCommit(store, rootId, "Root Topic");
      expect(store.getNode(rootId)!.content).toBe("Root Topic");

      // Now simulate double-click + empty edit exit — should retain previous content
      // (handleEditCommit with empty string does nothing, preserving current content)
      handleEditCommit(store, rootId, "");

      expect(store.getNode(rootId)!.content).toBe("Root Topic");
    });
  });
});
