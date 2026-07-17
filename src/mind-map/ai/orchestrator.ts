/**
 * AIOrchestrator: Coordinates AI operations on the mind map graph.
 *
 * Responsibilities:
 * - Gathers context (ancestors, siblings, children) for AI requests
 * - Validates and enforces limits (depth, maxChildren, timeout)
 * - Falls back to OfflineProvider on timeout/error
 * - Never modifies graph state directly (returns suggestions only)
 * - Supports runtime provider switching via setProvider()
 */

import type {
  AIProvider,
  AISuggestion,
  AIStatus,
  ConnectionSuggestion,
  ExpandOptions,
  MindMapGraph,
  MindMapNode,
  ReorganizeResult,
  SubtreeData,
} from "../types";
import { OfflineProvider } from "./offline-provider";

// ─── Constants ───────────────────────────────────────────────────────────────

const TIMEOUT_MS = 30_000;
const MAX_EXPAND_DEPTH = 3;
const MIN_EXPAND_DEPTH = 1;
const MAX_CHILDREN = 10;
const MIN_CHILDREN = 1;
const MAX_CONNECTION_SUGGESTIONS = 10;
const MAX_REORGANIZE_MOVES = 20;
const MAX_SUMMARIZE_NODES = 200;

// ─── Types ───────────────────────────────────────────────────────────────────

export interface AIOperationResult<T> {
  data: T;
  fallbackUsed: boolean;
}

export interface AIOrchestratorInstance {
  expandNode(nodeId: string, options: ExpandOptions): Promise<AIOperationResult<AISuggestion[]>>;
  summarizeSubtree(nodeId: string): Promise<AIOperationResult<string>>;
  suggestConnections(nodeId: string): Promise<AIOperationResult<ConnectionSuggestion[]>>;
  reorganizeBranch(nodeId: string): Promise<AIOperationResult<ReorganizeResult>>;
  setProvider(provider: AIProvider): void;
  getStatus(): AIStatus;
}

// ─── Timeout Utility ─────────────────────────────────────────────────────────

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Operation timed out after ${ms}ms`));
    }, ms);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// ─── Context Gathering ───────────────────────────────────────────────────────

/**
 * Gathers context for a node: ancestors (root to parent), siblings, and children.
 * Returns an array of content strings ordered: ancestors first, then siblings, then children.
 */
export function gatherContext(nodeId: string, graph: MindMapGraph): string[] {
  const context: string[] = [];
  const node = graph.nodes.get(nodeId);
  if (!node) return context;

  // Ancestors: walk from node up to root, collect in root-first order
  const ancestors: string[] = [];
  let current: MindMapNode | undefined = node;
  while (current?.parentId) {
    current = graph.nodes.get(current.parentId);
    if (current) {
      ancestors.unshift(current.content);
    }
  }
  context.push(...ancestors);

  // Siblings: other children of the same parent
  if (node.parentId) {
    const parent = graph.nodes.get(node.parentId);
    if (parent) {
      for (const siblingId of parent.childIds) {
        if (siblingId !== nodeId) {
          const sibling = graph.nodes.get(siblingId);
          if (sibling) {
            context.push(sibling.content);
          }
        }
      }
    }
  }

  // Children: direct children of the node
  for (const childId of node.childIds) {
    const child = graph.nodes.get(childId);
    if (child) {
      context.push(child.content);
    }
  }

  return context;
}

// ─── Descendant Collection ───────────────────────────────────────────────────

/**
 * Collects up to maxNodes descendant nodes using BFS traversal.
 */
function collectDescendants(nodeId: string, graph: MindMapGraph, maxNodes: number): MindMapNode[] {
  const node = graph.nodes.get(nodeId);
  if (!node) return [];

  const descendants: MindMapNode[] = [];
  const queue: string[] = [...node.childIds];

  while (queue.length > 0 && descendants.length < maxNodes) {
    const currentId = queue.shift()!;
    const currentNode = graph.nodes.get(currentId);
    if (!currentNode) continue;

    descendants.push(currentNode);

    if (descendants.length < maxNodes) {
      queue.push(...currentNode.childIds);
    }
  }

  return descendants;
}

// ─── Orchestrator Factory ────────────────────────────────────────────────────

export function createAIOrchestrator(
  provider: AIProvider,
  graphAccessor: () => MindMapGraph
): AIOrchestratorInstance {
  let currentProvider: AIProvider = provider;
  let status: AIStatus = "idle";
  const fallbackProvider = new OfflineProvider();

  function getStatus(): AIStatus {
    return status;
  }

  function setProvider(newProvider: AIProvider): void {
    currentProvider = newProvider;
  }

  /**
   * Attempts to call a provider method. On timeout or error, falls back to OfflineProvider.
   */
  async function callWithFallback<T>(
    primaryFn: () => Promise<T>,
    fallbackFn: () => Promise<T>
  ): Promise<{ result: T; fallbackUsed: boolean }> {
    try {
      const result = await withTimeout(primaryFn(), TIMEOUT_MS);
      return { result, fallbackUsed: false };
    } catch {
      // Fallback to OfflineProvider
      const result = await fallbackFn();
      return { result, fallbackUsed: true };
    }
  }

  async function expandNode(
    nodeId: string,
    options: ExpandOptions
  ): Promise<AIOperationResult<AISuggestion[]>> {
    const graph = graphAccessor();
    const node = graph.nodes.get(nodeId);

    if (!node) {
      status = "error";
      return { data: [], fallbackUsed: false };
    }

    // Validate and clamp options
    const clampedOptions: ExpandOptions = {
      ...options,
      depth: Math.max(MIN_EXPAND_DEPTH, Math.min(MAX_EXPAND_DEPTH, options.depth)),
      maxChildren: Math.max(MIN_CHILDREN, Math.min(MAX_CHILDREN, options.maxChildren)),
    };

    status = "loading";

    const context = gatherContext(nodeId, graph);
    const providerAtCallTime = currentProvider;

    try {
      const { result, fallbackUsed } = await callWithFallback(
        () => providerAtCallTime.generateChildren(node.content, context, clampedOptions),
        () => fallbackProvider.generateChildren(node.content, context, clampedOptions)
      );

      if (fallbackUsed) {
        status = "error";
      } else {
        status = "idle";
      }

      // Enforce maxChildren limit on returned results
      const limited = result.slice(0, clampedOptions.maxChildren);
      return { data: limited, fallbackUsed };
    } catch {
      status = "error";
      return { data: [], fallbackUsed: false };
    }
  }

  async function summarizeSubtree(nodeId: string): Promise<AIOperationResult<string>> {
    const graph = graphAccessor();
    const node = graph.nodes.get(nodeId);

    if (!node) {
      status = "error";
      return { data: "", fallbackUsed: false };
    }

    // Reject if node has no descendants
    if (node.childIds.length === 0) {
      status = "error";
      throw new Error("Summarization requires at least one descendant node");
    }

    status = "loading";

    // Collect up to 200 descendant nodes
    const descendants = collectDescendants(nodeId, graph, MAX_SUMMARIZE_NODES);
    const contents = descendants.map((d) => d.content);

    const providerAtCallTime = currentProvider;

    try {
      const { result, fallbackUsed } = await callWithFallback(
        () => providerAtCallTime.summarize(contents),
        () => fallbackProvider.summarize(contents)
      );

      if (fallbackUsed) {
        status = "error";
      } else {
        status = "idle";
      }

      // Truncate to 2000 chars max
      const truncated = result.length > 2000 ? result.slice(0, 2000) : result;
      return { data: truncated, fallbackUsed };
    } catch {
      status = "error";
      return { data: "", fallbackUsed: false };
    }
  }

  async function suggestConnections(
    nodeId: string
  ): Promise<AIOperationResult<ConnectionSuggestion[]>> {
    const graph = graphAccessor();
    const node = graph.nodes.get(nodeId);

    if (!node) {
      status = "error";
      return { data: [], fallbackUsed: false };
    }

    status = "loading";

    // Gather siblings content
    const siblings: string[] = [];
    if (node.parentId) {
      const parent = graph.nodes.get(node.parentId);
      if (parent) {
        for (const siblingId of parent.childIds) {
          if (siblingId !== nodeId) {
            const sibling = graph.nodes.get(siblingId);
            if (sibling) {
              siblings.push(sibling.content);
            }
          }
        }
      }
    }

    const providerAtCallTime = currentProvider;

    try {
      const { result, fallbackUsed } = await callWithFallback(
        () => providerAtCallTime.suggestConnections(node.content, siblings),
        () => fallbackProvider.suggestConnections(node.content, siblings)
      );

      if (fallbackUsed) {
        status = "error";
      } else {
        status = "idle";
      }

      // Enforce max 10 suggestions
      const limited = result.slice(0, MAX_CONNECTION_SUGGESTIONS);
      return { data: limited, fallbackUsed };
    } catch {
      status = "error";
      return { data: [], fallbackUsed: false };
    }
  }

  async function reorganizeBranch(
    nodeId: string
  ): Promise<AIOperationResult<ReorganizeResult>> {
    const graph = graphAccessor();
    const node = graph.nodes.get(nodeId);

    if (!node) {
      status = "error";
      return {
        data: { moves: [], reasoning: "Node not found" },
        fallbackUsed: false,
      };
    }

    status = "loading";

    // Build subtree data
    const descendants = collectDescendants(nodeId, graph, MAX_SUMMARIZE_NODES);
    const subtreeData: SubtreeData = {
      rootNode: node,
      descendants,
    };

    const providerAtCallTime = currentProvider;

    try {
      const { result, fallbackUsed } = await callWithFallback(
        () => providerAtCallTime.reorganize(subtreeData),
        () => fallbackProvider.reorganize(subtreeData)
      );

      if (fallbackUsed) {
        status = "error";
      } else {
        status = "idle";
      }

      // Enforce max 20 moves
      const limitedResult: ReorganizeResult = {
        ...result,
        moves: result.moves.slice(0, MAX_REORGANIZE_MOVES),
      };

      return { data: limitedResult, fallbackUsed };
    } catch {
      status = "error";
      return {
        data: { moves: [], reasoning: "Reorganization failed" },
        fallbackUsed: false,
      };
    }
  }

  return {
    expandNode,
    summarizeSubtree,
    suggestConnections,
    reorganizeBranch,
    setProvider,
    getStatus,
  };
}
