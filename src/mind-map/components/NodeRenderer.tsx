import React, { useState, useRef, useEffect, useCallback } from "react";
import type { MindMapNode } from "../types";
import { useCanvasNodeDragStart } from "./MindMapCanvas";

/**
 * Props for the NodeRenderer component.
 */
export interface NodeRendererProps {
  node: MindMapNode;
  isSelected: boolean;
  isEditing: boolean;
  isRoot: boolean;
  color: string;
  onEdit: (nodeId: string, content: string) => void;
  onStartEdit: (nodeId: string) => void;
  onEndEdit: (nodeId: string) => void;
  onExpand: (nodeId: string) => void;
  onCollapse: (nodeId: string) => void;
  onSelect: (nodeId: string) => void;
  onAddChild: (nodeId: string) => void;
  onDelete: (nodeId: string) => void;
}

/** Maximum allowed content length for a node. */
const MAX_CONTENT_LENGTH = 500;

/**
 * NodeRenderer renders a single mind map node with:
 * - Inline editing on double-click (Enter commits, Escape discards, blur commits)
 * - Content validation (empty/whitespace or >500 chars shows error)
 * - Collapse/expand toggle for nodes with children
 * - Hidden children count indicator on collapsed nodes
 * - AI-generated badge on auto-created nodes
 * - Branch-colored left accent bar so users can tell branches apart at a glance
 * - Hover toolbar with quick "add child" / "delete" actions
 * - Selected state highlight
 * - Drag support via mousedown
 */
export const NodeRenderer: React.FC<NodeRendererProps> = ({
  node,
  isSelected,
  isEditing,
  isRoot,
  color,
  onEdit,
  onStartEdit,
  onEndEdit,
  onExpand,
  onCollapse,
  onSelect,
  onAddChild,
  onDelete,
}) => {
  const onDragStart = useCanvasNodeDragStart();
  const [editValue, setEditValue] = useState(node.content);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isHovered, setIsHovered] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const nodeRef = useRef<HTMLDivElement>(null);

  // Focus the textarea when entering edit mode
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  // Reset edit value when edit mode starts
  useEffect(() => {
    if (isEditing) {
      setEditValue(node.content);
      setValidationError(null);
    }
  }, [isEditing, node.content]);

  const validateContent = useCallback((content: string): string | null => {
    if (!content || content.trim().length === 0) {
      return "Content must not be blank";
    }
    if (content.length > MAX_CONTENT_LENGTH) {
      return `Content exceeds maximum length of ${MAX_CONTENT_LENGTH} characters`;
    }
    return null;
  }, []);

  const commitEdit = useCallback(() => {
    const error = validateContent(editValue);
    if (error) {
      setValidationError(error);
      return;
    }
    setValidationError(null);
    onEdit(node.id, editValue);
    onEndEdit(node.id);
  }, [editValue, validateContent, onEdit, onEndEdit, node.id]);

  const discardEdit = useCallback(() => {
    setEditValue(node.content);
    setValidationError(null);
    onEndEdit(node.id);
  }, [node.content, onEndEdit, node.id]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        commitEdit();
      } else if (e.key === "Escape") {
        e.preventDefault();
        discardEdit();
      }
    },
    [commitEdit, discardEdit]
  );

  const handleBlur = useCallback(() => {
    commitEdit();
  }, [commitEdit]);

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onStartEdit(node.id);
    },
    [onStartEdit, node.id]
  );

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onSelect(node.id);
    },
    [onSelect, node.id]
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button === 0 && !isEditing) {
        onDragStart(node.id, e);
      }
    },
    [onDragStart, node.id, isEditing]
  );

  const handleToggleCollapse = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (node.isCollapsed) {
        onExpand(node.id);
      } else {
        onCollapse(node.id);
      }
    },
    [node.isCollapsed, node.id, onExpand, onCollapse]
  );

  const handleAddChildClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onAddChild(node.id);
    },
    [onAddChild, node.id]
  );

  const handleDeleteClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onDelete(node.id);
    },
    [onDelete, node.id]
  );

  const hasChildren = node.childIds.length > 0;
  const hiddenChildrenCount = node.childIds.length;

  const showToolbar = (isHovered || isSelected) && !isEditing;

  return (
    <div
      ref={nodeRef}
      className={`group absolute rounded-xl bg-white pl-4 pr-3 py-2.5 border select-none min-w-[140px] max-w-[280px] transition-shadow duration-150 ${
        isEditing ? "cursor-text" : "cursor-grab active:cursor-grabbing"
      }`}
      style={{
        left: `${node.position.x}px`,
        top: `${node.position.y}px`,
        transform: "translate(-50%, -50%)",
        borderColor: validationError ? "#EF4444" : isSelected ? color : "#E5E7EB",
        borderWidth: isSelected ? 2 : 1,
        borderLeftWidth: 5,
        borderLeftColor: color,
        boxShadow: isSelected
          ? `0 4px 14px 0 ${color}33`
          : isHovered
            ? "0 2px 10px 0 rgba(0,0,0,0.08)"
            : "0 1px 3px 0 rgba(0,0,0,0.06)",
      }}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onMouseDown={handleMouseDown}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      data-node-id={node.id}
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={hasChildren ? !node.isCollapsed : undefined}
    >
      {/* AI-generated badge */}
      {node.isAIGenerated && (
        <span
          className="absolute -top-2 -right-2 bg-violet-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-semibold leading-none shadow-sm"
          title="AI-generated"
          aria-label="AI-generated node"
        >
          ✦ AI
        </span>
      )}

      {/* Root badge */}
      {isRoot && !node.isAIGenerated && (
        <span
          className="absolute -top-2 -right-2 bg-gray-900 text-white text-[10px] px-1.5 py-0.5 rounded-full font-semibold leading-none shadow-sm"
          title="Root topic"
        >
          ROOT
        </span>
      )}

      {/* Node content or edit textarea */}
      {isEditing ? (
        <div className="relative">
          <textarea
            ref={inputRef}
            className={`w-full min-h-[40px] resize-none rounded border p-1.5 text-sm outline-none ${
              validationError ? "border-red-500 bg-red-50" : "border-blue-400 bg-blue-50/40"
            }`}
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={handleBlur}
            aria-label="Edit node content"
            aria-invalid={!!validationError}
            aria-describedby={validationError ? `error-${node.id}` : undefined}
          />
          {validationError && (
            <p id={`error-${node.id}`} className="mt-1 text-xs text-red-600 font-medium" role="alert">
              {validationError}
            </p>
          )}
          <p className="mt-1 text-[10px] text-gray-400">Enter to save · Esc to cancel</p>
        </div>
      ) : (
        <p
          className={`text-sm break-words whitespace-pre-wrap ${
            isRoot ? "font-semibold text-gray-900" : "text-gray-800"
          }`}
        >
          {node.content}
        </p>
      )}

      {/* Collapse/Expand toggle — only shown for nodes with children.
          When collapsed, this renders as a clearly-labeled pill (not just a
          bare number) so it's obvious the children are hidden, not missing. */}
      {hasChildren && !isEditing && (
        <button
          className={
            node.isCollapsed
              ? "absolute -bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2 h-6 rounded-full bg-white border-2 hover:scale-105 transition-transform text-[11px] font-semibold shadow-sm whitespace-nowrap"
              : "absolute -bottom-3 left-1/2 -translate-x-1/2 w-6 h-6 flex items-center justify-center rounded-full bg-white border-2 hover:scale-110 transition-transform text-xs font-bold shadow-sm"
          }
          style={{ borderColor: color, color }}
          onClick={handleToggleCollapse}
          title={
            node.isCollapsed
              ? `${hiddenChildrenCount} ${hiddenChildrenCount === 1 ? "child" : "children"} hidden — click to expand`
              : "Collapse children"
          }
          aria-label={
            node.isCollapsed ? `Expand ${hiddenChildrenCount} children` : "Collapse children"
          }
        >
          {node.isCollapsed ? (
            <>
              <span aria-hidden="true">▶</span>
              {hiddenChildrenCount}
            </>
          ) : (
            "−"
          )}
        </button>
      )}

      {/* Hover toolbar: quick add-child and delete actions */}
      {showToolbar && (
        <div
          className="absolute -top-3 -left-3 flex gap-1"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            onClick={handleAddChildClick}
            className="w-6 h-6 flex items-center justify-center rounded-full bg-white border border-gray-300 hover:bg-gray-50 text-gray-600 text-sm shadow-sm"
            title="Add child node (Tab)"
            aria-label="Add child node"
          >
            +
          </button>
          {!isRoot && (
            <button
              onClick={handleDeleteClick}
              className="w-6 h-6 flex items-center justify-center rounded-full bg-white border border-gray-300 hover:bg-red-50 hover:border-red-300 hover:text-red-600 text-gray-600 text-xs shadow-sm"
              title="Delete node (Del)"
              aria-label="Delete node"
            >
              ✕
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default NodeRenderer;
