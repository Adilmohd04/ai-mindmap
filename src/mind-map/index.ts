/**
 * Public API for the AI Mind Map module.
 *
 * Re-exports the root application component and key subsystems.
 */

export { MindMapApp } from "./MindMapApp";
export { createMindMapStore } from "./store";
export type { MindMapStoreInstance } from "./store";
export { computeLayout } from "./layout";
export { createAIOrchestrator } from "./ai/orchestrator";
export { OfflineProvider } from "./ai/offline-provider";
export { createLocalStoragePersistence } from "./persistence/local-storage";
export { createExportService } from "./persistence/export-service";
export * from "./types";
