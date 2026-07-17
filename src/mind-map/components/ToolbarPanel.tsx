import { useEffect, useRef } from "react";

/**
 * Layout modes supported by the mind map.
 */
export type LayoutMode = "horizontal" | "vertical" | "radial";

/**
 * Props for the ToolbarPanel component.
 */
export interface ToolbarPanelProps {
  title: string;
  canUndo: boolean;
  canRedo: boolean;
  layoutMode: LayoutMode;
  onUndo: () => void;
  onRedo: () => void;
  onLayoutChange: (mode: LayoutMode) => void;
  onExport: () => void;
  onImport: () => void;
  onLoadSample: () => void;
  onAddNode: () => void;
}

/**
 * ToolbarPanel provides undo/redo controls, layout mode selection,
 * and export/import actions for the mind map.
 *
 * Keyboard shortcuts:
 * - Ctrl+Z: Undo
 * - Ctrl+Y: Redo
 */
export function ToolbarPanel({
  title,
  canUndo,
  canRedo,
  layoutMode,
  onUndo,
  onRedo,
  onLayoutChange,
  onExport,
  onImport,
  onLoadSample,
  onAddNode,
}: ToolbarPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey && e.key === "z") {
        e.preventDefault();
        onUndo();
      } else if (e.ctrlKey && e.key === "y") {
        e.preventDefault();
        onRedo();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onUndo, onRedo]);

  function handleImportClick() {
    fileInputRef.current?.click();
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files && e.target.files.length > 0) {
      onImport();
      e.target.value = "";
    }
  }

  return (
    <div
      className="flex items-center gap-3 px-4 py-2.5 bg-white border-b border-gray-200"
      role="toolbar"
      aria-label="Mind map toolbar"
    >
      {/* App title */}
      <div className="flex items-center gap-2 pr-3 border-r border-gray-200">
        <span className="text-lg" aria-hidden="true">🧠</span>
        <span className="text-sm font-semibold text-gray-800 max-w-[180px] truncate">
          {title}
        </span>
      </div>

      {/* Add node */}
      <button
        onClick={onAddNode}
        className="flex items-center gap-1 px-3 py-1.5 text-sm font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors"
        title="Add a new node"
      >
        <span aria-hidden="true">+</span> Add Node
      </button>

      {/* Undo/Redo Section */}
      <div className="flex items-center gap-0.5 bg-gray-50 rounded-md p-0.5">
        <ToolbarIconButton onClick={onUndo} disabled={!canUndo} label="Undo (Ctrl+Z)">
          ↩
        </ToolbarIconButton>
        <ToolbarIconButton onClick={onRedo} disabled={!canRedo} label="Redo (Ctrl+Y)">
          ↪
        </ToolbarIconButton>
      </div>

      <Divider />

      {/* Layout Mode Section */}
      <div
        className="flex items-center gap-0.5 bg-gray-50 rounded-md p-0.5"
        role="group"
        aria-label="Layout mode"
      >
        <LayoutButton mode="horizontal" currentMode={layoutMode} onClick={onLayoutChange} label="Horizontal" icon="→" />
        <LayoutButton mode="vertical" currentMode={layoutMode} onClick={onLayoutChange} label="Vertical" icon="↓" />
        <LayoutButton mode="radial" currentMode={layoutMode} onClick={onLayoutChange} label="Radial" icon="◎" />
      </div>

      <Divider />

      {/* Sample data */}
      <button
        onClick={onLoadSample}
        className="px-3 py-1.5 text-sm rounded-md text-gray-600 hover:bg-gray-100 transition-colors"
        title="Load a sample mind map"
      >
        Load Sample
      </button>

      <div className="flex-1" />

      {/* Export/Import Section */}
      <div className="flex items-center gap-1">
        <button
          onClick={onExport}
          className="px-3 py-1.5 text-sm rounded-md text-gray-600 hover:bg-gray-100 transition-colors"
          title="Export as JSON"
        >
          ⬇ Export
        </button>
        <button
          onClick={handleImportClick}
          className="px-3 py-1.5 text-sm rounded-md text-gray-600 hover:bg-gray-100 transition-colors"
          title="Import from JSON"
        >
          ⬆ Import
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          onChange={handleFileChange}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />
      </div>
    </div>
  );
}

function Divider() {
  return <div className="w-px h-6 bg-gray-200" aria-hidden="true" />;
}

function ToolbarIconButton({
  onClick,
  disabled,
  label,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="w-8 h-8 flex items-center justify-center rounded text-gray-600 hover:bg-white hover:shadow-sm disabled:opacity-30 disabled:cursor-not-allowed transition-all"
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  );
}

function LayoutButton({
  mode,
  currentMode,
  onClick,
  label,
  icon,
}: {
  mode: LayoutMode;
  currentMode: LayoutMode;
  onClick: (mode: LayoutMode) => void;
  label: string;
  icon: string;
}) {
  const isActive = mode === currentMode;

  return (
    <button
      onClick={() => onClick(mode)}
      className={`flex items-center gap-1 px-2.5 py-1.5 text-sm rounded transition-all ${
        isActive
          ? "bg-white text-blue-700 font-medium shadow-sm"
          : "text-gray-500 hover:bg-white/60"
      }`}
      aria-pressed={isActive}
      aria-label={`${label} layout`}
      title={`${label} layout`}
    >
      <span aria-hidden="true">{icon}</span>
      {label}
    </button>
  );
}
