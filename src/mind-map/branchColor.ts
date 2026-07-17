/**
 * Computes a color per node based on which top-level branch it belongs to.
 * This gives the mind map visual "zones" so users can tell branches apart
 * at a glance, without requiring the user to manually set colors.
 */

import type { MindMapGraph } from "./types";

/** Palette assigned to each direct child of the root, in order. */
const BRANCH_PALETTE = [
  "#2563EB", // blue
  "#059669", // emerald
  "#D97706", // amber
  "#7C3AED", // violet
  "#DB2777", // pink
  "#0891B2", // cyan
  "#65A30D", // lime
  "#EA580C", // orange
];

/** Color used for the root node itself. */
export const ROOT_COLOR = "#111827";

/** Fallback color for nodes that can't be traced to a branch (shouldn't happen in a valid tree). */
const DEFAULT_COLOR = "#6B7280";

/**
 * Walks the graph from root and assigns each descendant the color of the
 * top-level branch it belongs to. Root itself maps to ROOT_COLOR.
 */
export function computeBranchColors(graph: MindMapGraph): Map<string, string> {
  const colors = new Map<string, string>();
  const root = graph.nodes.get(graph.rootId);
  if (!root) return colors;

  colors.set(root.id, ROOT_COLOR);

  root.childIds.forEach((branchRootId, index) => {
    const color = BRANCH_PALETTE[index % BRANCH_PALETTE.length];
    const queue: string[] = [branchRootId];
    while (queue.length > 0) {
      const currentId = queue.shift()!;
      colors.set(currentId, color);
      const current = graph.nodes.get(currentId);
      if (current) {
        queue.push(...current.childIds);
      }
    }
  });

  return colors;
}

export function getNodeColor(colors: Map<string, string>, nodeId: string): string {
  return colors.get(nodeId) ?? DEFAULT_COLOR;
}
