/**
 * Tests for the tree layout algorithm.
 *
 * Validates:
 * - All nodes get positions (Requirement 7.1)
 * - No overlapping bounding boxes with 20-unit gap (Requirement 7.2)
 * - Depth progression: 40+ units between parent and child (Requirement 7.3)
 * - Collapsed nodes excluded from layout (Requirement 7.5)
 * - Different layout modes produce correct axis arrangements (Requirement 7.4)
 * - Performance: <200ms for 500 nodes (Requirement 7.7)
 * - Manually-positioned nodes are preserved (Requirement 7.6)
 */

import { describe, it, expect } from "vitest";
import { computeLayout } from "./layout";
import type {
  MindMapGraph,
  MindMapNode,
  LayoutOptions,
  Position,
} from "./types";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function createNode(
  id: string,
  parentId: string | null,
  childIds: string[] = [],
  overrides: Partial<MindMapNode> = {}
): MindMapNode {
  return {
    id,
    content: `Node ${id}`,
    parentId,
    childIds,
    position: { x: 0, y: 0 },
    isCollapsed: false,
    isAIGenerated: false,
    metadata: {},
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

function createSimpleGraph(nodeCount: number): MindMapGraph {
  const nodes = new Map<string, MindMapNode>();
  const rootId = "root";

  // Create root
  const childIds = [];
  for (let i = 1; i < nodeCount; i++) {
    childIds.push(`node-${i}`);
  }
  nodes.set(rootId, createNode(rootId, null, childIds));

  // Create children (all direct children of root for simplicity)
  for (let i = 1; i < nodeCount; i++) {
    nodes.set(`node-${i}`, createNode(`node-${i}`, rootId));
  }

  return {
    rootId,
    nodes,
    metadata: {
      title: "Test Graph",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      version: 1,
    },
  };
}

function createTreeGraph(): MindMapGraph {
  // Create a 3-level tree:
  //       root
  //      /    \
  //    A        B
  //   / \      / \
  //  C   D   E   F
  const nodes = new Map<string, MindMapNode>();

  nodes.set("root", createNode("root", null, ["A", "B"]));
  nodes.set("A", createNode("A", "root", ["C", "D"]));
  nodes.set("B", createNode("B", "root", ["E", "F"]));
  nodes.set("C", createNode("C", "A"));
  nodes.set("D", createNode("D", "A"));
  nodes.set("E", createNode("E", "B"));
  nodes.set("F", createNode("F", "B"));

  return {
    rootId: "root",
    nodes,
    metadata: {
      title: "Tree Graph",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      version: 1,
    },
  };
}

function createDeepTree(depth: number, branchingFactor: number): MindMapGraph {
  const nodes = new Map<string, MindMapNode>();
  let counter = 0;

  function buildTree(parentId: string | null, currentDepth: number): string {
    const id = counter === 0 ? "root" : `node-${counter}`;
    counter++;

    const childIds: string[] = [];
    if (currentDepth < depth) {
      for (let i = 0; i < branchingFactor; i++) {
        const childId = `node-${counter}`;
        childIds.push(childId);
        buildTree(id, currentDepth + 1);
      }
    }

    nodes.set(id, createNode(id, parentId, childIds));
    return id;
  }

  buildTree(null, 0);

  return {
    rootId: "root",
    nodes,
    metadata: {
      title: "Deep Tree",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      version: 1,
    },
  };
}

function createLargeTree(targetCount: number): MindMapGraph {
  const nodes = new Map<string, MindMapNode>();
  const rootId = "root";
  nodes.set(rootId, createNode(rootId, null, []));

  let nodeCounter = 0;
  const queue: string[] = [rootId];

  while (nodes.size < targetCount && queue.length > 0) {
    const parentId = queue.shift()!;
    const parent = nodes.get(parentId)!;
    const childCount = Math.min(5, targetCount - nodes.size);

    for (let i = 0; i < childCount && nodes.size < targetCount; i++) {
      nodeCounter++;
      const childId = `n${nodeCounter}`;
      parent.childIds.push(childId);
      nodes.set(childId, createNode(childId, parentId, []));
      queue.push(childId);
    }
  }

  return {
    rootId,
    nodes,
    metadata: {
      title: "Large Tree",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      version: 1,
    },
  };
}

const DEFAULT_OPTIONS: LayoutOptions = {
  algorithm: "vertical",
  levelSpacing: 60,
  siblingGap: 30,
  nodeWidth: 120,
  nodeHeight: 40,
};

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("computeLayout", () => {
  describe("All nodes get positions (Requirement 7.1)", () => {
    it("assigns positions to every node in a simple graph", () => {
      const graph = createSimpleGraph(5);
      const result = computeLayout(graph, DEFAULT_OPTIONS);

      for (const nodeId of graph.nodes.keys()) {
        expect(result.positions.has(nodeId)).toBe(true);
      }
      expect(result.positions.size).toBe(5);
    });

    it("assigns positions to every node in a multi-level tree", () => {
      const graph = createTreeGraph();
      const result = computeLayout(graph, DEFAULT_OPTIONS);

      expect(result.positions.size).toBe(7);
      for (const nodeId of graph.nodes.keys()) {
        expect(result.positions.has(nodeId)).toBe(true);
        const pos = result.positions.get(nodeId)!;
        expect(Number.isFinite(pos.x)).toBe(true);
        expect(Number.isFinite(pos.y)).toBe(true);
      }
    });

    it("handles single root node", () => {
      const nodes = new Map<string, MindMapNode>();
      nodes.set("root", createNode("root", null));
      const graph: MindMapGraph = {
        rootId: "root",
        nodes,
        metadata: {
          title: "Single",
          createdAt: Date.now(),
          updatedAt: Date.now(),
          version: 1,
        },
      };

      const result = computeLayout(graph, DEFAULT_OPTIONS);
      expect(result.positions.size).toBe(1);
      expect(result.positions.has("root")).toBe(true);
    });
  });

  describe("No overlapping bounding boxes - 20 unit gap (Requirement 7.2)", () => {
    it("maintains minimum gap between siblings in vertical layout", () => {
      const graph = createSimpleGraph(6);
      const result = computeLayout(graph, DEFAULT_OPTIONS);

      const posArray = Array.from(result.positions.entries());
      for (let i = 0; i < posArray.length; i++) {
        for (let j = i + 1; j < posArray.length; j++) {
          const [, posA] = posArray[i];
          const [, posB] = posArray[j];
          assertNoOverlap(posA, posB, DEFAULT_OPTIONS);
        }
      }
    });

    it("maintains minimum gap in a multi-level tree", () => {
      const graph = createTreeGraph();
      const result = computeLayout(graph, DEFAULT_OPTIONS);

      const posArray = Array.from(result.positions.entries());
      for (let i = 0; i < posArray.length; i++) {
        for (let j = i + 1; j < posArray.length; j++) {
          const [, posA] = posArray[i];
          const [, posB] = posArray[j];
          assertNoOverlap(posA, posB, DEFAULT_OPTIONS);
        }
      }
    });

    it("maintains minimum gap with horizontal layout", () => {
      const graph = createTreeGraph();
      const options: LayoutOptions = { ...DEFAULT_OPTIONS, algorithm: "horizontal" };
      const result = computeLayout(graph, options);

      const posArray = Array.from(result.positions.entries());
      for (let i = 0; i < posArray.length; i++) {
        for (let j = i + 1; j < posArray.length; j++) {
          const [, posA] = posArray[i];
          const [, posB] = posArray[j];
          assertNoOverlap(posA, posB, options);
        }
      }
    });
  });

  describe("Depth progression - 40+ units between parent and child (Requirement 7.3)", () => {
    it("ensures depth axis progression for vertical layout", () => {
      const graph = createTreeGraph();
      const result = computeLayout(graph, DEFAULT_OPTIONS);

      assertDepthProgression(graph, result.positions, DEFAULT_OPTIONS);
    });

    it("ensures depth axis progression for horizontal layout", () => {
      const options: LayoutOptions = { ...DEFAULT_OPTIONS, algorithm: "horizontal" };
      const graph = createTreeGraph();
      const result = computeLayout(graph, options);

      assertDepthProgression(graph, result.positions, options);
    });

    it("ensures depth axis progression for radial layout", () => {
      const options: LayoutOptions = { ...DEFAULT_OPTIONS, algorithm: "radial" };
      const graph = createTreeGraph();
      const result = computeLayout(graph, options);

      // For radial, depth = radius from center
      assertRadialDepthProgression(graph, result.positions);
    });
  });

  describe("Collapsed nodes excluded (Requirement 7.5)", () => {
    it("does not assign positions to children of collapsed nodes", () => {
      const graph = createTreeGraph();
      // Collapse node A — its children C, D should not get positions
      graph.nodes.get("A")!.isCollapsed = true;

      const result = computeLayout(graph, DEFAULT_OPTIONS);

      expect(result.positions.has("root")).toBe(true);
      expect(result.positions.has("A")).toBe(true);
      expect(result.positions.has("B")).toBe(true);
      // C, D are children of collapsed A — excluded
      expect(result.positions.has("C")).toBe(false);
      expect(result.positions.has("D")).toBe(false);
      // E, F are children of B (not collapsed) — included
      expect(result.positions.has("E")).toBe(true);
      expect(result.positions.has("F")).toBe(true);
    });

    it("does not assign positions to deeply nested descendants of collapsed node", () => {
      const nodes = new Map<string, MindMapNode>();
      nodes.set("root", createNode("root", null, ["A"]));
      nodes.set(
        "A",
        createNode("A", "root", ["B"], { isCollapsed: true })
      );
      nodes.set("B", createNode("B", "A", ["C"]));
      nodes.set("C", createNode("C", "B"));

      const graph: MindMapGraph = {
        rootId: "root",
        nodes,
        metadata: {
          title: "Collapsed Deep",
          createdAt: Date.now(),
          updatedAt: Date.now(),
          version: 1,
        },
      };

      const result = computeLayout(graph, DEFAULT_OPTIONS);

      expect(result.positions.has("root")).toBe(true);
      expect(result.positions.has("A")).toBe(true);
      expect(result.positions.has("B")).toBe(false);
      expect(result.positions.has("C")).toBe(false);
    });
  });

  describe("Layout modes produce correct axis arrangements (Requirement 7.4)", () => {
    it("vertical: children are below parent (y increases with depth)", () => {
      const graph = createTreeGraph();
      const options: LayoutOptions = { ...DEFAULT_OPTIONS, algorithm: "vertical" };
      const result = computeLayout(graph, options);

      const rootPos = result.positions.get("root")!;
      const childAPos = result.positions.get("A")!;
      const childBPos = result.positions.get("B")!;

      // In vertical layout, y increases with depth
      expect(childAPos.y).toBeGreaterThan(rootPos.y);
      expect(childBPos.y).toBeGreaterThan(rootPos.y);

      // Siblings spread along x-axis
      expect(childAPos.x).not.toBe(childBPos.x);
    });

    it("horizontal: children are to the right of parent (x increases with depth)", () => {
      const graph = createTreeGraph();
      const options: LayoutOptions = { ...DEFAULT_OPTIONS, algorithm: "horizontal" };
      const result = computeLayout(graph, options);

      const rootPos = result.positions.get("root")!;
      const childAPos = result.positions.get("A")!;
      const childBPos = result.positions.get("B")!;

      // In horizontal layout, x increases with depth
      expect(childAPos.x).toBeGreaterThan(rootPos.x);
      expect(childBPos.x).toBeGreaterThan(rootPos.x);

      // Siblings spread along y-axis
      expect(childAPos.y).not.toBe(childBPos.y);
    });

    it("radial: children are further from center than parent", () => {
      const graph = createTreeGraph();
      const options: LayoutOptions = { ...DEFAULT_OPTIONS, algorithm: "radial" };
      const result = computeLayout(graph, options);

      const rootPos = result.positions.get("root")!;
      const childAPos = result.positions.get("A")!;

      const rootRadius = Math.sqrt(rootPos.x ** 2 + rootPos.y ** 2);
      const childRadius = Math.sqrt(childAPos.x ** 2 + childAPos.y ** 2);

      expect(childRadius).toBeGreaterThan(rootRadius);
    });
  });

  describe("Manually-positioned nodes preserved (Requirement 7.6)", () => {
    it("preserves position of manually-positioned nodes", () => {
      const graph = createTreeGraph();
      const manualPos = { x: 500, y: 300 };
      // Mark node B as manually positioned
      graph.nodes.get("B")!.position = manualPos;
      graph.nodes.get("B")!.isManuallyPositioned = true;

      const result = computeLayout(graph, DEFAULT_OPTIONS);

      const resultPos = result.positions.get("B")!;
      expect(resultPos.x).toBe(manualPos.x);
      expect(resultPos.y).toBe(manualPos.y);
    });
  });

  describe("Performance (Requirement 7.7)", () => {
    it("computes layout for 500 nodes in under 200ms", () => {
      const graph = createLargeTree(500);

      const start = performance.now();
      const result = computeLayout(graph, DEFAULT_OPTIONS);
      const elapsed = performance.now() - start;

      expect(elapsed).toBeLessThan(200);
      expect(result.positions.size).toBe(500);
    });
  });

  describe("Bounding box", () => {
    it("computes correct bounding box dimensions", () => {
      const graph = createSimpleGraph(3);
      const result = computeLayout(graph, DEFAULT_OPTIONS);

      expect(result.boundingBox.width).toBeGreaterThan(0);
      expect(result.boundingBox.height).toBeGreaterThan(0);
    });
  });
});

// ─── Assertion Helpers ───────────────────────────────────────────────────────

/**
 * Asserts that two node bounding boxes do not overlap and maintain
 * at least 20 logical units gap between their rectangles.
 *
 * The gap between two axis-aligned rectangles is defined as:
 * - If they are separated on at least one axis, the gap is
 *   max(horizontal separation, vertical separation) where separation
 *   on an axis is max(0, distance between closest edges on that axis).
 * - Two rects "touch or overlap" if separation on both axes is <= 0.
 *
 * We require that the separation on at least one axis is >= 20.
 */
function assertNoOverlap(
  posA: Position,
  posB: Position,
  options: LayoutOptions
): void {
  const { nodeWidth, nodeHeight } = options;
  const minGap = 20;

  // Separation between bounding boxes on each axis
  // (positive = gap, negative/zero = overlap on that axis)
  const xSep = Math.abs(posA.x - posB.x) - nodeWidth;
  const ySep = Math.abs(posA.y - posB.y) - nodeHeight;

  // At least one axis must have separation >= minGap
  const gapSatisfied = xSep >= minGap || ySep >= minGap;

  expect(
    gapSatisfied,
    `Nodes at (${posA.x},${posA.y}) and (${posB.x},${posB.y}) violate 20-unit gap. xSep=${xSep.toFixed(1)}, ySep=${ySep.toFixed(1)}`
  ).toBe(true);
}

/**
 * Asserts depth axis progression for horizontal and vertical layouts.
 */
function assertDepthProgression(
  graph: MindMapGraph,
  positions: Map<string, Position>,
  options: LayoutOptions
): void {
  const minDepthGap = 40;

  for (const [nodeId, node] of graph.nodes) {
    if (!node.parentId) continue;
    const parentPos = positions.get(node.parentId);
    const childPos = positions.get(nodeId);

    if (!parentPos || !childPos) continue; // collapsed nodes may be excluded

    let depthDiff: number;
    if (options.algorithm === "vertical") {
      depthDiff = childPos.y - parentPos.y;
    } else {
      depthDiff = childPos.x - parentPos.x;
    }

    expect(
      depthDiff,
      `Node ${nodeId} depth diff from parent ${node.parentId}: ${depthDiff} (expected >= ${minDepthGap})`
    ).toBeGreaterThanOrEqual(minDepthGap);
  }
}

/**
 * Asserts radial depth progression — children must be further from center.
 */
function assertRadialDepthProgression(
  graph: MindMapGraph,
  positions: Map<string, Position>
): void {
  const minDepthGap = 40;

  for (const [nodeId, node] of graph.nodes) {
    if (!node.parentId) continue;
    const parentPos = positions.get(node.parentId);
    const childPos = positions.get(nodeId);

    if (!parentPos || !childPos) continue;

    const parentRadius = Math.sqrt(parentPos.x ** 2 + parentPos.y ** 2);
    const childRadius = Math.sqrt(childPos.x ** 2 + childPos.y ** 2);

    expect(
      childRadius - parentRadius,
      `Node ${nodeId} radial depth diff from parent: ${childRadius - parentRadius} (expected >= ${minDepthGap})`
    ).toBeGreaterThanOrEqual(minDepthGap);
  }
}
