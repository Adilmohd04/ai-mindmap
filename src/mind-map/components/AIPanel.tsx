import React, { useState } from "react";
import type {
  MindMapNode,
  AIStatus,
  ExpandOptions,
  AISuggestion,
  ConnectionSuggestion,
  ReorganizeResult,
} from "../types";

// ─── Props ───────────────────────────────────────────────────────────────────

export interface AIPanelProps {
  selectedNode: MindMapNode | null;
  aiStatus: AIStatus;
  onExpand: (nodeId: string, options: ExpandOptions) => void;
  onSummarize: (nodeId: string) => void;
  onSuggestConnections: (nodeId: string) => void;
  onReorganize: (nodeId: string) => void;
  onApproveExpansion: (suggestions: AISuggestion[]) => void;
  onApproveConnection: (connection: ConnectionSuggestion) => void;
  onApproveReorganization: (
    moves: Array<{ nodeId: string; newParentId: string }>
  ) => void;
  expansionSuggestions?: AISuggestion[];
  summary?: string;
  connectionSuggestions?: ConnectionSuggestion[];
  reorganizationResult?: ReorganizeResult;
  error?: string;
}

// ─── Component ───────────────────────────────────────────────────────────────

/**
 * AIPanel is a sidebar component that provides AI-powered actions for
 * the currently selected mind map node: expand, summarize, suggest
 * connections, and reorganize.
 */
export function AIPanel({
  selectedNode,
  aiStatus,
  onExpand,
  onSummarize,
  onSuggestConnections,
  onReorganize,
  onApproveExpansion,
  onApproveConnection,
  onApproveReorganization,
  expansionSuggestions,
  summary,
  connectionSuggestions,
  reorganizationResult,
  error,
}: AIPanelProps): React.JSX.Element {
  // Expand options local state
  const [depth, setDepth] = useState(1);
  const [maxChildren, setMaxChildren] = useState(5);
  const [style, setStyle] = useState<ExpandOptions["style"]>("brainstorm");

  // Track individually approved/rejected suggestions
  const [approvedSuggestions, setApprovedSuggestions] = useState<Set<string>>(
    new Set()
  );
  const [rejectedSuggestions, setRejectedSuggestions] = useState<Set<string>>(
    new Set()
  );

  // Track approved/rejected reorganization moves
  const [approvedMoves, setApprovedMoves] = useState<Set<number>>(new Set());
  const [rejectedMoves, setRejectedMoves] = useState<Set<number>>(new Set());

  const isDisabled = !selectedNode;
  const isLoading = aiStatus === "loading" || aiStatus === "streaming";

  // ─── Handlers ────────────────────────────────────────────────────────────

  function handleExpand() {
    if (!selectedNode) return;
    onExpand(selectedNode.id, { depth, maxChildren, style });
  }

  function handleSummarize() {
    if (!selectedNode) return;
    onSummarize(selectedNode.id);
  }

  function handleSuggestConnections() {
    if (!selectedNode) return;
    onSuggestConnections(selectedNode.id);
  }

  function handleReorganize() {
    if (!selectedNode) return;
    onReorganize(selectedNode.id);
  }

  function handleApproveSuggestion(suggestion: AISuggestion) {
    setApprovedSuggestions((prev) => new Set([...prev, suggestion.id]));
    setRejectedSuggestions((prev) => {
      const next = new Set(prev);
      next.delete(suggestion.id);
      return next;
    });
  }

  function handleRejectSuggestion(suggestion: AISuggestion) {
    setRejectedSuggestions((prev) => new Set([...prev, suggestion.id]));
    setApprovedSuggestions((prev) => {
      const next = new Set(prev);
      next.delete(suggestion.id);
      return next;
    });
  }

  function handleApproveAllSuggestions() {
    if (!expansionSuggestions) return;
    const approved = expansionSuggestions.filter(
      (s) => !rejectedSuggestions.has(s.id)
    );
    onApproveExpansion(approved);
    setApprovedSuggestions(new Set());
    setRejectedSuggestions(new Set());
  }

  function handleApproveMove(index: number) {
    setApprovedMoves((prev) => new Set([...prev, index]));
    setRejectedMoves((prev) => {
      const next = new Set(prev);
      next.delete(index);
      return next;
    });
  }

  function handleRejectMove(index: number) {
    setRejectedMoves((prev) => new Set([...prev, index]));
    setApprovedMoves((prev) => {
      const next = new Set(prev);
      next.delete(index);
      return next;
    });
  }

  function handleApproveAllMoves() {
    if (!reorganizationResult) return;
    const moves = reorganizationResult.moves
      .filter((_, i) => !rejectedMoves.has(i))
      .map(({ nodeId, newParentId }) => ({ nodeId, newParentId }));
    onApproveReorganization(moves);
    setApprovedMoves(new Set());
    setRejectedMoves(new Set());
  }

  // ─── Render ──────────────────────────────────────────────────────────────

  return (
    <aside className="w-80 border-l border-gray-200 bg-white flex flex-col h-full overflow-y-auto">
      {/* Header */}
      <div className="p-4 border-b border-gray-200">
        <h2 className="text-lg font-semibold text-gray-800">AI Actions</h2>
        {selectedNode && (
          <p className="text-sm text-gray-500 mt-1 truncate">
            Selected: {selectedNode.content}
          </p>
        )}
        {!selectedNode && (
          <p className="text-sm text-gray-400 mt-1">
            Select a node to use AI actions
          </p>
        )}
      </div>

      {/* Error Banner */}
      {(aiStatus === "error" || error) && (
        <div className="mx-4 mt-3 p-3 bg-red-50 border border-red-200 rounded-md">
          <p className="text-sm text-red-700">
            {error || "An error occurred during the AI operation."}
          </p>
        </div>
      )}

      {/* Loading Indicator */}
      {isLoading && (
        <div className="mx-4 mt-3 flex items-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-md">
          <svg
            className="animate-spin h-4 w-4 text-blue-600"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
          <span className="text-sm text-blue-700">Processing…</span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="p-4 border-b border-gray-200">
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={handleExpand}
            disabled={isDisabled || isLoading}
            className="px-3 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Expand
          </button>
          <button
            onClick={handleSummarize}
            disabled={isDisabled || isLoading}
            className="px-3 py-2 text-sm font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Summarize
          </button>
          <button
            onClick={handleSuggestConnections}
            disabled={isDisabled || isLoading}
            className="px-3 py-2 text-sm font-medium rounded-md bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Connections
          </button>
          <button
            onClick={handleReorganize}
            disabled={isDisabled || isLoading}
            className="px-3 py-2 text-sm font-medium rounded-md bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Reorganize
          </button>
        </div>
      </div>

      {/* Expand Options */}
      <div className="p-4 border-b border-gray-200">
        <h3 className="text-sm font-medium text-gray-700 mb-3">
          Expansion Options
        </h3>

        {/* Depth slider */}
        <div className="mb-3">
          <label className="flex items-center justify-between text-xs text-gray-600 mb-1">
            <span>Depth</span>
            <span className="font-mono">{depth}</span>
          </label>
          <input
            type="range"
            min={1}
            max={3}
            value={depth}
            onChange={(e) => setDepth(Number(e.target.value))}
            className="w-full h-2 bg-gray-200 rounded-lg cursor-pointer"
          />
        </div>

        {/* Max children slider */}
        <div className="mb-3">
          <label className="flex items-center justify-between text-xs text-gray-600 mb-1">
            <span>Max Children</span>
            <span className="font-mono">{maxChildren}</span>
          </label>
          <input
            type="range"
            min={1}
            max={10}
            value={maxChildren}
            onChange={(e) => setMaxChildren(Number(e.target.value))}
            className="w-full h-2 bg-gray-200 rounded-lg cursor-pointer"
          />
        </div>

        {/* Style select */}
        <div>
          <label className="block text-xs text-gray-600 mb-1">Style</label>
          <select
            value={style}
            onChange={(e) =>
              setStyle(e.target.value as ExpandOptions["style"])
            }
            className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-md bg-white"
          >
            <option value="brainstorm">Brainstorm</option>
            <option value="structured">Structured</option>
            <option value="creative">Creative</option>
          </select>
        </div>
      </div>

      {/* Expansion Suggestions */}
      {expansionSuggestions && expansionSuggestions.length > 0 && (
        <div className="p-4 border-b border-gray-200">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-gray-700">
              Expansion Suggestions
            </h3>
            <button
              onClick={handleApproveAllSuggestions}
              className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded hover:bg-green-200"
            >
              Approve All
            </button>
          </div>
          <ul className="space-y-2">
            {expansionSuggestions.map((suggestion) => {
              const isApproved = approvedSuggestions.has(suggestion.id);
              const isRejected = rejectedSuggestions.has(suggestion.id);
              return (
                <li
                  key={suggestion.id}
                  className={`p-2 rounded-md border text-sm ${
                    isApproved
                      ? "border-green-300 bg-green-50"
                      : isRejected
                        ? "border-red-300 bg-red-50 opacity-60"
                        : "border-gray-200 bg-gray-50"
                  }`}
                >
                  <p className="text-gray-800">{suggestion.content}</p>
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-xs text-gray-500">
                      Confidence: {Math.round(suggestion.confidence * 100)}%
                    </span>
                    <div className="flex gap-1">
                      <button
                        onClick={() => handleApproveSuggestion(suggestion)}
                        disabled={isApproved}
                        className="text-xs px-2 py-0.5 rounded bg-green-100 text-green-700 hover:bg-green-200 disabled:opacity-50"
                      >
                        ✓
                      </button>
                      <button
                        onClick={() => handleRejectSuggestion(suggestion)}
                        disabled={isRejected}
                        className="text-xs px-2 py-0.5 rounded bg-red-100 text-red-700 hover:bg-red-200 disabled:opacity-50"
                      >
                        ✗
                      </button>
                    </div>
                  </div>
                  {suggestion.reasoning && (
                    <p className="text-xs text-gray-400 mt-1 italic">
                      {suggestion.reasoning}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Summary Display */}
      {summary && (
        <div className="p-4 border-b border-gray-200">
          <h3 className="text-sm font-medium text-gray-700 mb-2">Summary</h3>
          <div className="p-3 bg-gray-50 border border-gray-200 rounded-md">
            <p className="text-sm text-gray-700 whitespace-pre-wrap">
              {summary.length > 2000 ? summary.slice(0, 2000) + "…" : summary}
            </p>
            {summary.length > 2000 && (
              <p className="text-xs text-gray-400 mt-1">
                Truncated to 2000 characters
              </p>
            )}
          </div>
        </div>
      )}

      {/* Connection Suggestions */}
      {connectionSuggestions && connectionSuggestions.length > 0 && (
        <div className="p-4 border-b border-gray-200">
          <h3 className="text-sm font-medium text-gray-700 mb-3">
            Connection Suggestions
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left py-1 px-1 text-gray-500 font-medium">
                    Source
                  </th>
                  <th className="text-left py-1 px-1 text-gray-500 font-medium">
                    Target
                  </th>
                  <th className="text-left py-1 px-1 text-gray-500 font-medium">
                    Label
                  </th>
                  <th className="text-right py-1 px-1 text-gray-500 font-medium">
                    Conf.
                  </th>
                  <th className="py-1 px-1" />
                </tr>
              </thead>
              <tbody>
                {connectionSuggestions.map((conn, i) => (
                  <tr key={i} className="border-b border-gray-100">
                    <td className="py-1.5 px-1 text-gray-700 truncate max-w-[60px]">
                      {conn.sourceId}
                    </td>
                    <td className="py-1.5 px-1 text-gray-700 truncate max-w-[60px]">
                      {conn.targetId}
                    </td>
                    <td className="py-1.5 px-1 text-gray-700 truncate max-w-[80px]">
                      {conn.label}
                    </td>
                    <td className="py-1.5 px-1 text-right text-gray-600">
                      {Math.round(conn.confidence * 100)}%
                    </td>
                    <td className="py-1.5 px-1 text-right">
                      <button
                        onClick={() => onApproveConnection(conn)}
                        className="text-xs px-2 py-0.5 rounded bg-green-100 text-green-700 hover:bg-green-200"
                      >
                        ✓
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Reorganization Moves */}
      {reorganizationResult && reorganizationResult.moves.length > 0 && (
        <div className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-gray-700">
              Reorganization
            </h3>
            <button
              onClick={handleApproveAllMoves}
              className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded hover:bg-green-200"
            >
              Approve All
            </button>
          </div>

          {reorganizationResult.reasoning && (
            <p className="text-xs text-gray-500 mb-3 italic">
              {reorganizationResult.reasoning}
            </p>
          )}

          <ul className="space-y-2">
            {reorganizationResult.moves.map((move, index) => {
              const isApproved = approvedMoves.has(index);
              const isRejected = rejectedMoves.has(index);
              return (
                <li
                  key={index}
                  className={`p-2 rounded-md border text-sm ${
                    isApproved
                      ? "border-green-300 bg-green-50"
                      : isRejected
                        ? "border-red-300 bg-red-50 opacity-60"
                        : "border-gray-200 bg-gray-50"
                  }`}
                >
                  <p className="text-xs text-gray-700">
                    Move <span className="font-mono">{move.nodeId}</span> →{" "}
                    <span className="font-mono">{move.newParentId}</span>
                  </p>
                  {move.reasoning && (
                    <p className="text-xs text-gray-400 mt-1 italic">
                      {move.reasoning}
                    </p>
                  )}
                  <div className="flex gap-1 mt-1.5">
                    <button
                      onClick={() => handleApproveMove(index)}
                      disabled={isApproved}
                      className="text-xs px-2 py-0.5 rounded bg-green-100 text-green-700 hover:bg-green-200 disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => handleRejectMove(index)}
                      disabled={isRejected}
                      className="text-xs px-2 py-0.5 rounded bg-red-100 text-red-700 hover:bg-red-200 disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </aside>
  );
}

export default AIPanel;
