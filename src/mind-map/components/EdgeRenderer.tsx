/**
 * EdgeRenderer component for the AI Mind Map.
 *
 * Renders SVG bezier curves connecting parent nodes to their children,
 * colored to match the branch they belong to so the tree structure reads
 * clearly at a glance. Edges to collapsed descendants are automatically
 * hidden because those nodes won't have positions in the layout result.
 *
 * Validates: Requirements 13.1
 */

import React from "react";
import type { MindMapGraph, Position } from "../types";
import { getNodeColor } from "../branchColor";

export interface EdgeRendererProps {
  graph: MindMapGraph;
  positions: Map<string, Position>;
  nodeWidth: number;
  nodeHeight: number;
  colors: Map<string, string>;
}

/**
 * Renders edges between parent and child nodes as SVG bezier curves.
 * Skips edges where either endpoint doesn't have a position (collapsed descendants).
 */
export const EdgeRenderer: React.FC<EdgeRendererProps> = ({
  graph,
  positions,
  nodeWidth,
  nodeHeight,
  colors,
}) => {
  const edges: React.ReactElement[] = [];

  for (const [nodeId, node] of graph.nodes) {
    if (!node.parentId) continue;

    const parentPos = positions.get(node.parentId);
    const childPos = positions.get(nodeId);

    // Skip edges where either parent or child doesn't have a position.
    // This naturally hides edges to collapsed descendants since the layout
    // engine does not assign positions to collapsed nodes.
    if (!parentPos || !childPos) continue;

    // Parent bottom-center
    const startX = parentPos.x;
    const startY = parentPos.y + nodeHeight / 2;

    // Child top-center
    const endX = childPos.x;
    const endY = childPos.y - nodeHeight / 2;

    // Cubic bezier with control points offset vertically for a smooth curve
    const controlOffsetY = Math.max(20, (endY - startY) / 2);
    const d = `M ${startX} ${startY} C ${startX} ${startY + controlOffsetY}, ${endX} ${endY - controlOffsetY}, ${endX} ${endY}`;

    const edgeColor = getNodeColor(colors, nodeId);

    edges.push(
      <path
        key={`${node.parentId}-${nodeId}`}
        d={d}
        stroke={edgeColor}
        strokeWidth={2}
        strokeOpacity={0.55}
        fill="none"
        strokeLinecap="round"
      />
    );
  }

  return (
    <svg
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        overflow: "visible",
      }}
    >
      {edges}
    </svg>
  );
};
