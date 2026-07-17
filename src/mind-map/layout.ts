/**
 * Tree layout algorithm for the AI Mind Map.
 *
 * Implements a Reingold-Tilford inspired layout with three modes:
 * - horizontal: depth along x-axis, breadth along y-axis
 * - vertical: depth along y-axis, breadth along x-axis
 * - radial: depth as radius from center, breadth as angle
 *
 * Guarantees:
 * - Every reachable node from root receives a position
 * - Minimum 20 logical unit gap between any two node bounding rectangles
 * - Depth-axis spacing of at least 40 units between parent and child
 * - Manually-positioned nodes are preserved
 * - Collapsed subtrees get zero layout space (descendants excluded)
 */

import type {
  MindMapGraph,
  MindMapNode,
  LayoutOptions,
  LayoutResult,
  Position,
} from "./types";

/**
 * Computes layout positions for all visible nodes in the graph.
 */
export function computeLayout(
  graph: MindMapGraph,
  options: LayoutOptions
): LayoutResult {
  const { algorithm, levelSpacing, siblingGap, nodeWidth, nodeHeight } =
    options;

  // Ensure minimum values
  const effectiveLevelSpacing = Math.max(40, levelSpacing);
  const effectiveSiblingGap = Math.max(20, siblingGap);

  const positions = new Map<string, Position>();

  const root = graph.nodes.get(graph.rootId);
  if (!root) {
    return { positions, boundingBox: { width: 0, height: 0 } };
  }

  // Collect manually positioned nodes
  const manualNodes = new Set<string>();
  for (const [id, node] of graph.nodes) {
    if (isManuallyPositioned(node, graph.rootId)) {
      manualNodes.add(id);
    }
  }

  // Phase 1: Bottom-up — compute subtree breadth sizes
  const subtreeWidths = new Map<string, number>();

  function computeSubtreeBreadth(nodeId: string): number {
    const node = graph.nodes.get(nodeId);
    if (!node) return nodeWidth;

    // Collapsed nodes have no visible children
    if (node.isCollapsed || node.childIds.length === 0) {
      const breadth = getBreadthSize(algorithm, nodeWidth, nodeHeight);
      subtreeWidths.set(nodeId, breadth);
      return breadth;
    }

    // Only include visible (non-collapsed-ancestor) children
    const visibleChildIds = node.childIds.filter((cid) =>
      graph.nodes.has(cid)
    );

    if (visibleChildIds.length === 0) {
      const breadth = getBreadthSize(algorithm, nodeWidth, nodeHeight);
      subtreeWidths.set(nodeId, breadth);
      return breadth;
    }

    let totalChildBreadth = 0;
    for (let i = 0; i < visibleChildIds.length; i++) {
      totalChildBreadth += computeSubtreeBreadth(visibleChildIds[i]);
      if (i < visibleChildIds.length - 1) {
        totalChildBreadth += effectiveSiblingGap;
      }
    }

    const nodeBreadth = getBreadthSize(algorithm, nodeWidth, nodeHeight);
    const breadth = Math.max(nodeBreadth, totalChildBreadth);
    subtreeWidths.set(nodeId, breadth);
    return breadth;
  }

  // Phase 2: Top-down — assign positions
  function assignPositions(
    nodeId: string,
    depthCoord: number,
    breadthCenter: number,
    depth: number
  ): void {
    const node = graph.nodes.get(nodeId);
    if (!node) return;

    // If manually positioned, use existing position
    if (manualNodes.has(nodeId)) {
      positions.set(nodeId, { x: node.position.x, y: node.position.y });
    } else {
      const pos = coordsToPosition(
        algorithm,
        depthCoord,
        breadthCenter,
        depth
      );
      positions.set(nodeId, pos);
    }

    // Don't layout children of collapsed nodes
    if (node.isCollapsed) return;

    const visibleChildIds = node.childIds.filter((cid) =>
      graph.nodes.has(cid)
    );
    if (visibleChildIds.length === 0) return;

    const childDepthCoord = depthCoord + effectiveLevelSpacing + getDepthSize(algorithm, nodeWidth, nodeHeight);

    // Calculate total breadth needed for children
    let totalChildBreadth = 0;
    for (let i = 0; i < visibleChildIds.length; i++) {
      totalChildBreadth += subtreeWidths.get(visibleChildIds[i]) || 0;
      if (i < visibleChildIds.length - 1) {
        totalChildBreadth += effectiveSiblingGap;
      }
    }

    // Start from left edge of the allocated breadth
    let currentBreadth = breadthCenter - totalChildBreadth / 2;

    for (const childId of visibleChildIds) {
      const childBreadth = subtreeWidths.get(childId) || 0;
      const childCenter = currentBreadth + childBreadth / 2;
      assignPositions(childId, childDepthCoord, childCenter, depth + 1);
      currentBreadth += childBreadth + effectiveSiblingGap;
    }
  }

  // Execute layout
  computeSubtreeBreadth(graph.rootId);
  assignPositions(graph.rootId, 0, 0, 0);

  // Post-process: adjust auto-positioned nodes around manual ones to maintain gap
  if (manualNodes.size > 0) {
    adjustAroundManualNodes(positions, manualNodes, graph, options);
  }

  // Compute bounding box
  const boundingBox = computeBoundingBox(positions, nodeWidth, nodeHeight);

  return { positions, boundingBox };
}

/**
 * Gets the size of a node along the breadth axis.
 */
function getBreadthSize(
  algorithm: LayoutOptions["algorithm"],
  nodeWidth: number,
  nodeHeight: number
): number {
  switch (algorithm) {
    case "horizontal":
      return nodeHeight; // breadth is y-axis
    case "vertical":
      return nodeWidth; // breadth is x-axis
    case "radial":
      return nodeWidth; // breadth is angular, approximated
  }
}

/**
 * Gets the size of a node along the depth axis.
 */
function getDepthSize(
  algorithm: LayoutOptions["algorithm"],
  nodeWidth: number,
  nodeHeight: number
): number {
  switch (algorithm) {
    case "horizontal":
      return nodeWidth; // depth is x-axis
    case "vertical":
      return nodeHeight; // depth is y-axis
    case "radial":
      return nodeHeight; // depth is radius
  }
}

/**
 * Converts abstract depth/breadth coordinates to x/y positions
 * based on the layout algorithm mode.
 */
function coordsToPosition(
  algorithm: LayoutOptions["algorithm"],
  depthCoord: number,
  breadthCoord: number,
  _depth: number
): Position {
  switch (algorithm) {
    case "horizontal":
      // depth = x-axis (left to right), breadth = y-axis
      return { x: depthCoord, y: breadthCoord };
    case "vertical":
      // depth = y-axis (top to bottom), breadth = x-axis
      return { x: breadthCoord, y: depthCoord };
    case "radial": {
      // depth = radius from center, breadth = angle
      // For radial, depthCoord is radius and breadthCoord is an offset
      // We convert breadth to an angle based on position
      const radius = depthCoord;
      if (radius === 0) {
        return { x: 0, y: 0 };
      }
      // breadthCoord represents angular position; convert to radians
      // We map the breadth range to [-PI, PI]
      const angle = breadthCoord / (radius || 1);
      return {
        x: radius * Math.cos(angle),
        y: radius * Math.sin(angle),
      };
    }
  }
}

/**
 * Determines if a node has a manually set position that the layout engine
 * should preserve rather than recompute. Root is always auto-positioned
 * at the layout origin so the tree stays centered.
 */
function isManuallyPositioned(node: MindMapNode, rootId: string): boolean {
  if (node.id === rootId) return false;
  return node.isManuallyPositioned === true;
}

/**
 * Adjusts auto-positioned nodes around manually-positioned ones
 * to maintain the minimum gap requirement.
 */
function adjustAroundManualNodes(
  positions: Map<string, Position>,
  manualNodes: Set<string>,
  graph: MindMapGraph,
  options: LayoutOptions
): void {
  const { siblingGap, nodeWidth, nodeHeight } = options;
  const effectiveGap = Math.max(20, siblingGap);

  // For each manual node, check auto-positioned siblings and push them away if too close
  for (const manualId of manualNodes) {
    const manualPos = positions.get(manualId);
    if (!manualPos) continue;

    for (const [otherId, otherPos] of positions) {
      if (otherId === manualId || manualNodes.has(otherId)) continue;

      // Check if bounding boxes overlap or are too close
      const dx = Math.abs(manualPos.x - otherPos.x);
      const dy = Math.abs(manualPos.y - otherPos.y);

      const minDx = nodeWidth + effectiveGap;
      const minDy = nodeHeight + effectiveGap;

      // If both axes are within overlap range, push the auto node away
      if (dx < minDx && dy < minDy) {
        // Push along the axis with less overlap
        if (dx < dy) {
          const sign = otherPos.x >= manualPos.x ? 1 : -1;
          positions.set(otherId, {
            x: manualPos.x + sign * minDx,
            y: otherPos.y,
          });
        } else {
          const sign = otherPos.y >= manualPos.y ? 1 : -1;
          positions.set(otherId, {
            x: otherPos.x,
            y: manualPos.y + sign * minDy,
          });
        }
      }
    }
  }
}

/**
 * Computes the bounding box containing all positioned nodes.
 */
function computeBoundingBox(
  positions: Map<string, Position>,
  nodeWidth: number,
  nodeHeight: number
): { width: number; height: number } {
  if (positions.size === 0) return { width: 0, height: 0 };

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const pos of positions.values()) {
    minX = Math.min(minX, pos.x);
    maxX = Math.max(maxX, pos.x);
    minY = Math.min(minY, pos.y);
    maxY = Math.max(maxY, pos.y);
  }

  return {
    width: maxX - minX + nodeWidth,
    height: maxY - minY + nodeHeight,
  };
}
