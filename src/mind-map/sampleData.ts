/**
 * Sample mind map data for demos and the challenge submission.
 *
 * Builds a small but rich "Launch a SaaS Product" mind map with multiple
 * branches, a couple of AI-generated nodes, and one collapsed branch so
 * reviewers can see every feature (branches, AI badges, collapse/expand)
 * as soon as the app loads.
 */

import { v4 as uuidv4 } from "uuid";
import type { MindMapGraph, MindMapNode } from "./types";

interface NodeSpec {
  content: string;
  isAIGenerated?: boolean;
  isCollapsed?: boolean;
  children?: NodeSpec[];
}

const TREE: NodeSpec = {
  content: "Launch a SaaS Product",
  children: [
    {
      content: "Product",
      children: [
        { content: "Define MVP scope" },
        { content: "Design core UX flows" },
        { content: "Build pricing tiers", isAIGenerated: true },
      ],
    },
    {
      content: "Engineering",
      children: [
        { content: "Set up CI/CD pipeline" },
        { content: "Choose auth provider" },
        {
          content: "Database schema",
          isCollapsed: true,
          children: [
            { content: "Users table" },
            { content: "Billing table" },
            { content: "Audit log table" },
          ],
        },
      ],
    },
    {
      content: "Marketing",
      children: [
        { content: "Landing page copy" },
        { content: "Launch on Product Hunt", isAIGenerated: true },
        { content: "Email waitlist campaign" },
      ],
    },
    {
      content: "Operations",
      children: [
        { content: "Customer support workflow" },
        { content: "Legal & compliance review" },
      ],
    },
  ],
};

/**
 * Builds a fresh sample MindMapGraph. Positions are left at (0,0) —
 * the LayoutEngine computes real positions on render.
 */
export function createSampleGraph(): MindMapGraph {
  const nodes = new Map<string, MindMapNode>();
  const now = Date.now();

  function buildNode(spec: NodeSpec, parentId: string | null): string {
    const id = uuidv4();
    const childIds: string[] = [];

    const node: MindMapNode = {
      id,
      content: spec.content,
      parentId,
      childIds,
      position: { x: 0, y: 0 },
      isCollapsed: spec.isCollapsed ?? false,
      isAIGenerated: spec.isAIGenerated ?? false,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    };
    nodes.set(id, node);

    for (const childSpec of spec.children ?? []) {
      const childId = buildNode(childSpec, id);
      childIds.push(childId);
    }

    return id;
  }

  const rootId = buildNode(TREE, null);

  return {
    rootId,
    nodes,
    metadata: {
      title: "Launch a SaaS Product",
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
  };
}
