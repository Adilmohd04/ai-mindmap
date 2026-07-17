# AI Mind Map

An interactive mind-mapping application combining manual node creation and editing with AI-powered capabilities for automatic expansion, summarization, connection suggestions, and reorganization.

Built with React 19, TypeScript, Vite, and Tailwind CSS.

## Features

- **Visual Mind Mapping** — Create, edit, delete, and reorganize nodes in a hierarchical tree
- **AI-Powered Expansion** — Generate child nodes using offline heuristic-based AI (LLM-ready architecture)
- **AI Summarization** — Get summaries of entire subtrees
- **AI Connection Suggestions** — Discover non-obvious relationships between nodes
- **AI Reorganization** — Get suggestions for improving branch structure
- **Infinite Canvas** — Pan, zoom (cursor-centered), and navigate large maps effortlessly
- **Auto-Layout** — Horizontal, vertical, and radial tree layout algorithms with auto-fit
- **Branch Coloring** — Each top-level branch gets its own color for visual clarity
- **Collapse/Expand** — Focus on specific areas by collapsing subtrees
- **Undo/Redo** — Full history with 50-entry bounded stack
- **Auto-Save** — Debounced localStorage persistence with flush-on-tab-close
- **Import/Export** — JSON-based with schema validation (max 10MB import)
- **Keyboard Shortcuts** — Tab (child), Enter (sibling), Delete, Ctrl+Z/Y, Ctrl+D (duplicate), F2 (rename)
- **Sample Data** — One-click "Load Sample" to populate a demo mind map

## Getting Started

```bash
npm install
npm run dev
```

Open http://localhost:5173 in your browser.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server |
| `npm run build` | Production build |
| `npm test` | Run all tests (298 passing) |
| `npm run test:watch` | Run tests in watch mode |

## Architecture

```
src/mind-map/
├── types.ts              # Core interfaces and data models
├── store.ts              # MindMapStore (CRUD, undo/redo, validation)
├── layout.ts             # Tree layout engine (horizontal/vertical/radial)
├── branchColor.ts        # Branch-based color assignment
├── sampleData.ts         # Demo mind map data
├── MindMapApp.tsx        # Root application component
├── ai/
│   ├── provider.ts       # AIProvider interface
│   ├── offline-provider.ts  # Rule-based offline AI
│   ├── orchestrator.ts   # AI operation coordinator with timeout/fallback
│   └── llm-provider.ts   # LLM stub (ready for real API integration)
├── persistence/
│   ├── serialization.ts  # JSON serialize/deserialize with validation
│   ├── local-storage.ts  # Debounced auto-save to localStorage
│   └── export-service.ts # JSON import/export (10MB limit)
└── components/
    ├── MindMapCanvas.tsx  # Infinite canvas with pan/zoom
    ├── NodeRenderer.tsx   # Node display, editing, collapse
    ├── EdgeRenderer.tsx   # Branch-colored bezier edges
    ├── AIPanel.tsx        # AI actions sidebar
    └── ToolbarPanel.tsx   # Toolbar with controls
```

## Tech Stack

- React 19 + TypeScript 5.8
- Vite 6.4 (dev server + build)
- Tailwind CSS 4.1
- Vitest 1.6 + fast-check (property-based testing)
- UUID v9 (node ID generation)

## License

MIT
