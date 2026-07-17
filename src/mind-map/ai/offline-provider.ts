/**
 * OfflineProvider: A rule-based AIProvider implementation that works without
 * network access. Uses keyword extraction, word splitting, and content analysis
 * heuristics to generate suggestions, summaries, connections, and reorganization moves.
 *
 * Guarantees:
 * - Returns results within 100ms
 * - Never throws for valid inputs
 * - No network access required
 */
import { v4 as uuidv4 } from "uuid";
import type {
  AIProvider,
  AISuggestion,
  ExpandOptions,
  ConnectionSuggestion,
  ReorganizeResult,
  SubtreeData,
} from "./provider";

/**
 * Extract meaningful keywords from text by splitting on whitespace and
 * filtering out short/common words.
 */
function extractKeywords(text: string): string[] {
  const stopWords = new Set([
    "the", "a", "an", "is", "are", "was", "were", "be", "been", "being",
    "have", "has", "had", "do", "does", "did", "will", "would", "could",
    "should", "may", "might", "shall", "can", "need", "dare", "ought",
    "used", "to", "of", "in", "for", "on", "with", "at", "by", "from",
    "as", "into", "through", "during", "before", "after", "above", "below",
    "between", "out", "off", "over", "under", "again", "further", "then",
    "once", "and", "but", "or", "nor", "not", "so", "yet", "both", "either",
    "neither", "each", "every", "all", "any", "few", "more", "most", "other",
    "some", "such", "no", "only", "own", "same", "than", "too", "very",
    "just", "because", "if", "when", "where", "how", "what", "which", "who",
    "this", "that", "these", "those", "it", "its", "i", "me", "my", "we",
    "our", "you", "your", "he", "him", "his", "she", "her", "they", "them",
  ]);

  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2 && !stopWords.has(word));
}

/**
 * Generate a deterministic confidence score based on content characteristics.
 */
function computeConfidence(content: string, index: number, total: number): number {
  // Base confidence decreases with position (first suggestions are more confident)
  const positionFactor = 1 - (index / (total + 1)) * 0.3;
  // Longer content gets slightly higher confidence
  const lengthFactor = Math.min(content.length / 50, 1) * 0.1;
  const base = 0.6 + lengthFactor;
  return Math.min(0.9, base * positionFactor);
}

/** Templates for brainstorm-style suggestions. */
const BRAINSTORM_PREFIXES = [
  "Explore: ",
  "What about: ",
  "Consider: ",
  "Idea: ",
  "Possibility: ",
];

/** Templates for structured-style suggestions. */
const STRUCTURED_CATEGORIES = [
  "Definition of ",
  "Benefits of ",
  "Challenges of ",
  "Examples of ",
  "Applications of ",
  "History of ",
  "Future of ",
  "Types of ",
  "Components of ",
  "Related to ",
];

/** Templates for creative-style suggestions. */
const CREATIVE_PREFIXES = [
  "Metaphor: ",
  "Opposite of: ",
  "Combine with: ",
  "Reimagine: ",
  "Analogy: ",
  "What if: ",
  "Unconventional: ",
];

export class OfflineProvider implements AIProvider {
  /**
   * Generate child node suggestions based on the content and context.
   * Uses word-based heuristics and respects style/maxChildren/depth options.
   */
  async generateChildren(
    content: string,
    context: string[],
    options: ExpandOptions
  ): Promise<AISuggestion[]> {
    const maxChildren = Math.max(1, Math.min(options.maxChildren, 10));
    const keywords = extractKeywords(content);
    const contextKeywords = context.flatMap(extractKeywords);
    const allKeywords = [...new Set([...keywords, ...contextKeywords])];

    const suggestions: AISuggestion[] = [];

    if (options.style === "brainstorm") {
      // Generate creative variations using keywords
      for (let i = 0; i < maxChildren && i < allKeywords.length; i++) {
        const prefix = BRAINSTORM_PREFIXES[i % BRAINSTORM_PREFIXES.length];
        const keyword = allKeywords[i];
        const suggestionContent = `${prefix}${keyword}`;
        suggestions.push({
          id: uuidv4(),
          content: suggestionContent,
          confidence: computeConfidence(suggestionContent, i, maxChildren),
          reasoning: `Brainstorm expansion from keyword "${keyword}"`,
        });
      }
    } else if (options.style === "structured") {
      // Generate categorical breakdowns
      for (let i = 0; i < maxChildren && i < STRUCTURED_CATEGORIES.length; i++) {
        const category = STRUCTURED_CATEGORIES[i % STRUCTURED_CATEGORIES.length];
        const topic = keywords.length > 0 ? keywords[0] : content.slice(0, 20).trim();
        const suggestionContent = `${category}${topic}`;
        suggestions.push({
          id: uuidv4(),
          content: suggestionContent,
          confidence: computeConfidence(suggestionContent, i, maxChildren),
          reasoning: `Structured breakdown: ${category.trim()}`,
        });
      }
    } else {
      // "creative" style - lateral thinking suggestions
      for (let i = 0; i < maxChildren && i < allKeywords.length; i++) {
        const prefix = CREATIVE_PREFIXES[i % CREATIVE_PREFIXES.length];
        const keyword = allKeywords[i];
        const suggestionContent = `${prefix}${keyword}`;
        suggestions.push({
          id: uuidv4(),
          content: suggestionContent,
          confidence: computeConfidence(suggestionContent, i, maxChildren),
          reasoning: `Creative lateral thinking from "${keyword}"`,
        });
      }
    }

    // If we didn't generate enough from keywords, fill with generic suggestions
    while (suggestions.length < maxChildren) {
      const idx = suggestions.length;
      const genericContent = `Subtopic ${idx + 1} of "${content.slice(0, 30).trim()}"`;
      suggestions.push({
        id: uuidv4(),
        content: genericContent,
        confidence: computeConfidence(genericContent, idx, maxChildren),
        reasoning: "Generated as additional subtopic",
      });
    }

    return suggestions.slice(0, maxChildren);
  }

  /**
   * Summarize multiple content strings by extracting key phrases and
   * combining them into a coherent summary. Truncates to 2000 chars max.
   */
  async summarize(contents: string[]): Promise<string> {
    if (contents.length === 0) {
      return "";
    }

    // Gather all unique keywords across contents
    const allKeywords: string[] = [];
    const seenKeywords = new Set<string>();

    for (const content of contents) {
      const keywords = extractKeywords(content);
      for (const kw of keywords) {
        if (!seenKeywords.has(kw)) {
          seenKeywords.add(kw);
          allKeywords.push(kw);
        }
      }
    }

    // Build summary: combine node contents with key themes
    const contentSummary = contents
      .map((c) => c.trim())
      .filter((c) => c.length > 0)
      .join(", ");

    let summary: string;
    if (allKeywords.length > 0) {
      const keyThemes = allKeywords.slice(0, 10).join(", ");
      summary = `Summary of ${contents.length} items. Key themes: ${keyThemes}. Content: ${contentSummary}`;
    } else {
      summary = `Summary of ${contents.length} items. Content: ${contentSummary}`;
    }

    // Truncate to 2000 chars max
    if (summary.length > 2000) {
      summary = summary.slice(0, 1997) + "...";
    }

    return summary;
  }

  /**
   * Suggest connections between a node and its siblings based on
   * shared keyword overlap. Returns at most 10 suggestions.
   */
  async suggestConnections(
    node: string,
    siblings: string[]
  ): Promise<ConnectionSuggestion[]> {
    const nodeKeywords = new Set(extractKeywords(node));
    const suggestions: ConnectionSuggestion[] = [];

    for (let i = 0; i < siblings.length && suggestions.length < 10; i++) {
      const siblingKeywords = extractKeywords(siblings[i]);
      const sharedKeywords = siblingKeywords.filter((kw) => nodeKeywords.has(kw));

      if (sharedKeywords.length > 0) {
        // Confidence based on keyword overlap ratio
        const overlapRatio = sharedKeywords.length / Math.max(nodeKeywords.size, 1);
        const confidence = Math.min(0.9, 0.4 + overlapRatio * 0.5);

        suggestions.push({
          sourceId: `source-${i}`,
          targetId: `target-${i}`,
          label: `Shared: ${sharedKeywords.slice(0, 3).join(", ")}`,
          confidence,
        });
      }
    }

    // If no keyword-based connections found, suggest based on proximity
    if (suggestions.length === 0 && siblings.length > 0) {
      suggestions.push({
        sourceId: "source-0",
        targetId: "target-0",
        label: "Related topic",
        confidence: 0.4,
      });
    }

    return suggestions.slice(0, 10);
  }

  /**
   * Analyze a subtree and suggest reorganization moves based on
   * content similarity. Groups related items together.
   * Returns at most 20 moves.
   */
  async reorganize(subtree: SubtreeData): Promise<ReorganizeResult> {
    const { rootNode, descendants } = subtree;
    const moves: Array<{ nodeId: string; newParentId: string; reasoning?: string }> = [];

    if (descendants.length < 2) {
      return {
        moves: [],
        reasoning: "Subtree is too small to reorganize.",
      };
    }

    // Build keyword profiles for each descendant
    const profiles = descendants.map((node) => ({
      node,
      keywords: new Set(extractKeywords(node.content)),
    }));

    // Find nodes that share keywords and suggest grouping them
    const visited = new Set<string>();

    for (let i = 0; i < profiles.length && moves.length < 20; i++) {
      if (visited.has(profiles[i].node.id)) continue;

      for (let j = i + 1; j < profiles.length && moves.length < 20; j++) {
        if (visited.has(profiles[j].node.id)) continue;

        const shared = [...profiles[i].keywords].filter((kw) =>
          profiles[j].keywords.has(kw)
        );

        if (shared.length >= 2) {
          // Suggest moving the second node under the first (grouping related items)
          // Only if they don't already share the same parent
          if (profiles[j].node.parentId !== profiles[i].node.id) {
            moves.push({
              nodeId: profiles[j].node.id,
              newParentId: profiles[i].node.id,
              reasoning: `Group under "${profiles[i].node.content.slice(0, 30)}" due to shared keywords: ${shared.slice(0, 3).join(", ")}`,
            });
            visited.add(profiles[j].node.id);
          }
        }
      }
    }

    return {
      moves: moves.slice(0, 20),
      reasoning:
        moves.length > 0
          ? `Found ${moves.length} potential groupings based on content similarity.`
          : "No clear reorganization opportunities found based on content analysis.",
    };
  }
}
